import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../../../config/database.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { HttpError } from '../../../shared/utils/http.js';
import { audit, lockedReservation, notifyGuest, notifyReservationTeam } from '../../reservation-tracking/repositories/reservations.js';
import { canManageType } from '../../reservation-tracking/services/status.js';
import {
  cancelPaymentRequest,
  createQrPhPaymentRequest,
  getPaymentRequest,
  qrStringOf,
  simulatePaymentRequest,
  xenditConfigured,
  xenditTestMode,
  type XenditPaymentRequest,
} from './xendit.js';

/**
 * Staff checkout: Xendit dynamic QR Ph for the exact outstanding balance of a checked-in stay.
 *
 * Rules
 * - A QR is created only for the current balance (room bill + charges + any overdue fee).
 * - At most one open QR per stay (unique index); repeated clicks return the same QR.
 * - Paid only after Xendit's API confirms the payment request SUCCEEDED with the same
 *   reference, amount and currency (webhooks and polling only say *which* QR to check).
 * - Before a QR is replaced (expired, or the balance changed) it is re-checked with Xendit and
 *   cancelled there, so an old QR can never be paid alongside a new one.
 */

/** How long the desk shows one QR before it must be regenerated. */
export const CHECKOUT_QR_TTL_MINUTES = 15;
/** QR Ph amount range accepted by Xendit. */
const QRPH_MIN = 1;
const QRPH_MAX = 50_000;
const REFERENCE_PREFIX = 'CHKQR-';
/** A row stuck in 'creating' this long (crash mid-request) is abandoned; its QR was never shown. */
const STALE_CREATING_MS = 2 * 60_000;
/** Throttle for re-checking a pending QR with Xendit from page polling. */
const RECHECK_MS = 8_000;

type QrStatus = 'creating' | 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' | 'needs_review';

export type CheckoutQrRow = {
  id: string;
  reservation_id: string;
  reference_id: string;
  payment_request_id: string | null;
  payment_id: string | null;
  qr_string: string;
  amount: string;
  currency: string;
  status: QrStatus;
  failure_code: string;
  last_error: string;
  expires_at: Date;
  created_by: string | null;
  created_at: Date;
  last_checked_at: Date | null;
  paid_at: Date | null;
};

const cents = (value: number | string) => Math.round(Number(value) * 100);

async function balanceDue(client: Pick<PoolClient, 'query'>, reservationId: string) {
  // Same formula as the checkout guard in tracking.ts.
  const result = await client.query(
    `SELECT r.total_amount-coalesce((SELECT sum(amount) FROM payments WHERE reservation_id=r.id),0)
       +coalesce((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=r.id),0) AS due
     FROM reservations r WHERE r.id=$1`,
    [reservationId],
  );
  return Math.max(0, cents(result.rows[0]?.due ?? 0)) / 100;
}

async function latestQr(client: Pick<PoolClient, 'query'>, reservationId: string) {
  const result = await client.query(
    'SELECT * FROM checkout_qr_payments WHERE reservation_id=$1 ORDER BY created_at DESC LIMIT 1',
    [reservationId],
  );
  return result.rows[0] as CheckoutQrRow | undefined;
}

async function openQr(client: Pick<PoolClient, 'query'>, reservationId: string) {
  const result = await client.query(
    "SELECT * FROM checkout_qr_payments WHERE reservation_id=$1 AND status IN ('creating','pending','needs_review') LIMIT 1",
    [reservationId],
  );
  return result.rows[0] as CheckoutQrRow | undefined;
}

async function findQr(lookup: { paymentRequestId?: string | null; reference?: string | null }) {
  const result = await pool.query(
    `SELECT * FROM checkout_qr_payments
      WHERE ($1::text IS NOT NULL AND payment_request_id=$1)
         OR ($1::text IS NULL AND $2::text IS NOT NULL AND reference_id=$2)
      LIMIT 1`,
    [lookup.paymentRequestId ?? null, lookup.reference ?? null],
  );
  return result.rows[0] as CheckoutQrRow | undefined;
}

/** Staff access to a hotel stay (throws 404 like the rest of the desk API). */
async function assertDeskAccess(client: PoolClient, reservationId: string, user: Express.Request['user']) {
  const r = await lockedReservation(client, reservationId, user);
  if (r.reservation_type !== 'hotel' || !canManageType(user!.role, 'hotel')) throw new HttpError(404, 'Reservation not found.');
  return r;
}

