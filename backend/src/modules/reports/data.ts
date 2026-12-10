import { pool } from '../../config/database.js';

export async function loadTransactions(role: string) {
  const desk = role === 'hotel_staff' ? 'hotel' : role === 'restaurant_staff' ? 'restaurant' : null;
  const result = await pool.query(
    `SELECT p.id,p.amount,p.payment_method,p.transaction_reference,p.payment_status,p.paid_at,
            r.id AS reservation_id,r.reservation_reference,r.contact_name,r.reservation_type,r.status,
            COALESCE((SELECT sum(f.refund_amount) FROM refunds f WHERE f.payment_id=p.id),0)::text AS refunded_amount
     FROM payments p JOIN reservations r ON r.id=p.reservation_id
     WHERE ($1::text IS NULL OR r.reservation_type=$1)
     ORDER BY p.paid_at DESC NULLS LAST, p.created_at DESC LIMIT 200`,
    [desk],
  );
  return result.rows;
}
