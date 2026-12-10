import type { PoolClient } from 'pg';
import { pool } from '../../../config/database.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { notifyGuest, notifyReservationTeam, onlinePaymentStateSql, recordStatus } from '../../reservation-tracking/repositories/reservations.js';
import { roomAvailable, roomTypeAvailable } from '../../hotel-reservations/repositories/rooms.js';
import { createTerminalRefundTicket } from '../../reservation-tracking/services/refunds.js';

const CHANNEL_PAYMENT_METHOD: Record<string, string> = {
  GCASH: 'gcash',
  PAYMAYA: 'maya',
  MAYA: 'maya',
  QRPH: 'qr_ph',
  QR_CODE: 'qr_ph',
  CARDS: 'card',
  CREDIT_CARD: 'card',
  DEBIT_CARD: 'card',
};

export type PaymentSessionRow = {
  id: string;
  reservation_id: string;
  payment_session_id: string | null;
  payment_id: string | null;
  payment_link_url: string;
  amount: string;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'needs_review';
  channel: string;
  created_at: Date;
  updated_at: Date;
  paid_at: Date | null;
  payment_deadline_at: Date | null;
  grace_granted_at: Date | null;
  grace_until: Date | null;
};

/** Length of the one-time payment-processing grace after the deadline. */
export const PAYMENT_GRACE_MINUTES = 5;

export async function createPaymentSessionRecord(
  client: Pick<PoolClient, 'query'>,
  input: {
    reservationId: string;
    amount: number;
    paymentSessionId: string;
    paymentLinkUrl: string;
    paymentDeadlineAt: Date;
  },
) {
  await client.query(
    `INSERT INTO payment_sessions(reservation_id,payment_session_id,payment_link_url,amount,payment_deadline_at)
     VALUES($1,$2,$3,$4,$5)`,
    [input.reservationId, input.paymentSessionId, input.paymentLinkUrl, input.amount, input.paymentDeadlineAt],
  );
}

async function lockReservation(client: PoolClient, reference: string) {
  const result = await client.query('SELECT * FROM reservations WHERE reservation_reference=$1 FOR UPDATE', [
    reference,
  ]);
  return result.rows[0];
}

/**
 * Confirms a reservation after Xendit's API verified a completed session
 * (see verification.ts; never call this from webhook payload fields alone).
 * Idempotent: duplicate webhooks and webhook-vs-return-page races are safe.
 */