/** Only an unexpired pending QR has a scannable code. */
function isLive(row: CheckoutQrRow) {
  return row.status === 'pending' && new Date(row.expires_at).getTime() > Date.now();
}

/* ---------- verification ---------- */

function mismatch(local: CheckoutQrRow, remote: XenditPaymentRequest): string | null {
  if (remote.payment_request_id && remote.payment_request_id !== local.payment_request_id)
    return 'Xendit returned a different payment request.';
  if (remote.reference_id !== undefined && remote.reference_id !== local.reference_id)
    return `Xendit reference ${remote.reference_id} does not match ${local.reference_id}.`;
  if (remote.request_amount === undefined || cents(remote.request_amount) !== cents(local.amount))
    return `Xendit amount ${remote.request_amount ?? '(none)'} does not match the expected ${Number(local.amount).toFixed(2)}.`;
  if ((remote.currency ?? '').toUpperCase() !== local.currency.toUpperCase())
    return `Xendit currency ${remote.currency ?? '(none)'} does not match ${local.currency}.`;
  return null;
}

async function setStatus(id: string, status: QrStatus, extra: { failureCode?: string; error?: string } = {}) {
  // Only open rows move; a paid row is final (also enforced by a trigger).
  await pool.query(
    `UPDATE checkout_qr_payments SET status=$2,failure_code=coalesce($3,failure_code),last_error=coalesce($4,last_error),
       qr_string=CASE WHEN $2 IN ('pending','needs_review') THEN qr_string ELSE '' END,updated_at=now()
     WHERE id=$1 AND status IN ('creating','pending')`,
    [id, status, extra.failureCode ?? null, extra.error?.slice(0, 500) ?? null],
  );
}

/**
 * Records a payment Xendit confirmed. Idempotent: duplicate webhooks, polling and the
 * reconciler can all reach this for the same payment; only one payment row is ever written.
 */
async function applyVerifiedPayment(qrId: string, paymentId: string) {
  return transaction(async (c) => {
    const reservationId = (await c.query('SELECT reservation_id FROM checkout_qr_payments WHERE id=$1', [qrId])).rows[0]?.reservation_id;
    if (!reservationId) return 'unknown' as const;
    // Same lock order as the payment endpoints: reservation first, then the QR row.
    const r = (await c.query('SELECT * FROM reservations WHERE id=$1 FOR UPDATE', [reservationId])).rows[0];
    const qr = (await c.query('SELECT * FROM checkout_qr_payments WHERE id=$1 FOR UPDATE', [qrId])).rows[0] as CheckoutQrRow;
    if (qr.status === 'paid') return 'already_paid' as const;

    const amount = Number(qr.amount);
    const inserted = await c.query(
      `INSERT INTO payments(reservation_id,amount,payment_method,transaction_reference)
       VALUES($1,$2,'qr_ph',$3) ON CONFLICT (transaction_reference) DO NOTHING RETURNING id`,
      [r.id, amount, paymentId],
    );
    if (!inserted.rowCount) {
      const owner = (await c.query('SELECT reservation_id FROM payments WHERE transaction_reference=$1', [paymentId])).rows[0];
      if (owner?.reservation_id !== r.id) {
        await c.query(`UPDATE checkout_qr_payments SET status=CASE WHEN status IN ('creating','pending') THEN 'needs_review' ELSE status END,
            qr_string='',last_error=$2,updated_at=now() WHERE id=$1`,
          [qrId, 'This Xendit payment id is already recorded for another reservation.']);
        await notifyReservationTeam(c, r, 'QR payment needs review', `${r.reservation_reference}: Xendit payment ${paymentId} is already recorded elsewhere.`);
        return 'needs_review' as const;
      }
    }
    // The money is taken: record it even if the QR had expired locally or was being replaced.
    await c.query(
      `UPDATE checkout_qr_payments SET status='paid',payment_id=$2,paid_at=now(),qr_string='',failure_code='',last_error='',updated_at=now()
        WHERE id=$1`,
      [qrId, paymentId],
    );
    if (!inserted.rowCount) return 'already_paid' as const;

    const due = await balanceDue(c, r.id);
    const overpaid = await c.query(
      `SELECT coalesce((SELECT sum(amount) FROM payments WHERE reservation_id=$1),0)
        -coalesce((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=$1),0)
        -(SELECT total_amount FROM reservations WHERE id=$1) AS extra`,
      [r.id],
    );
    await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',
      [r.id, r.status, 'payment_recorded', `${amount.toFixed(2)} PHP received via QR Ph (Xendit ${paymentId}).`, qr.created_by]);
    if (due <= 0) await c.query("UPDATE invoices SET status='paid',paid_at=now() WHERE reservation_id=$1 AND status<>'paid'", [r.id]);
    await notifyGuest(c, r, 'Payment received', `${amount.toFixed(2)} PHP was received by QR Ph for your stay.`);
    await notifyReservationTeam(c, r, 'QR Ph payment received', `${amount.toFixed(2)} PHP was confirmed by Xendit.`);
    if (cents(overpaid.rows[0].extra) > 0)
      await notifyReservationTeam(c, r, 'Overpayment', `${r.reservation_reference}: ${Number(overpaid.rows[0].extra).toFixed(2)} PHP above the bill. Issue a refund.`);
    if (qr.created_by)
      await audit(c, qr.created_by, 'record_payment', 'reservation', r.id, `${r.reservation_reference}: ${amount.toFixed(2)} via QR Ph (Xendit ${paymentId}).`);
    return 'paid' as const;
  });
}

