import type { PoolClient } from 'pg';
import { pool } from '../../../config/database.js';
import { HttpError } from '../../../shared/utils/http.js';
import { createReservationStatusSubject, notifyReservationTeam } from '../services/status-observer.js';
export { notifyGuest, notifyReservationTeam } from '../services/status-observer.js';

/**
 * Online payment state shown to guests and staff (needs aliases ps = payment_sessions,
 * r = reservations). Unclear outcomes are "pending_verification", never "unpaid".
 */
export const onlinePaymentStateSql = `CASE
  WHEN ps.status='paid' THEN 'paid'
  WHEN ps.status='needs_review' THEN 'pending_verification'
  WHEN ps.status IN ('expired','failed') THEN ps.status
  WHEN ps.grace_granted_at IS NOT NULL OR ps.payment_deadline_at<=now() OR ps.customer_returned_at IS NOT NULL
    OR ps.last_verification_error<>'' OR r.hold_expires_at<=now() THEN 'pending_verification'
  ELSE 'awaiting_payment' END`;

export const reservationSelect = `SELECT r.*,
  (SELECT ${onlinePaymentStateSql} FROM payment_sessions ps WHERE ps.reservation_id=r.id) AS online_payment_state,
  (SELECT ps.payment_deadline_at FROM payment_sessions ps WHERE ps.reservation_id=r.id) AS payment_deadline_at,
  (SELECT ps.grace_until FROM payment_sessions ps WHERE ps.reservation_id=r.id) AS payment_grace_until,
  (SELECT ps.payment_link_url FROM payment_sessions ps WHERE ps.reservation_id=r.id AND ps.status='pending'
     AND r.status='pending' AND ps.payment_deadline_at>now()) AS online_payment_link,
  (SELECT row_to_json(h) FROM (SELECT h.*,((h.check_in+coalesce(h.quoted_check_in_time,hs.check_in_time)-make_interval(hours=>coalesce(h.quoted_notice_hours,hs.cancellation_notice_hours))) AT TIME ZONE 'Asia/Manila') AS cancellation_cutoff,left(coalesce(h.quoted_check_in_time,hs.check_in_time)::text,5) AS arrival_time,rm.room_number,coalesce(rm.room_type,rt.name) AS room_type,coalesce(nullif(rt.image_url,''),nullif(rm.image_url,''),'') AS image_url,rm.housekeeping_status,
    CASE WHEN rm.status <> 'available' THEN rm.status
      -- Another guest is checked in to this room right now: check-in would be refused, so the
      -- desk needs the reassignment control (the guest's own stay never matches this).
      WHEN EXISTS (SELECT 1 FROM hotel_reservations h2 JOIN reservations r2 ON r2.id=h2.reservation_id
        WHERE coalesce(h2.room_id,h2.inventory_room_id)=rm.id AND r2.status='checked_in' AND r2.id<>r.id) THEN 'occupied'
      WHEN r.status='checked_in' THEN 'occupied'
      WHEN r.status IN ('pending','confirmed') THEN 'reserved' ELSE 'available' END AS room_status
    FROM hotel_reservations h CROSS JOIN hotel_settings hs JOIN room_types rt ON rt.id=h.room_type_id LEFT JOIN rooms rm ON rm.id=coalesce(h.room_id,h.inventory_room_id) WHERE h.reservation_id=r.id) h) AS hotel,
  (SELECT row_to_json(d) FROM (SELECT d.*,CASE WHEN d.table_assignment_status='confirmed' THEN t.name END AS table_name,t.shape AS table_shape,CASE WHEN d.table_assignment_status='confirmed' THEN t.table_number END AS table_number,t.location_category FROM restaurant_reservations d LEFT JOIN dining_tables t ON t.id=d.table_id WHERE d.reservation_id=r.id) d) AS restaurant,
  COALESCE((SELECT sum(amount) FROM payments p WHERE p.reservation_id=r.id),0)::text AS paid_amount,
  (SELECT i.status FROM invoices i WHERE i.reservation_id=r.id) AS dining_check_status,
  COALESCE((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=r.id),0)::text AS refunded_amount
  FROM reservations r`;

export async function expireHolds(client: Pick<PoolClient, 'query'> = pool) {
  // Silent: hold expiry is not a guest-facing room/table action notice.
  await client.query(`WITH expired AS (
    UPDATE reservations SET status='expired',updated_at=now() WHERE status='pending' AND hold_expires_at<=now()
      -- Online payment holds are released by the payment reconciler once Xendit confirms
      -- nonpayment; this only catches them if that never happened (safety net after the cap).
      AND NOT EXISTS (SELECT 1 FROM payment_sessions ps WHERE ps.reservation_id=reservations.id
        AND ps.status='pending' AND ps.payment_deadline_at > now()-interval '65 minutes')
    RETURNING *
  ) INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason)
    SELECT id,'pending','expired','The payment hold expired.' FROM expired`);
  await client.query("UPDATE hotel_room_assignments a SET released_at=now() FROM reservations r WHERE r.id=a.reservation_id AND r.status='expired' AND a.released_at IS NULL");
}
export async function lockedReservation(
  client: PoolClient,
  id: string,
  user: Pick<NonNullable<Express.Request['user']>, 'id' | 'role'> | undefined,
) {
  const result = await client.query('SELECT * FROM reservations WHERE id=$1 FOR UPDATE', [id]);
  const r = result.rows[0];
  if (!r || (user?.role === 'customer' && r.user_id !== user.id))
    throw new HttpError(404, 'Reservation not found.');
  return r;
}
export async function recordStatus(
  client: PoolClient,
  r: { id: string; user_id: string | null; status: string; reservation_reference: string },
  status: string,
  reason: string,
  actor?: string,
  notify = true,
) {
  const subject = createReservationStatusSubject();
  await subject.publish(client, {
    reservation: r,
    status,
    reason,
    actor,
    notifyGuest: notify,
  });
  if (['confirmed', 'cancelled', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed', 'no_show'].includes(status)) {
    const type = (await client.query('SELECT reservation_type FROM reservations WHERE id=$1', [r.id])).rows[0]?.reservation_type;
    if (type) await notifyReservationTeam(client, { ...r, reservation_type: type },
      status === 'cancelled' ? 'Booking cancelled' : reason.startsWith('Online payment received') ? 'Payment confirmed'
        : r.status === '' ? 'New reservation' : 'Reservation updated', reason);
  }
}
export async function audit(
  client: Pick<PoolClient, 'query'>,
  userId: string,
  action: string,
  entity: string,
  id: string | null,
  description: string,
) {
  await client.query(
    `INSERT INTO admin_activity_logs(user_id,action,entity_type,entity_id,description) VALUES($1,$2,$3,$4,$5)`,
    [userId, action, entity, id, description],
  );
}
