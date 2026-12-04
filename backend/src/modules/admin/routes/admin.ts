import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireAdmin } from '../../../middleware/auth.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { route, uuid, text, HttpError } from '../../../shared/utils/http.js';
import { audit } from '../../reservation-tracking/repositories/reservations.js';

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
          (SELECT count(*) FROM users WHERE role='customer')::int AS customer_count,
          (SELECT count(*) FROM rooms WHERE status='available')::int AS rooms_available,
          (SELECT count(*) FROM rooms)::int AS rooms_total,
          (SELECT count(*) FROM dining_tables WHERE active)::int AS tables_active,
          (SELECT count(*) FROM complaints WHERE status IN ('open','in_review'))::int AS open_complaints,
          (SELECT count(*) FROM announcements WHERE pinned)::int AS pinned_announcements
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
        SELECT status, housekeeping_status, count(*)::int AS count FROM rooms GROUP BY status, housekeeping_status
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

    const [daily, byType, byStatus, payments, refunds, topRooms] = await Promise.all([
      pool.query(
        `SELECT to_char(r.created_at::date,'YYYY-MM-DD') AS day,
                count(*)::int AS reservations,
                coalesce(sum(r.total_amount),0)::numeric AS booked_total
         FROM reservations r
         WHERE r.created_at::date BETWEEN $1 AND $2
         GROUP BY 1 ORDER BY 1`,
        [from, to],
      ),
      pool.query(
        `SELECT reservation_type AS type, count(*)::int AS count,
                coalesce(sum(total_amount),0)::numeric AS total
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
        `SELECT h.room_number, h.room_type, count(*)::int AS stays,
                coalesce(sum(r.total_amount),0)::numeric AS revenue
         FROM reservations r
         JOIN hotel_reservations h ON h.reservation_id = r.id
         WHERE r.created_at::date BETWEEN $1 AND $2
         GROUP BY 1,2 ORDER BY revenue DESC LIMIT 8`,
        [from, to],
      ),
    ]);

    const booked = daily.rows.reduce((n, row) => n + Number(row.booked_total), 0);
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
      totals: {
        booked,
        paid,
        refunds: refundTotal,
        net: paid - refundTotal,
      },
    });
  }),
);

// —— Announcements (internal communication) ————————————————————————————
adminRouter.get(
  '/announcements',
  route(async (_req, res) => {
    res.json({
      announcements: (
        await pool.query(
          `SELECT a.*, u.first_name, u.last_name
           FROM announcements a JOIN users u ON u.id=a.created_by
           ORDER BY a.pinned DESC, a.created_at DESC LIMIT 200`,
        )
      ).rows,
    });
  }),
);

adminRouter.post(
  '/announcements',
  route(async (req, res) => {
    const data = z
      .object({
        title: text(160).min(3),
        body: text(4000).min(3),
        audience: z.enum(['staff', 'admin', 'all']).default('staff'),
        pinned: z.boolean().default(false),
      })
      .parse(req.body);
    const result = await transaction(async (c) => {
      const row = (
        await c.query(
          `INSERT INTO announcements(title,body,audience,pinned,created_by)
           VALUES($1,$2,$3,$4,$5) RETURNING *`,
          [data.title, data.body, data.audience, data.pinned, req.user!.id],
        )
      ).rows[0];
      await audit(c, req.user!.id, 'create', 'announcement', row.id, `Announcement: ${data.title}`);
      return row;
    });
    res.status(201).json({ announcement: result });
  }),
);

adminRouter.patch(
  '/announcements/:id',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z
      .object({
        title: text(160).min(3).optional(),
        body: text(4000).min(3).optional(),
        audience: z.enum(['staff', 'admin', 'all']).optional(),
        pinned: z.boolean().optional(),
      })
      .parse(req.body);
    const result = await transaction(async (c) => {
      const current = (
        await c.query('SELECT * FROM announcements WHERE id=$1 FOR UPDATE', [id])
      ).rows[0];
      if (!current) throw new HttpError(404, 'Announcement not found.');
      const row = (
        await c.query(
          `UPDATE announcements SET title=$1,body=$2,audience=$3,pinned=$4,updated_at=now()
           WHERE id=$5 RETURNING *`,
          [
            data.title ?? current.title,
            data.body ?? current.body,
            data.audience ?? current.audience,
            data.pinned ?? current.pinned,
            id,
          ],
        )
      ).rows[0];
      await audit(c, req.user!.id, 'update', 'announcement', id, `Announcement updated: ${row.title}`);
      return row;
    });
    res.json({ announcement: result });
  }),
);

adminRouter.delete(
  '/announcements/:id',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(async (c) => {
      const current = (
        await c.query('SELECT * FROM announcements WHERE id=$1 FOR UPDATE', [id])
      ).rows[0];
      if (!current) throw new HttpError(404, 'Announcement not found.');
      await c.query('DELETE FROM announcements WHERE id=$1', [id]);
      await audit(c, req.user!.id, 'delete', 'announcement', id, `Announcement removed: ${current.title}`);
    });
    res.json({ ok: true });
  }),
);

// —— Complaints / escalations —————————————————————————————————————————
adminRouter.get(
  '/complaints',
  route(async (req, res) => {
    const q = z
      .object({ status: z.enum(['open', 'in_review', 'resolved', 'dismissed', 'all']).default('all') })
      .parse(req.query);
    const result = await pool.query(
      `SELECT c.*, u.first_name AS handler_first, u.last_name AS handler_last,
              r.reservation_reference
       FROM complaints c
       LEFT JOIN users u ON u.id=c.handled_by
       LEFT JOIN reservations r ON r.id=c.reservation_id
       WHERE ($1='all' OR c.status=$1)
       ORDER BY CASE c.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
                c.created_at DESC
       LIMIT 200`,
      [q.status],
    );
    res.json({ complaints: result.rows });
  }),
);

adminRouter.post(
  '/complaints',
  route(async (req, res) => {
    // Staff escalate; customers may also file when signed in.
    const data = z
      .object({
        reservation_id: uuid.optional(),
        contact_name: text(160).min(2),
        contact_email: text(254).default(''),
        category: z.enum(['general', 'billing', 'service', 'room', 'dining', 'staff', 'other']).default('general'),
        priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
        message: text(4000).min(5),
      })
      .parse(req.body);
    const result = await transaction(async (c) => {
      const row = (
        await c.query(
          `INSERT INTO complaints(reservation_id,reporter_id,contact_name,contact_email,category,priority,message)
           VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [
            data.reservation_id ?? null,
            req.user!.id,
            data.contact_name,
            data.contact_email,
            data.category,
            data.priority,
            data.message,
          ],
        )
      ).rows[0];
      await audit(c, req.user!.id, 'create', 'complaint', row.id, `Complaint filed: ${data.category}`);
      return row;
    });
    res.status(201).json({ complaint: result });
  }),
);

adminRouter.patch(
  '/complaints/:id',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z
      .object({
        status: z.enum(['open', 'in_review', 'resolved', 'dismissed']).optional(),
        priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
        resolution_note: text(4000).optional(),
      })
      .parse(req.body);
    const result = await transaction(async (c) => {
      const current = (await c.query('SELECT * FROM complaints WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!current) throw new HttpError(404, 'Complaint not found.');
      const status = data.status ?? current.status;
      const row = (
        await c.query(
          `UPDATE complaints
           SET status=$1, priority=$2, resolution_note=$3,
               handled_by=CASE WHEN $1 IN ('resolved','dismissed','in_review') THEN $4 ELSE handled_by END,
               updated_at=now()
           WHERE id=$5 RETURNING *`,
          [
            status,
            data.priority ?? current.priority,
            data.resolution_note ?? current.resolution_note,
            req.user!.id,
            id,
          ],
        )
      ).rows[0];
      await audit(
        c,
        req.user!.id,
        'update',
        'complaint',
        id,
        `Complaint ${status}: ${current.category} — ${current.message.slice(0, 80)}`,
      );
      return row;
    });
    res.json({ complaint: result });
  }),
);