export type QrOutcome = 'paid' | 'already_paid' | 'pending' | 'failed' | 'expired' | 'cancelled' | 'needs_review' | 'unknown';

/**
 * Re-reads the payment request from Xendit and applies it. The only path to "paid".
 * Throws if Xendit cannot be reached (webhooks are then retried by Xendit).
 */
async function applyRemote(local: CheckoutQrRow, remote: XenditPaymentRequest, webhook: { paymentId?: string | null; failureCode?: string | null } = {}): Promise<QrOutcome> {
  if (remote.status === 'SUCCEEDED') {
    const problem = mismatch(local, remote);
    const paymentId = remote.latest_payment_id || webhook.paymentId || null;
    if (problem || !paymentId) {
      const message = problem ?? 'Xendit reported success without a payment id.';
      await transaction(async (c) => {
        // Closed rows keep their status (a newer QR may hold the open slot); the error is kept.
        await c.query(
          `UPDATE checkout_qr_payments SET status=CASE WHEN status IN ('creating','pending') THEN 'needs_review' ELSE status END,
             qr_string='',last_error=$2,updated_at=now() WHERE id=$1 AND status<>'paid'`,
          [local.id, message.slice(0, 500)],
        );
        const r = (await c.query('SELECT * FROM reservations WHERE id=$1', [local.reservation_id])).rows[0];
        if (r) await notifyReservationTeam(c, r, 'QR payment needs review', `${r.reservation_reference}: ${message}`);
      });
      return 'needs_review';
    }
    return applyVerifiedPayment(local.id, paymentId);
  }
  if (remote.status === 'EXPIRED') { await setStatus(local.id, 'expired'); return 'expired'; }
  if (remote.status === 'CANCELED') { await setStatus(local.id, 'cancelled'); return 'cancelled'; }
  if (remote.status === 'FAILED') {
    await setStatus(local.id, 'failed', { failureCode: remote.failure_code ?? webhook.failureCode ?? 'FAILED' });
    return 'failed';
  }
  // Still open. A failed attempt (e.g. insufficient balance) leaves the QR payable: show it.
  if (webhook.failureCode)
    await pool.query("UPDATE checkout_qr_payments SET failure_code=$2,updated_at=now() WHERE id=$1 AND status='pending'", [local.id, webhook.failureCode.slice(0, 100)]);
  return 'pending';
}

async function fetchRemote(local: CheckoutQrRow) {
  try {
    const remote = await getPaymentRequest(local.payment_request_id!);
    await pool.query("UPDATE checkout_qr_payments SET last_checked_at=now(),last_error='' WHERE id=$1", [local.id]);
    return remote;
  } catch (error) {
    await pool.query('UPDATE checkout_qr_payments SET last_checked_at=now(),last_error=$2 WHERE id=$1', [local.id, String((error as Error).message).slice(0, 500)]);
    throw error;
  }
}