export async function markPaymentSessionPaid(
  reference: string,
  details: { paymentId: string; channel?: string | null },
) {
  if (!details.paymentId) throw new Error('A verified Xendit payment id is required.');
  return transaction(async (c) => {
    const reservation = await lockReservation(c, reference);
    if (!reservation) return { handled: false as const };
    const sessions = await c.query(
      'SELECT * FROM payment_sessions WHERE reservation_id=$1 FOR UPDATE',
      [reservation.id],
    );
    const session = sessions.rows[0] as PaymentSessionRow | undefined;
    if (!session) return { handled: false as const };
    if (session.status === 'paid') return { handled: true as const, alreadyPaid: true };

    const channel = details.channel ?? session.channel ?? '';
    const paymentMethod = CHANNEL_PAYMENT_METHOD[channel.toUpperCase()] ?? 'online';
    // The transaction reference is always Xendit's own payment id, never a made-up value.
    const transactionReference = details.paymentId;
    await c.query(
      `UPDATE payment_sessions
          SET status='paid', payment_id=$2, channel=$3, paid_at=now(), updated_at=now(), last_verification_error=''
        WHERE id=$1`,
      [session.id, transactionReference, channel],
    );

    // Money is always recorded, even when the dates below turn out to be gone.
    const captured = await c.query(
      `INSERT INTO payments(reservation_id,amount,payment_method,transaction_reference)
       VALUES($1,$2,$3,$4) ON CONFLICT (transaction_reference) DO NOTHING RETURNING id`,
      [reservation.id, session.amount, paymentMethod, transactionReference],
    );
    if (!captured.rowCount) {
      // Same Xendit payment already posted: a duplicate delivery for this booking is a no-op,
      // but a payment id that belongs to another booking must never be reused.
      const owner = (await c.query('SELECT reservation_id FROM payments WHERE transaction_reference=$1', [transactionReference])).rows[0];
      if (owner?.reservation_id === reservation.id) return { handled: true as const, alreadyPaid: true };
      throw new Error('This Xendit payment id is already recorded for another reservation.');
    }
    await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason) VALUES($1,$2,$3,$4)',[reservation.id,reservation.status,'payment_received',`Online payment received: ${Number(session.amount).toFixed(2)} PHP.`]);
    const alreadyConfirmed = ['confirmed', 'checked_in', 'checked_out'].includes(reservation.status);
    // A verified payment can still confirm a hold that ran out (delayed webhook, last-second
    // payment) as long as nobody else has taken the dates. Customer cancellations stay refunds.
    const lateConfirmation = reservation.status === 'expired';
    if (!alreadyConfirmed) {
      const stay = (await c.query('SELECT room_id,room_type_id,guest_count,check_in::text,check_out::text FROM hotel_reservations WHERE reservation_id=$1',[reservation.id])).rows[0];
      let confirmable = reservation.status === 'pending' || lateConfirmation;
      if (confirmable && stay) {
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[stay.room_type_id]);
        confirmable = await roomTypeAvailable(c,stay.room_type_id,stay.check_in,stay.check_out,stay.guest_count,reservation.id)
          && (!stay.room_id || await roomAvailable(c,stay.room_id,stay.check_in,stay.check_out,reservation.id));
      }
      if (!confirmable || !stay) {
        const reason = 'Payment received after this stay was released. Full return due.';
        if (reservation.status === 'pending') {
          await c.query("UPDATE reservations SET status='cancelled',hold_expires_at=NULL,cancelled_at=now(),cancellation_reason=$2,updated_at=now() WHERE id=$1",[reservation.id, reason]);
          await recordStatus(c,reservation,'cancelled',reason);
        }
        await createTerminalRefundTicket(c,reservation.id,reservation.created_by,'cancelled',reason,captured.rows[0].id);
        return {handled:true as const,conflict:true as const};
      }
    }

    if (!alreadyConfirmed) {
      await c.query(
        `UPDATE reservations SET status='confirmed', hold_expires_at=NULL, updated_at=now() WHERE id=$1`,
        [reservation.id],
      );
      await recordStatus(
        c,
        reservation,
        'confirmed',
        lateConfirmation
          ? 'Online payment received after the payment window closed. Your dates were still available, so your reservation is confirmed.'
          : 'Online payment received. Your reservation is confirmed.',
      );
    } else {
      await notifyGuest(c, reservation, 'Payment received', `Online payment of ${Number(session.amount).toFixed(2)} PHP was confirmed.`);
      await notifyReservationTeam(c, reservation, 'Payment confirmed', `${Number(session.amount).toFixed(2)} PHP was received.`);
    }

    const invoice = await c.query('SELECT id,status FROM invoices WHERE reservation_id=$1 FOR UPDATE', [
      reservation.id,
    ]);
    if (!invoice.rowCount) {
      await c.query(
        `INSERT INTO invoices(reservation_id,invoice_number,subtotal_amount,tax_amount,service_fee_amount,total_amount,status,paid_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7='paid' THEN now() ELSE NULL END)`,
        [
          reservation.id,
          `INV-${reservation.reservation_reference.replace(/[^A-Za-z0-9]/g, '')}`,
          reservation.subtotal_amount,
          reservation.tax_amount,
          reservation.service_fee_amount,
          reservation.total_amount,
          Number(session.amount) >= Number(reservation.total_amount) ? 'paid' : 'issued',
        ],
      );
    } else if (invoice.rows[0].status !== 'paid') {
      await c.query(
        `UPDATE invoices SET subtotal_amount=$1,tax_amount=$2,service_fee_amount=$3,total_amount=$4,status=$5,paid_at=CASE WHEN $5='paid' THEN now() ELSE NULL END WHERE id=$6`,
        [
          reservation.subtotal_amount,
          reservation.tax_amount,
          reservation.service_fee_amount,
          reservation.total_amount,
          Number(session.amount) >= Number(reservation.total_amount) ? 'paid' : 'issued',
          invoice.rows[0].id,
        ],
      );
    }
    return { handled: true as const, conflict: false as const };
  });
}

/** A session that expired or was cancelled without completing payment. */
export async function markPaymentSessionUnpaid(reference: string, reason: string) {
  return transaction(async (c) => {
    const reservation = await lockReservation(c, reference);
    if (!reservation) return { handled: false as const };
    const sessions = await c.query(
      'SELECT * FROM payment_sessions WHERE reservation_id=$1 FOR UPDATE',
      [reservation.id],
    );
    const session = sessions.rows[0] as PaymentSessionRow | undefined;
    // Only an open session can expire; paid (and under-review) sessions are never reverted.
    if (!session || session.status !== 'pending') return { handled: true as const };

    await c.query(`UPDATE payment_sessions SET status='expired', updated_at=now() WHERE id=$1 AND status='pending'`, [session.id]);
    if (reservation.status === 'pending') {
      await c.query(
        `UPDATE reservations SET status='expired', hold_expires_at=NULL, updated_at=now() WHERE id=$1`,
        [reservation.id],
      );
      await recordStatus(c, reservation, 'expired', reason);
    }
    return { handled: true as const };
  });
}

