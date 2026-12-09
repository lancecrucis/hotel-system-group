import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser } from '../../../middleware/auth.js';
import { HttpError, route, text, uuid } from '../../../shared/utils/http.js';

export const supportRouter = Router();
supportRouter.use(requireUser);

const submissionLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many tickets submitted. Please try again in 15 minutes.' },
});

supportRouter.get('/tickets', route(async (req, res) => {
  if (req.user!.role !== 'customer') throw new HttpError(403, 'Guest account required.');
  const result = await pool.query(
    `SELECT c.id,c.ticket_reference,c.kind,c.category,c.subject,c.message,c.status,c.reservation_id,
            c.resolution_note,c.created_at,c.updated_at,r.reservation_reference
     FROM complaints c LEFT JOIN reservations r ON r.id=c.reservation_id
     WHERE c.reporter_id=$1 ORDER BY c.created_at DESC LIMIT 100`,
    [req.user!.id],
  );
  res.json({ tickets: result.rows });
}));

supportRouter.post('/tickets', submissionLimit, route(async (req, res) => {
  if (req.user!.role !== 'customer') throw new HttpError(403, 'Guest account required.');
  const data = z.object({
    kind: z.enum(['complaint', 'feedback']),
    category: z.enum(['general', 'billing', 'service', 'room', 'dining', 'staff', 'other']),
    subject: text(140).min(5),
    message: text(4000).min(15),
    reservation_id: uuid.nullable().optional(),
  }).parse(req.body);

  if (data.reservation_id) {
    const owned = await pool.query('SELECT 1 FROM reservations WHERE id=$1 AND user_id=$2', [data.reservation_id, req.user!.id]);
    if (!owned.rowCount) throw new HttpError(404, 'Reservation not found in your account.');
  }

  const reference = `TKT-${randomBytes(6).toString('hex').toUpperCase()}`;
  const result = await pool.query(
    `INSERT INTO complaints(ticket_reference,kind,category,subject,message,reservation_id,
                            reporter_id,contact_name,contact_email)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id,ticket_reference,kind,category,subject,message,status,resolution_note,created_at,updated_at`,
    [reference, data.kind, data.category, data.subject, data.message, data.reservation_id ?? null,
      req.user!.id, `${req.user!.first_name} ${req.user!.last_name}`, req.user!.email],
  );
  res.status(201).json({ ticket: result.rows[0] });
}));