export async function verifyCheckoutQr(local: CheckoutQrRow, webhook: { paymentId?: string | null; failureCode?: string | null } = {}) {
  if (local.status === 'paid') return 'already_paid' as const;
  if (!local.payment_request_id) return 'unknown' as const;
  return applyRemote(local, await fetchRemote(local), webhook);
}

/**
 * Makes sure an open QR can no longer be paid before another one is issued: checks Xendit,
 * records it if it was paid, otherwise cancels it there. Throws if the outcome is unclear.
 */
async function retireQr(local: CheckoutQrRow, reason: 'expired' | 'cancelled'): Promise<'paid' | 'retired'> {
  if (local.status === 'needs_review')
    throw new HttpError(409, 'The previous QR payment needs review. Check it in the Xendit dashboard or collect the balance another way.');
  if (local.status === 'creating') {
    if (Date.now() - new Date(local.created_at).getTime() < STALE_CREATING_MS)
      throw new HttpError(409, 'A QR code is already being generated. Wait a moment.');
    // Interrupted creation: the QR string was never shown, so nobody can pay it.
    await setStatus(local.id, 'failed', { error: 'QR creation was interrupted.' });
    return 'retired';
  }
  if (local.status !== 'pending') return 'retired';
  if (!xenditConfigured()) throw new HttpError(503, 'QR Ph is not configured. Add XENDIT_SECRET_KEY to backend/.env.');
  let outcome: QrOutcome;
  try {
    outcome = await verifyCheckoutQr(local);
  } catch {
    throw new HttpError(503, 'Could not confirm the previous QR payment with Xendit. Try again in a moment.');
  }
  if (outcome === 'paid' || outcome === 'already_paid') return 'paid';
  if (outcome === 'needs_review') return retireQr({ ...local, status: 'needs_review' }, reason);
  if (outcome !== 'pending') return 'retired';
  // Still payable at Xendit: cancel it there first.
  try {
    const cancelled = await cancelPaymentRequest(local.payment_request_id!);
    if (cancelled.status === 'CANCELED') { await setStatus(local.id, reason); return 'retired'; }
  } catch {
    // Paid or expired in the meantime, or Xendit unreachable: re-check below.
  }
  let after: QrOutcome;
  try {
    after = await verifyCheckoutQr(local);
  } catch {
    throw new HttpError(503, 'Could not confirm the previous QR payment with Xendit. Try again in a moment.');
  }
  if (after === 'paid' || after === 'already_paid') return 'paid';
  if (after === 'pending' || after === 'needs_review' || after === 'unknown')
    throw new HttpError(503, 'The previous QR code could not be closed at Xendit. Try again in a moment.');
  return 'retired';
}

/* ---------- desk API ---------- */

function publicQr(row: CheckoutQrRow | undefined, due: number) {
  if (!row) return null;
  const live = isLive(row);
  return {
    id: row.id,
    status: row.status,
    amount: Number(row.amount),
    currency: row.currency,
    // The scannable code is returned only while it can still be paid.
    qr_string: live ? row.qr_string : '',
    expires_at: new Date(row.expires_at).toISOString(),
    expired: row.status === 'pending' && !live,
    failure_code: row.failure_code,
    // Why the last QR could not be created or used (shown to staff, never secrets).
    error: row.status === 'failed' ? row.last_error : '',
    payment_reference: row.status === 'paid' ? row.payment_id : null,
    paid_at: row.paid_at,
    // The balance moved (e.g. a late fee was applied): this QR no longer settles it.
    balance_changed: row.status === 'pending' && cents(row.amount) !== cents(due),
  };
}

async function stateFor(reservationId: string) {
  const [due, row] = await Promise.all([balanceDue(pool, reservationId), latestQr(pool, reservationId)]);
  return {
    balance_due: due,
    configured: xenditConfigured(),
    test_mode: xenditTestMode(),
    server_time: new Date().toISOString(),
    qr: publicQr(row, due),
  };
}

/** Current QR state for the checkout modal (also the fallback when a webhook is late). */
export async function getCheckoutQrState(reservationId: string, user: Express.Request['user']) {
  await transaction((c) => assertDeskAccess(c, reservationId, user));
  const row = await latestQr(pool, reservationId);
  if (row?.status === 'pending' && xenditConfigured()
      && (!row.last_checked_at || Date.now() - new Date(row.last_checked_at).getTime() > RECHECK_MS)) {
    try {
      // An expired QR is closed at Xendit right away so it can't be paid later.
      if (!isLive(row)) await retireQr(row, 'expired');
      else await verifyCheckoutQr(row);
    } catch {
      // Unreachable: the modal keeps showing "checking"; the reconciler retries.
    }
  }
  return stateFor(reservationId);
}

