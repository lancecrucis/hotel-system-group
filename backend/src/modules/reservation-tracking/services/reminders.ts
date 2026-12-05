import { pool } from '../../../config/database.js';
import { enqueueEmail } from '../../account-management/services/email.js';
import { transaction } from '../../../shared/utils/transaction.js';

/** Queue one idempotent property-configured email reminder. */
export async function enqueueDueReservationReminders() {
  const due = await pool.query(`
    SELECT r.id,r.reservation_reference,r.contact_email,
      CASE WHEN r.reservation_type='hotel' THEN 'hotel_arrival_24h' ELSE 'dining_2h' END AS reminder_type,
      CASE WHEN r.reservation_type='hotel'
        THEN h.check_in::timestamp+s.check_in_time-s.arrival_reminder_hours*interval '1 hour'
        ELSE d.reservation_date+d.start_time-rs.dining_reminder_hours*interval '1 hour' END AS scheduled_for,
      CASE WHEN r.reservation_type='hotel' THEN h.check_in::text ELSE d.reservation_date::text END AS service_date,
      CASE WHEN r.reservation_type='hotel' THEN s.check_in_time::text ELSE d.start_time::text END AS service_time
    FROM reservations r
    LEFT JOIN hotel_reservations h ON h.reservation_id=r.id
    LEFT JOIN hotel_settings s ON s.id=1
    LEFT JOIN restaurant_reservations d ON d.reservation_id=r.id
    LEFT JOIN restaurant_settings rs ON rs.id=1
    WHERE r.status='confirmed' AND r.user_id IS NOT NULL
      AND ((r.reservation_type='hotel' AND h.check_in>=CURRENT_DATE
            AND h.check_in::timestamp+s.check_in_time>timezone('Asia/Manila',now())
            AND h.check_in::timestamp+s.check_in_time-s.arrival_reminder_hours*interval '1 hour'<=timezone('Asia/Manila',now()))
        OR (r.reservation_type='restaurant' AND d.reservation_date>=CURRENT_DATE
            AND d.reservation_date+d.start_time>timezone('Asia/Manila',now())
            AND d.reservation_date+d.start_time-rs.dining_reminder_hours*interval '1 hour'<=timezone('Asia/Manila',now())))
    ORDER BY scheduled_for LIMIT 100`);
  for (const item of due.rows) await transaction(async(client)=>{
    const inserted=await client.query(`INSERT INTO reservation_reminders(reservation_id,reminder_type,scheduled_for)
      VALUES($1,$2,$3) ON CONFLICT(reservation_id,reminder_type) DO NOTHING RETURNING id`,[item.id,item.reminder_type,item.scheduled_for]);
    if(!inserted.rowCount)return;
    const guest=await client.query('SELECT email FROM users WHERE id=(SELECT user_id FROM reservations WHERE id=$1) AND is_active=true',[item.id]);
    if(!guest.rows[0]?.email)return;
    const hotel=item.reminder_type==='hotel_arrival_24h';
    const subject=hotel?'A reminder about your hotel arrival':'A reminder about your dining reservation';
    const text=`${item.reservation_reference}: ${hotel?'Check-in':'Dining'} is scheduled for ${item.service_date} at ${String(item.service_time).slice(0,5)}. Contact the property if your plans have changed.`;
    await enqueueEmail(client,{to:guest.rows[0].email,subject,text,html:`<p>${text}</p>`});
  });
}
