import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireAdmin } from '../../../middleware/auth.js';
import { route, HttpError } from '../../../shared/utils/http.js';

export const adminRouter = Router();
adminRouter.use(requireUser, requireAdmin);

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
