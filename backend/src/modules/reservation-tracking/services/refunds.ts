import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';

/** Create one cancellation/no-show refund ticket, allocated across captured payments. */
export async function createTerminalRefundTicket(
  client: Pick<PoolClient, 'query'>,
  reservationId: string,
  actorId: string,
  status: 'cancelled' | 'no_show',
  reason: string,
  fullPaymentId?: string,
) {
  const existing = await client.query(
    `SELECT id FROM refund_tickets WHERE reservation_id=$1 AND status IN ('requested','processing') LIMIT 1`,
    [reservationId],
  );
  if (existing.rowCount && !fullPaymentId) return existing.rows[0];

  const policy = (
    await client.query(
      `SELECT h.check_in::text AS check_in,h.price_per_night,coalesce(h.quoted_check_in_time,s.check_in_time) AS check_in_time,coalesce(h.quoted_notice_hours,s.cancellation_notice_hours) AS cancellation_notice_hours
       FROM hotel_reservations h CROSS JOIN hotel_settings s WHERE h.reservation_id=$1`,
      [reservationId],
    )
  ).rows[0];
  if (!policy) return null;

  const payments = (
    await client.query(
      `SELECT p.id,p.amount,
         coalesce((SELECT sum(f.refund_amount) FROM refunds f WHERE f.payment_id=p.id),0) AS returned,
         coalesce((SELECT sum(a.amount) FROM refund_ticket_allocations a JOIN refund_tickets t ON t.id=a.ticket_id
                   WHERE a.payment_id=p.id AND t.status IN ('requested','processing')),0) AS reserved
       FROM payments p WHERE p.reservation_id=$1 AND ($2::uuid IS NULL OR p.id=$2) ORDER BY p.paid_at,p.created_at,p.id FOR UPDATE`,
      [reservationId,fullPaymentId ?? null],
    )
  ).rows;

  const outstanding = payments.map((payment) => ({
    id: payment.id as string,
    amount: Math.max(0, Math.round((Number(payment.amount) - Number(payment.returned) - Number(payment.reserved)) * 100)),
  }));
  const availableCents = outstanding.reduce((sum, payment) => sum + payment.amount, 0);
  if (!availableCents) return null;

  const cutoff = await client.query(
    `SELECT ($1::date + $2::time - ($3::int * interval '1 hour')) >= timezone('Asia/Manila',now()) AS before_cutoff`,
    [policy.check_in, policy.check_in_time, policy.cancellation_notice_hours],
  );
  const returnedCents = payments.reduce((sum, payment) => sum + Math.round(Number(payment.returned) * 100), 0);
  const late = !fullPaymentId && (status === 'no_show' || !cutoff.rows[0].before_cutoff);
  const retentionCents = late ? Math.min(availableCents, Math.max(0, Math.round(Number(policy.price_per_night) * 100) - returnedCents)) : 0;
  const refundCents = Math.max(0, availableCents - retentionCents);
  if (!refundCents) return null;

  const ticketReference = `RFT-${randomBytes(6).toString('hex').toUpperCase()}`;
  const ticket = (
    await client.query(
      `INSERT INTO refund_tickets(reservation_id,ticket_reference,requested_amount,refund_reason,requested_by)
       VALUES($1,$2,$3,$4,$5) RETURNING id,ticket_reference,requested_amount,status`,
      [reservationId, ticketReference, refundCents / 100, reason, actorId],
    )
  ).rows[0];

  let remaining = refundCents;
  for (const payment of outstanding) {
    if (!remaining) break;
    const allocation = Math.min(remaining, payment.amount);
    if (allocation > 0) {
      await client.query(
        'INSERT INTO refund_ticket_allocations(ticket_id,payment_id,amount) VALUES($1,$2,$3)',
        [ticket.id, payment.id, allocation / 100],
      );
      remaining -= allocation;
    }
  }
  const reservation = (await client.query('SELECT user_id,reservation_reference FROM reservations WHERE id=$1', [reservationId])).rows[0];
  if (reservation?.user_id)
    await client.query(
      `INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)`,
      [reservation.user_id,reservationId,'Refund request received',`${ticketReference}: ${refundCents / 100} PHP is being reviewed. Reception will record the reference when the return is sent.`],
    );
  return ticket;
}