/**
 * Returns the live QR for the current balance, creating one if needed. Safe to call repeatedly:
 * an unexpired QR for the same amount is returned as is.
 */
export async function startCheckoutQr(reservationId: string, user: Express.Request['user']) {
  if (!xenditConfigured()) throw new HttpError(503, 'QR Ph is not configured. Add XENDIT_SECRET_KEY to backend/.env.');

  // 1. Reuse or retire the open QR (outside a DB transaction: it may call Xendit).
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const r = await transaction((c) => assertDeskAccess(c, reservationId, user));
    if (r.status !== 'checked_in') throw new HttpError(409, 'QR Ph checkout is available for checked-in stays.');
    const [due, open] = await Promise.all([balanceDue(pool, reservationId), openQr(pool, reservationId)]);
    if (!open) break;
    if (isLive(open) && cents(open.amount) === cents(due)) return stateFor(reservationId);
    // Expired, or the balance changed: close the old QR at Xendit before issuing a new one.
    if ((await retireQr(open, isLive(open) ? 'cancelled' : 'expired')) === 'paid') return stateFor(reservationId);
  }

  // 2. Reserve the single open slot for this stay, then ask Xendit.
  const reference = `${REFERENCE_PREFIX}${randomBytes(9).toString('hex').toUpperCase()}`;
  const reserved = await transaction(async (c) => {
    const r = await assertDeskAccess(c, reservationId, user);
    if (r.status !== 'checked_in') throw new HttpError(409, 'QR Ph checkout is available for checked-in stays.');
    const due = await balanceDue(c, r.id);
    if (due <= 0) return null;
    if (due < QRPH_MIN || due > QRPH_MAX)
      throw new HttpError(409, `QR Ph accepts ${QRPH_MIN.toFixed(2)}–${QRPH_MAX.toLocaleString('en-PH')} PHP. Collect this balance another way.`);
    const inserted = await c.query(
      `INSERT INTO checkout_qr_payments(reservation_id,reference_id,amount,expires_at,created_by)
       VALUES($1,$2,$3,now()+($4::int*interval '1 minute'),$5)
       ON CONFLICT (reservation_id) WHERE status IN ('creating','pending','needs_review') DO NOTHING
       RETURNING *`,
      [r.id, reference, due, CHECKOUT_QR_TTL_MINUTES, user!.id],
    );
    return { r, due, row: inserted.rows[0] as CheckoutQrRow | undefined };
  });
  if (!reserved) return stateFor(reservationId); // Already settled.
  if (!reserved.row) throw new HttpError(409, 'A QR code is already being generated for this stay. Wait a moment.');

  let remote: XenditPaymentRequest;
  try {
    remote = await createQrPhPaymentRequest({
      reference,
      amount: reserved.due,
      description: `Checkout balance ${reserved.r.reservation_reference} — La Illustrada Hotel`,
      metadata: { reservation_reference: String(reserved.r.reservation_reference).slice(0, 500), purpose: 'checkout_balance' },
    });
  } catch (error) {
    // No QR string was shown, so nothing can be paid: free the slot for a retry.
    await setStatus(reserved.row.id, 'failed', { error: (error as Error).message });
    if (error instanceof HttpError) throw error;
    console.error('QR Ph creation failed:', error);
    throw new HttpError(502, `The QR code could not be created: ${(error as Error).message}`);
  }
  const qrString = qrStringOf(remote);
  if (!remote.payment_request_id || !qrString) {
    await setStatus(reserved.row.id, 'failed', { error: 'Xendit did not return a QR string.' });
    if (remote.payment_request_id) await cancelPaymentRequest(remote.payment_request_id).catch(() => undefined);
    throw new HttpError(502, 'Xendit did not return a QR code. Check that QR Ph is activated for this account, then try again.');
  }
  await pool.query(
    `UPDATE checkout_qr_payments SET payment_request_id=$2,qr_string=$3,status='pending',last_checked_at=now(),updated_at=now()
      WHERE id=$1 AND status='creating'`,
    [reserved.row.id, remote.payment_request_id, qrString],
  );
  await transaction((c) => audit(c, user!.id, 'checkout_qr_created', 'reservation', reservationId,
    `${reserved.r.reservation_reference}: QR Ph for ${reserved.due.toFixed(2)} PHP (${remote.payment_request_id}).`));
  return stateFor(reservationId);
}

