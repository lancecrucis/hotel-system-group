import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireAdmin } from '../../../middleware/auth.js';
import { route, HttpError } from '../../../shared/utils/http.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { php, sendPdf } from '../../reports/pdf.js';
import { expireHolds } from '../../reservation-tracking/repositories/reservations.js';

export const adminRouter = Router();
adminRouter.use(requireUser, requireAdmin);

adminRouter.get('/complaints', route(async (_req, res) => {
  const result = await pool.query(
    `SELECT c.id,c.ticket_reference,c.kind,c.category,c.priority,c.subject,c.message,c.status,c.reservation_id,
            c.resolution_note,c.contact_name,c.contact_email,c.created_at,c.updated_at,
            r.reservation_reference,u.first_name AS handled_first_name,u.last_name AS handled_last_name
     FROM complaints c
     LEFT JOIN reservations r ON r.id=c.reservation_id
     LEFT JOIN users u ON u.id=c.handled_by
     ORDER BY CASE WHEN c.status IN ('open','in_review') THEN 0 ELSE 1 END,
              c.created_at DESC LIMIT 200`,
  );
  res.json({ tickets: result.rows });
}));

adminRouter.patch('/complaints/:id', route(async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const data = z.object({
    status: z.enum(['open', 'in_review', 'resolved', 'dismissed']).optional(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    resolution_note: z.string().trim().max(2000).optional(),
  }).refine(value => value.status !== undefined || value.priority !== undefined || value.resolution_note !== undefined,
    'Choose a ticket update.').parse(req.body);

  const ticket = await transaction(async (client) => {
    const current = (await client.query('SELECT * FROM complaints WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!current) throw new HttpError(404, 'Ticket not found.');
    const status = data.status ?? current.status;
    const note = data.resolution_note ?? current.resolution_note;
    if (['resolved', 'dismissed'].includes(status) && note.length < 3)
      throw new HttpError(400, 'Add a response before closing this ticket.');
    const changed = status !== current.status || note !== current.resolution_note;
    const updated = (await client.query(
      `UPDATE complaints SET status=$2,priority=$3,resolution_note=$4,handled_by=$5,updated_at=now()
       WHERE id=$1 RETURNING id,ticket_reference,kind,category,priority,subject,message,status,
       resolution_note,contact_name,contact_email,created_at,updated_at`,
      [id, status, data.priority ?? current.priority, note, req.user!.id],
    )).rows[0];
    if (changed && current.reporter_id) {
      await client.query('INSERT INTO notifications(user_id,title,message) VALUES($1,$2,$3)',
        [current.reporter_id, 'Support ticket updated', `${current.ticket_reference}: ${status.replace('_', ' ')}. ${note || 'Check your support tickets for details.'}`]);
    }
    await client.query(
      'INSERT INTO admin_activity_logs(user_id,action,entity_type,entity_id,description) VALUES($1,$2,$3,$4,$5)',
      [req.user!.id, 'support_ticket_update', 'complaint', id, `${current.ticket_reference}: ${status}`],
    );
    return updated;
  });
  res.json({ ticket });
}));

/**
 * Desk snapshot for the admin dashboard, split into hotel front desk and restaurant desk.
 * Each count uses the same filter as the staff page it links to (and the sidebar badges in
 * /staff/nav-counts), so a number on the dashboard always matches the list behind it.
 * Dates and times are Asia/Manila (the pool's session time zone).
 */
adminRouter.get(
  '/desk-overview',
  route(async (_req, res) => {
    await expireHolds();
    const result = await pool.query(`SELECT
      (SELECT count(*) FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
        WHERE r.reservation_type='hotel' AND r.status='confirmed' AND h.check_in=CURRENT_DATE)::int AS booked_today,
      (SELECT count(*) FROM reservations WHERE reservation_type='hotel' AND status='checked_in')::int AS occupied,
      (SELECT count(*) FROM rooms WHERE status NOT IN ('inactive'))::int AS room_total,
      (SELECT count(*) FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
        WHERE r.reservation_type='hotel' AND r.status='checked_in' AND h.check_out<=CURRENT_DATE)::int AS departures,
      (SELECT count(*) FROM rooms WHERE status='needs_preparation')::int AS needs_cleaning,
      (SELECT count(*) FROM refund_tickets t JOIN reservations r ON r.id=t.reservation_id
        WHERE r.reservation_type='hotel' AND t.status IN ('requested','processing'))::int AS hotel_refunds,
      (SELECT count(*) FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
        WHERE r.reservation_type='restaurant' AND r.status='confirmed' AND d.reservation_date=CURRENT_DATE)::int AS expected_today,
      (SELECT coalesce(sum(d.guest_count),0) FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
        WHERE r.reservation_type='restaurant' AND r.status='confirmed' AND d.reservation_date=CURRENT_DATE)::int AS expected_covers,
      (SELECT count(*) FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
        WHERE r.reservation_type='restaurant' AND r.status='confirmed'
          AND (d.reservation_date+d.start_time) >= timezone('Asia/Manila',now())
          AND (d.reservation_date+d.start_time) <= timezone('Asia/Manila',now())+interval '1 hour')::int AS next_hour,
      (SELECT count(*) FROM reservations WHERE reservation_type='restaurant' AND status='arrived')::int AS waiting,
      (SELECT count(*) FROM reservations WHERE reservation_type='restaurant' AND status='seated')::int AS seated,
      (SELECT count(*) FROM reservations r WHERE r.reservation_type='restaurant' AND r.status='seated'
        AND coalesce((SELECT i.status FROM invoices i WHERE i.reservation_id=r.id),'none')<>'paid')::int AS payments_due,
      (SELECT count(*) FROM refund_tickets t JOIN reservations r ON r.id=t.reservation_id
        WHERE r.reservation_type='restaurant' AND t.status IN ('requested','processing'))::int AS restaurant_refunds,
      CURRENT_DATE::text AS today`);
    const row = result.rows[0];
    res.set('Cache-Control', 'no-store');
    res.json({
      today: row.today,
      hotel: {
        booked_today: row.booked_today,
        occupied: row.occupied,
        room_total: row.room_total,
        departures: row.departures,
        needs_cleaning: row.needs_cleaning,
        refunds: row.hotel_refunds,
      },
      restaurant: {
        expected_today: row.expected_today,
        expected_covers: row.expected_covers,
        next_hour: row.next_hour,
        waiting: row.waiting,
        seated: row.seated,
        payments_due: row.payments_due,
        refunds: row.restaurant_refunds,
      },
    });
  }),
);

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
async function reportData(query: unknown) {
    const q = z
      .object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(query);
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

    return {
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
    };
}

adminRouter.get('/reports', route(async (req, res) => {
  res.json(await reportData(req.query));
}));

adminRouter.get('/reports/pdf', route(async (req, res) => {
  const report = await reportData(req.query);
  await sendPdf(res, {
    title: 'Revenue & Reservation Report',
    generatedBy: `${req.user!.first_name} ${req.user!.last_name} (${req.user!.email})`,
    filters: [`From ${report.range.from}`, `To ${report.range.to}`, 'Hotel and restaurant'],
    metrics: [
      ['Net collected', php(report.totals.net)], ['Payments collected', php(report.totals.paid)],
      ['Refunds', php(report.totals.refunds)], ['Active booking value', php(report.totals.booked)],
      ['Released booking value', php(report.totals.released)],
    ],
    sections: [
      { title: 'Daily sales and reservation value', columns: ['Date', 'Bookings', 'Active value', 'Released value'], rows: report.daily.map(row => [row.day, row.reservations, php(row.booked_total), php(row.released_total)]) },
      { title: 'Booking type', columns: ['Type', 'Bookings', 'Active value', 'Released value'], rows: report.by_type.map(row => [row.type, row.count, php(row.total), php(row.released_total)]) },
      { title: 'Payment methods', columns: ['Method', 'Payments', 'Collected'], rows: report.payments.map(row => [row.payment_method.replaceAll('_', ' '), row.count, php(row.total)]) },
      { title: 'Top rooms by booked revenue', columns: ['Room', 'Category', 'Stays', 'Value'], rows: report.top_rooms.map(row => [row.room_number ?? 'Unassigned', row.room_type, row.stays, php(row.revenue)]) },
      { title: 'Room category performance', columns: ['Category', 'Stays', 'Nights', 'No-shows', 'Booked value'], rows: report.room_categories.map(row => [row.room_type, row.stays, row.reserved_nights, row.no_shows, php(row.booked_value)]) },
      { title: 'Dining operations', columns: ['Bookings', 'Covers', 'No-shows', 'Provisional'], rows: [[report.dining_operations.bookings, report.dining_operations.covers, report.dining_operations.no_shows, report.dining_operations.unassigned]] },
      { title: 'Reservation status', columns: ['Status', 'Count'], rows: report.by_status.map(row => [row.status.replaceAll('_', ' '), row.count]) },
      { title: 'Other totals', columns: ['Measure', 'Count', 'Amount'], rows: [['Refunds', report.refunds.count, php(report.refunds.total)], ['Approved late checkout', report.late_checkout.approved_requests, php(report.late_checkout.total)]] },
    ],
    note: 'Internal management report. Collections are based on recorded payments less completed refunds. Booking value is not the same as cash collected.',
  }, `revenue-report-${report.range.from}-to-${report.range.to}.pdf`);
}));
