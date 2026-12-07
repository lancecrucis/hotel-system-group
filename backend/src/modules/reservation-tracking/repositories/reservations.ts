import type { PoolClient } from 'pg';
import { pool } from '../../../config/database.js';
import { HttpError } from '../../../shared/utils/http.js';
import { bookingUpdateEmail, enqueueEmail } from '../../account-management/services/email.js';

export const reservationSelect = `SELECT r.*,
  (SELECT row_to_json(h) FROM (SELECT h.*,((h.check_in+coalesce(h.quoted_check_in_time,hs.check_in_time)-make_interval(hours=>coalesce(h.quoted_notice_hours,hs.cancellation_notice_hours))) AT TIME ZONE 'Asia/Manila') AS cancellation_cutoff,rm.room_number,coalesce(rm.room_type,rt.name) AS room_type,coalesce(nullif(rt.image_url,''),nullif(rm.image_url,''),'') AS image_url,rm.housekeeping_status,
    CASE WHEN rm.status <> 'available' THEN rm.status WHEN r.status='checked_in' THEN 'occupied'
      WHEN r.status IN ('pending','confirmed') THEN 'reserved' ELSE 'available' END AS room_status
    FROM hotel_reservations h CROSS JOIN hotel_settings hs JOIN room_types rt ON rt.id=h.room_type_id LEFT JOIN rooms rm ON rm.id=h.room_id WHERE h.reservation_id=r.id) h) AS hotel,
  (SELECT row_to_json(d) FROM (SELECT d.*,CASE WHEN d.table_assignment_status='confirmed' THEN t.name END AS table_name,t.shape AS table_shape,CASE WHEN d.table_assignment_status='confirmed' THEN t.table_number END AS table_number,t.location_category FROM restaurant_reservations d LEFT JOIN dining_tables t ON t.id=d.table_id WHERE d.reservation_id=r.id) d) AS restaurant,
  COALESCE((SELECT sum(amount) FROM payments p WHERE p.reservation_id=r.id),0)::text AS paid_amount,
  (SELECT i.status FROM invoices i WHERE i.reservation_id=r.id) AS dining_check_status,
  COALESCE((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=r.id),0)::text AS refunded_amount
  FROM reservations r`;

export async function expireHolds(client: Pick<PoolClient, 'query'> = pool) {
  // Silent: hold expiry is not a guest-facing room/table action notice.
  await client.query(`WITH expired AS (
    UPDATE reservations SET status='expired',updated_at=now() WHERE status='pending' AND hold_expires_at<=now() RETURNING *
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
  await client.query(
    `INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)`,
    [r.id, r.status || null, status, reason, actor ?? null],
  );
  // Guest notices only for actions on the booked room/table (confirm, arrive, cancel, …).
  if (notify) await notifyGuest(client, r, statusMessageTitle(status), reason);
}

export async function notifyGuest(
  client: Pick<PoolClient, 'query'>,
  reservation: { id: string; user_id: string | null; reservation_reference: string },
  title: string,
  message: string,
) {
  if (!reservation.user_id) return;
  await client.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
    reservation.user_id,
    reservation.id,
    title,
    `${reservation.reservation_reference}: ${message}`,
  ]);
  const guest = await client.query('SELECT email FROM users WHERE id=$1 AND is_active=true', [reservation.user_id]);
  if (guest.rows[0]?.email)
    await enqueueEmail(client, bookingUpdateEmail(guest.rows[0].email, reservation.reservation_reference, title, message));
}

function statusMessageTitle(status: string) {
  const map: Record<string, string> = {
    confirmed: 'Booking confirmed',
    cancelled: 'Booking cancelled',
    checked_in: 'Room check-in',
    checked_out: 'Room checkout',
    arrived: 'Table arrival recorded',
    seated: 'Party seated',
    completed: 'Dining visit completed',
    no_show: 'Marked no-show',
    expired: 'Booking hold expired',
  };
  return map[status] ?? `Booking ${status.replaceAll('_', ' ')}`;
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