/** Desk closes the open QR (e.g. the guest pays cash instead). Never undoes a payment. */
export async function cancelCheckoutQr(reservationId: string, user: Express.Request['user']) {
  await transaction((c) => assertDeskAccess(c, reservationId, user));
  const open = await openQr(pool, reservationId);
  if (open && open.status !== 'needs_review') await retireQr(open, 'cancelled');
  return stateFor(reservationId);
}

/** Sandbox only: ask Xendit to simulate the guest paying the live QR. */
export async function simulateCheckoutQr(reservationId: string, user: Express.Request['user']) {
  if (!xenditTestMode()) throw new HttpError(403, 'Payment simulation is available only with a Xendit test key.');
  await transaction((c) => assertDeskAccess(c, reservationId, user));
  const open = await openQr(pool, reservationId);
  if (!open || !isLive(open) || !open.payment_request_id) throw new HttpError(409, 'There is no active QR code to pay.');
  await simulatePaymentRequest(open.payment_request_id, Number(open.amount));
  return stateFor(reservationId);
}

/* ---------- webhook + background ---------- */

/**
 * Handles an authenticated Payments API webhook if it belongs to a checkout QR.
 * Returns null when it is not ours, so the booking-deposit handler can process it.
 */
export async function handleCheckoutQrWebhook(event: string, data: Record<string, unknown>): Promise<QrOutcome | null> {
  const paymentRequestId = typeof data.payment_request_id === 'string' ? data.payment_request_id : null;
  const reference = typeof data.reference_id === 'string' ? data.reference_id : null;
  if (!paymentRequestId && !reference?.startsWith(REFERENCE_PREFIX)) return null;
  const local = await findQr({ paymentRequestId, reference });
  if (!local) return reference?.startsWith(REFERENCE_PREFIX) ? 'unknown' : null;
  return verifyCheckoutQr(local, {
    paymentId: typeof data.payment_id === 'string' ? data.payment_id : null,
    failureCode: event === 'payment.failure' && typeof data.failure_code === 'string' ? data.failure_code : null,
  });
}

/**
 * Runs with the payment reconciler: settles QR payments whose webhook never arrived, closes
 * expired QR codes at Xendit, and frees interrupted creations.
 */
export async function reconcileCheckoutQrPayments(limit = 20) {
  await pool.query(
    `UPDATE checkout_qr_payments SET status='failed',last_error='QR creation was interrupted.',updated_at=now()
      WHERE status='creating' AND created_at < now()-($1::int*interval '1 millisecond')`,
    [STALE_CREATING_MS],
  );
  if (!xenditConfigured()) return 0;
  const due = await pool.query(
    `SELECT * FROM checkout_qr_payments
      WHERE status='pending' AND payment_request_id IS NOT NULL AND created_at > now()-interval '24 hours'
        AND (last_checked_at IS NULL OR last_checked_at < now()-interval '25 seconds')
      ORDER BY expires_at LIMIT $1`,
    [limit],
  );
  for (const row of due.rows as CheckoutQrRow[]) {
    try {
      if (isLive(row)) await verifyCheckoutQr(row);
      else await retireQr(row, 'expired');
    } catch {
      // Retried on the next run.
    }
  }
  return due.rowCount ?? 0;
}

/** Blocks a manual collection while a QR for the same balance can still be paid. */
export async function assertNoOpenCheckoutQr(client: Pick<PoolClient, 'query'>, reservationId: string) {
  const open = await client.query(
    "SELECT status FROM checkout_qr_payments WHERE reservation_id=$1 AND status IN ('creating','pending','needs_review') LIMIT 1",
    [reservationId],
  );
  if (open.rowCount)
    throw new HttpError(409, open.rows[0].status === 'needs_review'
      ? 'A QR Ph payment for this stay needs review before another payment is recorded.'
      : 'A QR Ph code is open for this balance. Cancel the QR code before recording another payment.');
}