/**
 * One-time 5-minute payment-processing grace. Called only with verified evidence (an
 * authenticated Xendit webhook) that the guest started paying before the deadline;
 * a click on the website never extends the hold. Keeps the room reserved meanwhile.
 */
export async function grantPaymentGrace(reference: string, evidence: string, attemptedAt: Date) {
  return transaction(async (c) => {
    const reservation = await lockReservation(c, reference);
    if (!reservation || reservation.status !== 'pending') return { granted: false as const };
    const session = (await c.query('SELECT * FROM payment_sessions WHERE reservation_id=$1 FOR UPDATE', [reservation.id])).rows[0] as PaymentSessionRow | undefined;
    if (!session || session.status !== 'pending' || session.grace_granted_at || !session.payment_deadline_at) return { granted: false as const };
    if (attemptedAt.getTime() > new Date(session.payment_deadline_at).getTime()) return { granted: false as const };
    const graceUntil = new Date(new Date(session.payment_deadline_at).getTime() + PAYMENT_GRACE_MINUTES * 60_000);
    await c.query('UPDATE payment_sessions SET grace_granted_at=now(),grace_until=$2,grace_evidence=$3,updated_at=now() WHERE id=$1',
      [session.id, graceUntil, evidence.slice(0, 200)]);
    await c.query('UPDATE reservations SET hold_expires_at=greatest(hold_expires_at,$2),updated_at=now() WHERE id=$1', [reservation.id, graceUntil]);
    await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason) VALUES($1,$2,$3,$4)',
      [reservation.id, reservation.status, 'payment_processing', `Payment started before the deadline (${evidence}). Room held for up to ${PAYMENT_GRACE_MINUTES} more minutes while Xendit confirms.`]);
    // In-app (live socket) notice only; the email goes out with the final outcome.
    if (reservation.user_id)
      await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)',
        [reservation.user_id, reservation.id, 'Payment processing', `${reservation.reservation_reference}: we're confirming your payment. Your room stays reserved for up to ${PAYMENT_GRACE_MINUTES} more minutes.`]);
    return { granted: true as const, graceUntil };
  });
}

/**
 * Xendit reported completion but the details did not match what we charged. The booking
 * is not confirmed automatically; reception reviews it (the hold is kept meanwhile).
 */
export async function markPaymentSessionNeedsReview(reference: string, problem: string) {
  return transaction(async (c) => {
    const reservation = await lockReservation(c, reference);
    if (!reservation) return { handled: false as const };
    const session = (await c.query('SELECT * FROM payment_sessions WHERE reservation_id=$1 FOR UPDATE', [reservation.id])).rows[0] as PaymentSessionRow | undefined;
    if (!session || !['pending', 'expired'].includes(session.status)) return { handled: true as const };
    await c.query("UPDATE payment_sessions SET status='needs_review',last_verification_error=$2,updated_at=now() WHERE id=$1", [session.id, problem.slice(0, 500)]);
    await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason) VALUES($1,$2,$3,$4)',
      [reservation.id, reservation.status, 'payment_review_required', `Online payment needs review: ${problem}`]);
    await notifyReservationTeam(c, reservation, 'Online payment needs review', problem);
    return { handled: true as const };
  });
}

export async function getPaymentStatusForReference(reference: string) {
  const result = await pool.query(
    `SELECT ps.*, ${onlinePaymentStateSql} AS payment_state, r.reservation_reference, r.status AS reservation_status, r.id AS reservation_uuid,
            r.user_id, r.total_amount, h.check_in::text AS check_in, h.check_out::text AS check_out,
            h.guest_count, coalesce(rm.room_type, rt.name) AS room_type, rm.room_number
       FROM payment_sessions ps
       JOIN reservations r ON r.id = ps.reservation_id
       JOIN hotel_reservations h ON h.reservation_id = r.id
       JOIN room_types rt ON rt.id = h.room_type_id
       LEFT JOIN rooms rm ON rm.id = h.room_id
      WHERE r.reservation_reference = $1`,
    [reference],
  );
  return result.rows[0];
}
