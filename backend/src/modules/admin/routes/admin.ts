import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireAdmin } from '../../../middleware/auth.js';
import type { PoolClient } from 'pg';
import { transaction } from '../../../shared/utils/transaction.js';
import { route, date, text, HttpError } from '../../../shared/utils/http.js';
import { audit } from '../../reservation-tracking/repositories/reservations.js';

export const adminRouter = Router();
adminRouter.use(requireUser, requireAdmin);

adminRouter.get('/privacy-requests',route(async(req,res)=>{
  const status=z.enum(['submitted','in_review','resolved','declined']).optional().parse(req.query.status);
  const result=await pool.query(`SELECT p.id,p.request_reference,p.request_type,p.details,p.status,p.response_note,
      p.created_at,p.updated_at,p.handled_at,u.first_name,u.last_name,u.email
      FROM privacy_requests p JOIN users u ON u.id=p.user_id
      WHERE ($1::text IS NULL OR p.status=$1) ORDER BY
      CASE WHEN p.status IN ('submitted','in_review') THEN 0 ELSE 1 END,p.created_at LIMIT 100`,[status??null]);
  res.json({requests:result.rows});
}));
adminRouter.patch('/privacy-requests/:id',route(async(req,res)=>{
  const id=z.uuid().parse(req.params.id);
  const data=z.object({status:z.enum(['in_review','resolved','declined']),response_note:text(1000).default('')}).parse(req.body);
  if(data.status!=='in_review' && data.response_note.length<10)
    throw new HttpError(400,'Explain the decision and any action taken in at least 10 characters.');
  const request=await transaction(async c=>{
    const prior=(await c.query('SELECT * FROM privacy_requests WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!prior) throw new HttpError(404,'Privacy request not found.');
    if(!['submitted','in_review'].includes(prior.status)) throw new HttpError(409,'This request is already closed.');
    if(data.status==='in_review' && prior.status==='in_review') throw new HttpError(409,'This request is already being reviewed.');
    const updated=(await c.query(`UPDATE privacy_requests SET status=$1,response_note=$2,handled_by=$3,
      handled_at=CASE WHEN $1 IN ('resolved','declined') THEN now() ELSE NULL END,updated_at=now()
      WHERE id=$4 RETURNING *`,[data.status,data.response_note||null,req.user!.id,id])).rows[0];
    await c.query(`INSERT INTO notifications(user_id,title,message) VALUES($1,$2,$3)`,
      [prior.user_id,'Privacy request update',`${prior.request_reference} is ${data.status.replace('_',' ')}. Open your profile to read the response.`]);
    await audit(c,req.user!.id,`privacy_request_${data.status}`,'privacy_request',id,`${prior.request_reference}: ${data.status}.`);
    return updated;
  });
  res.json({request});
}));

async function closeReport(client: Pick<PoolClient,'query'>, day:string) {
  const ledger=(await client.query(
    `SELECT r.id,r.reservation_reference AS booking,p.transaction_reference AS reference,p.payment_method AS method,
            p.amount AS amount,'collection' AS kind,p.paid_at AS posted
       FROM payments p JOIN reservations r ON r.id=p.reservation_id WHERE p.paid_at::date=$1
     UNION ALL
     SELECT r.id,r.reservation_reference,f.refund_reference,p.payment_method,-f.refund_amount,'refund',f.processed_at
       FROM refunds f JOIN payments p ON p.id=f.payment_id JOIN reservations r ON r.id=p.reservation_id WHERE f.processed_at::date=$1
     ORDER BY posted,reference`,[day])).rows;
  const exceptions=(await client.query(
    `SELECT r.id,r.reservation_reference AS booking,r.contact_name AS guest,'Arrival outstanding' AS issue
     FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE r.status='confirmed' AND h.check_in<=$1
     UNION ALL SELECT r.id,r.reservation_reference,r.contact_name,'Refund '||t.ticket_reference||' · '||t.status
       FROM refund_tickets t JOIN reservations r ON r.id=t.reservation_id WHERE t.status IN ('requested','processing') AND t.requested_at::date<=$1
     ORDER BY booking`,[day])).rows;
  const occupied=(await client.query("SELECT count(*)::int AS count FROM reservations WHERE status='checked_in'")).rows[0].count;
  const sum=(method:string)=>ledger.reduce((n,row)=>n+((row.method==='cash')===(method==='cash')?Math.round(Number(row.amount)*100):0),0)/100;
  return {ledger,exceptions,occupied,cash:sum('cash'),electronic:sum('electronic')};
}
adminRouter.get('/daily-close',route(async(req,res)=>{
  const businessDate=date.parse(req.query.date);
  const signed=(await pool.query('SELECT c.*,u.first_name,u.last_name FROM daily_closes c JOIN users u ON u.id=c.signed_by WHERE business_date=$1',[businessDate])).rows[0];
  res.json({signed:signed ?? null,live:await closeReport(pool,businessDate)});
}));
adminRouter.post('/daily-close',route(async(req,res)=>{
  const data=z.object({date, cash_counted:z.number().nonnegative().max(100000000).multipleOf(0.01),handover:text(2000).min(1)}).parse(req.body);
  await transaction(async c=>{
    await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    const allowed=(await c.query('SELECT $1::date<=current_date AS ok',[data.date])).rows[0].ok;
    if(!allowed) throw new HttpError(400,'Choose today or an earlier business date.');
    const report=await closeReport(c,data.date);
    const signed=await c.query('INSERT INTO daily_closes(business_date,signed_by,cash_counted,handover,snapshot) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING business_date',
      [data.date,req.user!.id,data.cash_counted,data.handover,JSON.stringify(report)]);
    if(!signed.rowCount) throw new HttpError(409,'This business date has already been signed.');
  });
  res.status(201).json({ok:true});
}));
/** Business overview for the admin dashboard (not desk operations). */
adminRouter.get(
  '/stats',
  route(async (_req, res) => {
    const [kpi, byType, byStatus, revenue14, rooms, tables, staff] = await Promise.all([
      pool.query(`
        SELECT
          (SELECT count(*) FROM reservations WHERE created_at >= date_trunc('day', now()))::int AS bookings_today,
          (SELECT count(*) FROM reservations WHERE created_at >= now() - interval '7 days')::int AS bookings_7d,
          (SELECT count(*) FROM reservations WHERE status IN ('pending','confirmed','checked_in','arrived','seated'))::int AS active_bookings,
          (SELECT coalesce(sum(p.amount),0) FROM payments p WHERE p.paid_at >= date_trunc('day', now()))::int AS revenue_today,
          (SELECT coalesce(sum(p.amount),0) FROM payments p WHERE p.paid_at >= now() - interval '7 days')::int AS revenue_7d,
          (SELECT coalesce(sum(p.amount),0) FROM payments p) AS revenue_total,
          (SELECT coalesce(sum(f.refund_amount),0) FROM refunds f) AS refunds_total,
          (SELECT count(*) FROM users WHERE role IN ('hotel_staff','restaurant_staff','admin'))::int AS staff_count,
          (SELECT count(*) FROM rooms rm WHERE rm.status='available'
            AND NOT EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
              WHERE h.room_id=rm.id AND r.status='checked_in')
            AND NOT EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
              WHERE h.room_id=rm.id AND h.check_in<=CURRENT_DATE AND h.check_out>CURRENT_DATE
                AND (r.status='confirmed' OR (r.status='pending' AND r.hold_expires_at>now()))))::int AS rooms_available,
          (SELECT count(*) FROM rooms)::int AS rooms_total,
          (SELECT count(*) FROM dining_tables WHERE active)::int AS tables_active
      `),
      pool.query(`
        SELECT reservation_type AS type, count(*)::int AS count,
               coalesce(sum(total_amount),0)::text AS total
        FROM reservations
        WHERE created_at >= now() - interval '30 days'
        GROUP BY reservation_type
      `),
      pool.query(`
        SELECT status, count(*)::int AS count
        FROM reservations
        WHERE created_at >= now() - interval '30 days'
        GROUP BY status
      `),
      pool.query(`
        SELECT to_char(d.day, 'MM-DD') AS day,
               to_char(d.day, 'YYYY-MM-DD') AS iso,
               coalesce(sum(p.amount),0)::numeric AS revenue,
               coalesce(count(p.id),0)::int AS payments
        FROM generate_series(current_date - interval '13 days', current_date, interval '1 day') AS d(day)
        LEFT JOIN payments p ON p.paid_at::date = d.day::date
        GROUP BY d.day
        ORDER BY d.day
      `),
      pool.query(`
        SELECT CASE WHEN rm.status <> 'available' THEN rm.status
          WHEN EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
            WHERE h.room_id=rm.id AND r.status='checked_in') THEN 'occupied'
          WHEN EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
            WHERE h.room_id=rm.id AND h.check_in<=CURRENT_DATE AND h.check_out>CURRENT_DATE
              AND (r.status='confirmed' OR (r.status='pending' AND r.hold_expires_at>now()))) THEN 'reserved'
          ELSE 'available' END AS status,
          count(*)::int AS count FROM rooms rm GROUP BY 1
      `),
      pool.query(`
        SELECT count(*)::int AS total, count(*) FILTER (WHERE active)::int AS active FROM dining_tables
      `),
      pool.query(`
        SELECT role, count(*)::int AS count FROM users
        WHERE role IN ('admin','hotel_staff','restaurant_staff')
        GROUP BY role
      `),
    ]);
    res.json({
      summary: kpi.rows[0],
      by_type: byType.rows,
      by_status: byStatus.rows,
      revenue_14d: revenue14.rows,
      rooms: rooms.rows,
      tables: tables.rows[0],
      staff: staff.rows,
    });
  }),
);

/** Revenue + reservation reports for a date range (default last 30 days). */
adminRouter.get(
  '/reports',
  route(async (req, res) => {
    const q = z
      .object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(req.query);
    const from = q.from ?? new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const to = q.to ?? new Date().toISOString().slice(0, 10);
    if (from > to) throw new HttpError(400, 'The report start date must be on or before the end date.');
    if ((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86400000 > 366)
      throw new HttpError(400, 'Choose a report range of one year or less.');

    const [daily, byType, byStatus, payments, refunds, topRooms, roomCategories, diningOps, lateCheckout] = await Promise.all([
      pool.query(
        `SELECT to_char(r.created_at::date,'YYYY-MM-DD') AS day,
                count(*)::int AS reservations,
                coalesce(sum(r.total_amount) FILTER (WHERE r.status NOT IN ('cancelled','expired','no_show')),0)::numeric AS booked_total,
                coalesce(sum(r.total_amount) FILTER (WHERE r.status IN ('cancelled','expired','no_show')),0)::numeric AS released_total
         FROM reservations r
         WHERE r.created_at::date BETWEEN $1 AND $2
         GROUP BY 1 ORDER BY 1`,
        [from, to],
      ),
      pool.query(
        `SELECT reservation_type AS type, count(*)::int AS count,
                count(*) FILTER (WHERE status IN ('cancelled','expired','no_show'))::int AS released_count,
                coalesce(sum(total_amount) FILTER (WHERE status NOT IN ('cancelled','expired','no_show')),0)::numeric AS total,
                coalesce(sum(total_amount) FILTER (WHERE status IN ('cancelled','expired','no_show')),0)::numeric AS released_total
         FROM reservations WHERE created_at::date BETWEEN $1 AND $2
         GROUP BY 1`,
        [from, to],
      ),
      pool.query(
        `SELECT status, count(*)::int AS count
         FROM reservations WHERE created_at::date BETWEEN $1 AND $2
         GROUP BY 1 ORDER BY 2 DESC`,
        [from, to],
      ),
      pool.query(
        `SELECT p.payment_method, count(*)::int AS count, coalesce(sum(p.amount),0)::numeric AS total
         FROM payments p WHERE p.paid_at::date BETWEEN $1 AND $2
         GROUP BY 1 ORDER BY 3 DESC`,
        [from, to],
      ),
      pool.query(
        `SELECT count(*)::int AS count, coalesce(sum(refund_amount),0)::numeric AS total
         FROM refunds WHERE processed_at::date BETWEEN $1 AND $2`,
        [from, to],
      ),
      pool.query(
        `SELECT rm.room_number, coalesce(rm.room_type,rt.name) AS room_type, count(*)::int AS stays,
                coalesce(sum(r.total_amount),0)::numeric AS revenue
         FROM reservations r
         JOIN hotel_reservations h ON h.reservation_id = r.id
         JOIN room_types rt ON rt.id=h.room_type_id LEFT JOIN rooms rm ON rm.id = h.room_id
         WHERE r.created_at::date BETWEEN $1 AND $2 AND r.status NOT IN ('cancelled','expired','no_show')
         GROUP BY rm.room_number, coalesce(rm.room_type,rt.name) ORDER BY revenue DESC LIMIT 8`,
        [from, to],
      ),
      pool.query(`SELECT rt.name AS room_type,count(r.id) FILTER (WHERE r.status NOT IN ('cancelled','expired','no_show'))::int AS stays,
          coalesce(sum(h.check_out-h.check_in) FILTER (WHERE r.id IS NOT NULL AND r.status NOT IN ('cancelled','expired','no_show')),0)::int AS reserved_nights,
          count(r.id) FILTER (WHERE r.status='no_show')::int AS no_shows,
          coalesce(sum(r.total_amount) FILTER (WHERE r.status NOT IN ('cancelled','expired','no_show')),0)::numeric AS booked_value
        FROM room_types rt LEFT JOIN hotel_reservations h ON h.room_type_id=rt.id
        LEFT JOIN reservations r ON r.id=h.reservation_id AND r.created_at::date BETWEEN $1 AND $2
        GROUP BY rt.id,rt.name ORDER BY stays DESC,rt.name`,[from,to]),
      pool.query(`SELECT count(*) FILTER (WHERE r.status IN ('confirmed','arrived','seated','completed','no_show'))::int AS bookings,
          coalesce(sum(d.guest_count) FILTER (WHERE r.status IN ('arrived','seated','completed')),0)::int AS covers,
          count(*) FILTER (WHERE r.status='no_show')::int AS no_shows,
          count(*) FILTER (WHERE d.table_assignment_status='provisional')::int AS unassigned
        FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
        WHERE d.reservation_date BETWEEN $1 AND $2`,[from,to]),
      pool.query(`SELECT count(*)::int AS approved_requests,coalesce(sum(fee_amount),0)::numeric AS total
        FROM late_checkout_requests WHERE status='approved' AND updated_at::date BETWEEN $1 AND $2`,[from,to]),
    ]);

    const booked = daily.rows.reduce((n, row) => n + Number(row.booked_total), 0);
    const released = daily.rows.reduce((n, row) => n + Number(row.released_total), 0);
    const paid = payments.rows.reduce((n, row) => n + Number(row.total), 0);
    const refundTotal = Number(refunds.rows[0]?.total ?? 0);

    res.json({
      range: { from, to },
      daily: daily.rows,
      by_type: byType.rows,
      by_status: byStatus.rows,
      payments: payments.rows,
      refunds: refunds.rows[0],
      top_rooms: topRooms.rows,
      room_categories: roomCategories.rows,
      dining_operations: diningOps.rows[0],
      late_checkout: lateCheckout.rows[0],
      totals: {
        booked,
        released,
        paid,
        refunds: refundTotal,
        net: paid - refundTotal,
      },
    });
  }),
);
