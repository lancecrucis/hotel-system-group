import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireStaff, requireAdmin } from '../../../middleware/auth.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { route, uuid, text, date, time, money, HttpError } from '../../../shared/utils/http.js';
import {
  reservationSelect,
  expireHolds,
  lockedReservation,
  recordStatus,
  audit,
} from '../repositories/reservations.js';
import { allowedActions } from '../services/status.js';
import { roomAvailable, validateStay } from '../../hotel-reservations/repositories/rooms.js';
import { calculateHotelTotals } from '../../hotel-reservations/services/billing.js';
import { peakOccupancy, minutes, clock, tableFree, type DiningTable, type TableBooking } from '../../restaurant-reservations/repositories/capacity.js';

export const trackingRouter = Router();
trackingRouter.use(['/reservations', '/notifications', '/dashboard', '/activity', '/users'], requireUser);
trackingRouter.get(
  '/reservations',
  route(async (req, res) => {
    await expireHolds();
    const filter = z
      .object({
        search: text(160).default(''),
        type: z.enum(['hotel', 'restaurant', 'all']).default('all'),
        status: text(40).default('all'),
      })
      .parse(req.query);
    const result = await pool.query(
      `${reservationSelect} WHERE ($1::uuid IS NULL OR r.user_id=$1)
    AND ($2='all' OR r.reservation_type=$2) AND ($3='all' OR r.status=$3)
    AND ($4='' OR r.reservation_reference ILIKE '%'||$4||'%' OR r.contact_name ILIKE '%'||$4||'%') ORDER BY r.created_at DESC LIMIT 500`,
      [req.user!.role === 'customer' ? req.user!.id : null, filter.type, filter.status, filter.search],
    );
    res.json({ reservations: result.rows });
  }),
);
trackingRouter.get(
  '/reservations/:id',
  route(async (req, res) => {
    await expireHolds();
    const id = uuid.parse(req.params.id);
    const result = await pool.query(
      `${reservationSelect} WHERE r.id=$1 AND ($2::uuid IS NULL OR r.user_id=$2)`,
      [id, req.user!.role === 'customer' ? req.user!.id : null],
    );
    const reservation = result.rows[0];
    if (!reservation) throw new HttpError(404, 'Reservation not found.');
    const [history, payments, refunds] = await Promise.all([
      pool.query(
        'SELECT h.*,u.first_name AS changed_by_name FROM reservation_status_history h LEFT JOIN users u ON u.id=h.changed_by WHERE reservation_id=$1 ORDER BY changed_at,id',
        [id],
      ),
      pool.query('SELECT * FROM payments WHERE reservation_id=$1 ORDER BY created_at', [id]),
      pool.query(
        'SELECT f.* FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=$1 ORDER BY f.created_at',
        [id],
      ),
    ]);
    res.json({
      reservation,
      history: history.rows,
      payments: payments.rows,
      refunds: refunds.rows,
      allowed_actions: allowedActions(reservation.reservation_type, reservation.status, req.user!.role),
    });
  }),
);
trackingRouter.get(
  '/reservations/:id/invoice',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const reservation = (await pool.query('SELECT id,user_id,reservation_type FROM reservations WHERE id=$1', [id])).rows[0];
    if (!reservation || (req.user!.role === 'customer' && reservation.user_id !== req.user!.id))
      throw new HttpError(404, 'Invoice not found.');
    const invoice = (await pool.query('SELECT * FROM invoices WHERE reservation_id=$1', [id])).rows[0] ?? null;
    res.json({ invoice });
  }),
);
trackingRouter.patch(
  '/reservations/:id/status',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z.object({ status: text(30).min(1), reason: text(1000).default('') }).parse(req.body);
    await expireHolds();
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (!allowedActions(r.reservation_type, r.status, req.user!.role).includes(data.status))
        throw new HttpError(409, 'This status change is not allowed. Refresh the reservation.');
      if (r.status === 'pending' && new Date(r.hold_expires_at).getTime() <= Date.now())
        throw new HttpError(409, 'The hold expired. Please book again.');
      if (data.status === 'cancelled' && !data.reason)
        throw new HttpError(400, 'Please provide a cancellation reason.');
      const schedule =
        r.reservation_type === 'hotel'
          ? await c.query('SELECT check_in::text AS day FROM hotel_reservations WHERE reservation_id=$1', [
              id,
            ])
          : await c.query(
              'SELECT reservation_date::text AS day,start_time::text AS time FROM restaurant_reservations WHERE reservation_id=$1',
              [id],
            );
      const current = (
        await c.query("SELECT CURRENT_DATE::text AS day,to_char(LOCALTIME,'HH24:MI:SS') AS time")
      ).rows[0];
      const visit = schedule.rows[0];
      const policy =
        r.reservation_type === 'hotel'
          ? (await c.query('SELECT * FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0]
          : (await c.query('SELECT * FROM restaurant_settings WHERE id=1 FOR UPDATE')).rows[0];
      if (['checked_in', 'arrived', 'seated', 'no_show'].includes(data.status) && visit.day > current.day)
        throw new HttpError(400, 'Arrival and no-show actions are available on the reservation date.');
      if (
        data.status === 'checked_in' &&
        r.reservation_type === 'hotel' &&
        visit.day === current.day &&
        current.time < String(policy.check_in_time)
      ) {
        if (req.user!.role === 'customer' || !data.reason.trim())
          throw new HttpError(400, 'Hotel check-in starts at 3:00 PM. Staff must record an early check-in approval note.');
      }
      if (
        data.status === 'no_show' &&
        visit.day === current.day &&
        minutes(current.time) <
          minutes(r.reservation_type === 'hotel' ? policy.check_in_time : visit.time) +
            Number(policy.no_show_grace_minutes)
      )
        throw new HttpError(400, `The no-show grace period has not passed yet (${policy.no_show_grace_minutes} minutes).`);
      if (data.status === 'cancelled' && req.user!.role === 'customer' && r.status !== 'pending') {
        const cutoff =
          r.reservation_type === 'hotel'
            ? (
                await c.query(
                  `SELECT (h.check_in + s.check_in_time - (s.cancellation_notice_hours * interval '1 hour')) <= timezone('Asia/Taipei', now()) AS closed
                   FROM hotel_reservations h CROSS JOIN hotel_settings s WHERE h.reservation_id=$1`,
                  [id],
                )
              ).rows[0]
            : (
                await c.query(
                  `SELECT (d.reservation_date + d.start_time - (s.cancellation_notice_hours * interval '1 hour')) <= timezone('Asia/Taipei', now()) AS closed
                   FROM restaurant_reservations d CROSS JOIN restaurant_settings s WHERE d.reservation_id=$1`,
                  [id],
                )
              ).rows[0];
        if (cutoff?.closed) throw new HttpError(409, 'The cancellation deadline has passed. Please contact the front desk.');
      }
      if (req.user!.role === 'customer' && visit.day < current.day)
        throw new HttpError(400, 'Please contact reception to change a past reservation.');
      if (data.status === 'checked_out') {
        const balance = await c.query(
          `SELECT r.total_amount-coalesce((SELECT sum(amount) FROM payments WHERE reservation_id=r.id),0)+coalesce((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=r.id),0) AS due FROM reservations r WHERE r.id=$1`,
          [id],
        );
        if (Number(balance.rows[0].due) > 0)
          throw new HttpError(409, 'Record the outstanding payment before checking out.');
      }
      if (data.status === 'checked_in') {
        const roomId = (await c.query('SELECT room_id FROM hotel_reservations WHERE reservation_id=$1', [id])).rows[0].room_id;
        await c.query('SELECT id FROM rooms WHERE id=$1 FOR UPDATE', [roomId]);
        const roomState = (await c.query('SELECT status,housekeeping_status FROM rooms WHERE id=$1', [roomId])).rows[0];
        if (!['clean', 'inspected'].includes(roomState.housekeeping_status))
          throw new HttpError(409, 'The room must be cleaned and inspected before check-in.');
        const occupied = await c.query(
          "SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=$1 AND r.status='checked_in' AND r.id<>$2",
          [roomId, id],
        );
        if (occupied.rowCount)
          throw new HttpError(
            409,
            'The previous guest is still checked in to this room. Check them out first.',
          );
      }
      await c.query(
        `UPDATE reservations SET status=$1,updated_at=now(),hold_expires_at=NULL,cancelled_at=CASE WHEN $1='cancelled' THEN now() ELSE cancelled_at END,cancellation_reason=CASE WHEN $1='cancelled' THEN $2 ELSE cancellation_reason END WHERE id=$3`,
        [data.status, data.reason, id],
      );
      const field: Record<string, string> = {
        checked_in: 'checked_in_at',
        checked_out: 'checked_out_at',
        arrived: 'arrived_at',
        seated: 'seated_at',
        completed: 'completed_at',
      };
      if (field[data.status])
        await c.query(
          `UPDATE ${r.reservation_type === 'hotel' ? 'hotel_reservations' : 'restaurant_reservations'} SET ${field[data.status]}=now() WHERE reservation_id=$1`,
          [id],
        );
      if (data.status === 'checked_out' && r.reservation_type === 'hotel') {
        const roomId = (await c.query('SELECT room_id FROM hotel_reservations WHERE reservation_id=$1', [id])).rows[0].room_id;
        await c.query(
          "UPDATE rooms SET housekeeping_status='dirty',housekeeping_notes='Checkout requires room turnover.',housekeeping_updated_at=now() WHERE id=$1",
          [roomId],
        );
        const invoice = (await c.query('SELECT id FROM invoices WHERE reservation_id=$1 FOR UPDATE', [id])).rows[0];
        if (invoice) {
          await c.query(
            "UPDATE invoices SET subtotal_amount=$1,tax_amount=$2,service_fee_amount=$3,total_amount=$4,status='paid',paid_at=now() WHERE id=$5",
            [r.subtotal_amount, r.tax_amount, r.service_fee_amount, r.total_amount, invoice.id],
          );
        } else {
          await c.query(
            "INSERT INTO invoices(reservation_id,invoice_number,subtotal_amount,tax_amount,service_fee_amount,total_amount,status,paid_at) VALUES($1,$2,$3,$4,$5,$6,'paid',now())",
            [id, `INV-${randomBytes(6).toString('hex').toUpperCase()}`, r.subtotal_amount, r.tax_amount, r.service_fee_amount, r.total_amount],
          );
        }
      }
      const reason = data.reason || `Reservation ${data.status.replaceAll('_', ' ')}.`;
      await recordStatus(c, r, data.status, reason, req.user!.id);
      if (req.user!.role !== 'customer')
        await audit(
          c,
          req.user!.id,
          'status_change',
          'reservation',
          id,
          `${r.reservation_reference}: ${r.status} → ${data.status}. ${data.reason}`,
        );
    });
    res.json({ ok: true });
  }),
);
trackingRouter.patch(
  '/reservations/:id/schedule',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    await expireHolds();
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (!['pending', 'confirmed'].includes(r.status))
        throw new HttpError(409, 'Only pending or confirmed reservations can be rescheduled.');
      if (r.status === 'pending' && (!r.hold_expires_at || new Date(r.hold_expires_at).getTime() <= Date.now()))
        throw new HttpError(409, 'The hold expired. Please confirm the reservation again before rescheduling.');

      if (r.reservation_type === 'hotel') {
        const data = z.object({ check_in: date, check_out: date }).parse(req.body);
        const current = (
          await c.query(
            'SELECT room_id,check_in::text AS check_in,check_out::text AS check_out,price_per_night FROM hotel_reservations WHERE reservation_id=$1 FOR UPDATE',
            [id],
          )
        ).rows[0];
        const stayNights = await validateStay(c, data.check_in, data.check_out);
        if (!stayNights) throw new HttpError(400, 'Choose a future stay between 1 and 30 nights.');
        await c.query('SELECT id FROM rooms WHERE id=$1 FOR UPDATE', [current.room_id]);
        if (!(await roomAvailable(c, current.room_id, data.check_in, data.check_out, id)))
          throw new HttpError(409, 'That room is not available for the new dates. Choose another date range.');
        const billing = (await c.query('SELECT tax_rate,service_fee_rate FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0];
        const totals = calculateHotelTotals(Number(current.price_per_night) * stayNights, Number(billing.tax_rate), Number(billing.service_fee_rate));
        await c.query('UPDATE hotel_reservations SET check_in=$1,check_out=$2 WHERE reservation_id=$3', [data.check_in, data.check_out, id]);
        await c.query('UPDATE reservations SET subtotal_amount=$1,tax_amount=$2,service_fee_amount=$3,total_amount=$4,updated_at=now() WHERE id=$5', [totals.subtotal, totals.tax, totals.serviceFee, totals.total, id]);
        await audit(c, req.user!.id, 'reschedule', 'reservation', id, `${r.reservation_reference}: hotel stay moved from ${current.check_in}–${current.check_out} to ${data.check_in}–${data.check_out}.`);
        if (r.user_id)
          await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
            r.user_id,
            id,
            'Reservation rescheduled',
            `Your hotel reservation ${r.reservation_reference} was moved to ${data.check_in}–${data.check_out}.`,
          ]);
      } else {
        const data = z.object({ reservation_date: date, start_time: time }).parse(req.body);
        const currentReservation = (
          await c.query(
            'SELECT reservation_date::text AS reservation_date,start_time::text AS start_time,guest_count,table_id FROM restaurant_reservations WHERE reservation_id=$1 FOR UPDATE',
            [id],
          )
        ).rows[0];
        const settings = (await c.query('SELECT * FROM restaurant_settings WHERE id=1 FOR UPDATE')).rows[0];
        const now = (await c.query("SELECT CURRENT_DATE::text AS today,to_char(LOCALTIME,'HH24:MI') AS time")).rows[0];
        const start = minutes(data.start_time);
        const end = clock(start + 60);
        if (
          data.reservation_date < now.today ||
          (data.reservation_date === now.today && data.start_time <= now.time)
        )
          throw new HttpError(400, 'Choose a future dining time.');
        if (
          start < minutes(settings.opening_time) ||
          start + 60 > minutes(settings.closing_time) ||
          (start - minutes(settings.opening_time)) % 30 !== 0
        )
          throw new HttpError(400, 'Choose a time on a 30-minute interval during opening hours.');

        const tables = (
          await c.query<DiningTable>(
            'SELECT * FROM dining_tables WHERE active=true AND capacity >= $1 ORDER BY capacity,name FOR UPDATE',
            [currentReservation.guest_count],
          )
        ).rows;
        const bookings = (
          await c.query<TableBooking>(
            `SELECT d.table_id,d.start_time,d.end_time,to_char(d.completed_at,'HH24:MI') AS completed_time
             FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
             WHERE d.reservation_date=$1 AND r.id<>$2 AND
             (r.status IN ('confirmed','arrived','seated','completed') OR
              (r.status='pending' AND r.hold_expires_at>now()))`,
            [data.reservation_date, id],
          )
        ).rows;
        const table =
          tables.find((candidate) => candidate.id === currentReservation.table_id && tableFree(bookings, candidate.id, start)) ??
          tables.find((candidate) => tableFree(bookings, candidate.id, start));
        if (!table) throw new HttpError(409, 'No table is available at the new time. Choose another time.');
        const occupied = await peakOccupancy(c, data.reservation_date, data.start_time, end, id);
        if (occupied + currentReservation.guest_count > settings.max_capacity)
          throw new HttpError(409, 'That time is at the restaurant capacity limit. Choose another time.');
        await c.query('UPDATE restaurant_reservations SET reservation_date=$1,start_time=$2,end_time=$3,table_id=$4 WHERE reservation_id=$5', [data.reservation_date, data.start_time, end, table.id, id]);
        await c.query('UPDATE reservations SET updated_at=now() WHERE id=$1', [id]);
        await audit(c, req.user!.id, 'reschedule', 'reservation', id, `${r.reservation_reference}: dining visit moved from ${currentReservation.reservation_date} ${currentReservation.start_time.slice(0, 5)} to ${data.reservation_date} ${data.start_time}.`);
        if (r.user_id)
          await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
            r.user_id,
            id,
            'Reservation rescheduled',
            `Your dining reservation ${r.reservation_reference} was moved to ${data.reservation_date} at ${data.start_time}.`,
          ]);
      }
    });
    res.json({ ok: true });
  }),
);
trackingRouter.patch(
  '/reservations/:id/edit',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z
      .object({
        contact_name: text(160).min(2),
        contact_email: z.email().max(254),
        contact_phone: text(18).regex(/^\+63[0-9 ]{9,14}$/, 'Use a Philippine number beginning with +63'),
        special_requests: text(2000),
        guest_count: z.number().int().min(1).max(500).optional(),
        room_id: uuid.optional(),
        table_id: uuid.nullable().optional(),
      })
      .parse(req.body);
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (['cancelled', 'expired', 'no_show', 'checked_out', 'completed'].includes(r.status))
        throw new HttpError(409, 'This reservation is closed and cannot be edited.');
      if (r.reservation_type === 'hotel') {
        const current = (
          await c.query(
            'SELECT h.*,h.check_in::text AS arrival_date FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.reservation_id=$1 FOR UPDATE',
            [id],
          )
        ).rows[0];
        const guestCount = data.guest_count ?? current.guest_count;
        const roomId = data.room_id ?? current.room_id;
        if (r.status === 'checked_in' && (roomId !== current.room_id || guestCount !== current.guest_count))
          throw new HttpError(409, 'Room assignment and guest count cannot change after check-in.');
        const room = (await c.query('SELECT * FROM rooms WHERE id=$1 FOR UPDATE', [roomId])).rows[0];
        if (!room || room.status !== 'available' || !['clean', 'inspected'].includes(room.housekeeping_status) || room.capacity < guestCount)
          throw new HttpError(409, 'The selected room is not ready or cannot fit this party.');
        if (r.status !== 'checked_in' && !(await roomAvailable(c, roomId, current.check_in, current.check_out, id)))
          throw new HttpError(409, 'The selected room is not available for these dates.');
        const billing = (await c.query('SELECT tax_rate,service_fee_rate FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0];
        const nights = await validateStay(c, current.check_in, current.check_out);
        const totals = r.status === 'checked_in'
          ? { subtotal: Number(r.subtotal_amount), tax: Number(r.tax_amount), serviceFee: Number(r.service_fee_amount), total: Number(r.total_amount) }
          : calculateHotelTotals(Number(room.price_per_night) * Number(nights ?? 1), Number(billing.tax_rate), Number(billing.service_fee_rate));
        await c.query(
          'UPDATE reservations SET contact_name=$1,contact_email=$2,contact_phone=$3,subtotal_amount=$4,tax_amount=$5,service_fee_amount=$6,total_amount=$7,updated_at=now() WHERE id=$8',
          [data.contact_name, data.contact_email, data.contact_phone, totals.subtotal, totals.tax, totals.serviceFee, totals.total, id],
        );
        await c.query(
          'UPDATE hotel_reservations SET room_id=$1,guest_count=$2,price_per_night=$3,special_requests=$4 WHERE reservation_id=$5',
          [roomId, guestCount, room.price_per_night, data.special_requests, id],
        );
      } else {
        const current = (
          await c.query('SELECT * FROM restaurant_reservations WHERE reservation_id=$1 FOR UPDATE', [id])
        ).rows[0];
        const settings = (await c.query('SELECT * FROM restaurant_settings WHERE id=1 FOR UPDATE')).rows[0];
        const guestCount = data.guest_count ?? current.guest_count;
        if (guestCount > settings.max_guest_per_booking) throw new HttpError(400, 'Party size exceeds the restaurant limit.');
        const requestedTableId = data.table_id ?? current.table_id;
        const tables = (
          await c.query<DiningTable>(
            'SELECT * FROM dining_tables WHERE active=true AND ($1::uuid IS NULL OR id=$1) AND capacity >= $2 ORDER BY capacity,name FOR UPDATE',
            [requestedTableId ?? null, guestCount],
          )
        ).rows;
        const bookings = (
          await c.query<TableBooking>(
            `SELECT d.table_id,d.start_time,d.end_time,to_char(d.completed_at,'HH24:MI') AS completed_time
             FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
             WHERE d.reservation_date=$1 AND r.id<>$2 AND
             (r.status IN ('confirmed','arrived','seated','completed') OR
              (r.status='pending' AND r.hold_expires_at>now()))`,
            [current.reservation_date, id],
          )
        ).rows;
        const start = minutes(current.start_time);
        const table = tables.find((candidate) => tableFree(bookings, candidate.id, start));
        if (!table) throw new HttpError(409, 'No suitable table is available for the updated party size.');
        await c.query('UPDATE reservations SET contact_name=$1,contact_email=$2,contact_phone=$3,updated_at=now() WHERE id=$4', [data.contact_name, data.contact_email, data.contact_phone, id]);
        await c.query('UPDATE restaurant_reservations SET guest_count=$1,table_id=$2,special_requests=$3 WHERE reservation_id=$4', [guestCount, table.id, data.special_requests, id]);
      }
      await audit(c, req.user!.id, 'edit_reservation', 'reservation', id, `${r.reservation_reference}: reservation details updated.`);
      if (r.user_id)
        await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
          r.user_id,
          id,
          'Reservation details updated',
          `The front desk updated reservation ${r.reservation_reference}.`,
        ]);
    });
    res.json({ ok: true });
  }),
);
trackingRouter.post(
  '/reservations/:id/payments',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z
      .object({
        amount: money,
        payment_method: z.enum(['cash', 'bank_transfer', 'external_card']),
        transaction_reference: text(100).min(3),
      })
      .parse(req.body);
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (!['confirmed', 'checked_in'].includes(r.status))
        throw new HttpError(409, 'Payments are accepted for confirmed or checked-in hotel reservations.');
      const paid = await c.query(
        'SELECT coalesce(sum(amount),0) AS n FROM payments WHERE reservation_id=$1',
        [id],
      );
      if (Math.round(data.amount * 100) > Math.round((Number(r.total_amount) - Number(paid.rows[0].n)) * 100))
        throw new HttpError(409, 'Payment exceeds the outstanding balance.');
      await c.query(
        'INSERT INTO payments(reservation_id,amount,payment_method,transaction_reference) VALUES($1,$2,$3,$4)',
        [id, data.amount, data.payment_method, data.transaction_reference],
      );
      await audit(
        c,
        req.user!.id,
        'record_payment',
        'reservation',
        id,
        `Recorded ${data.amount} via ${data.payment_method}.`,
      );
      if (r.user_id)
        await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
          r.user_id,
          id,
          'Payment recorded',
          `Payment of ${data.amount} recorded for ${r.reservation_reference}.`,
        ]);
    });
    res.status(201).json({ ok: true });
  }),
);
trackingRouter.post(
  '/reservations/:id/refunds',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z
      .object({ payment_id: uuid, refund_amount: money, refund_reason: text(1000).min(3) })
      .parse(req.body);
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (!['cancelled', 'checked_out', 'completed', 'no_show'].includes(r.status))
        throw new HttpError(409, 'Finish or cancel the reservation before recording a refund.');
      const p = (
        await c.query('SELECT * FROM payments WHERE id=$1 AND reservation_id=$2 FOR UPDATE', [
          data.payment_id,
          id,
        ])
      ).rows[0];
      if (!p) throw new HttpError(404, 'Payment not found.');
      const prior = (
        await c.query('SELECT coalesce(sum(refund_amount),0) AS n FROM refunds WHERE payment_id=$1', [p.id])
      ).rows[0];
      const remaining = Math.round(Number(p.amount) * 100) - Math.round(Number(prior.n) * 100);
      if (Math.round(data.refund_amount * 100) > remaining)
        throw new HttpError(409, 'Refund exceeds the unrefunded payment amount.');
      await c.query(
        'INSERT INTO refunds(payment_id,refund_amount,refund_reason,refund_reference,processed_by) VALUES($1,$2,$3,$4,$5)',
        [
          p.id,
          data.refund_amount,
          data.refund_reason,
          `REF-${randomBytes(6).toString('hex').toUpperCase()}`,
          req.user!.id,
        ],
      );
      await c.query('UPDATE payments SET payment_status=$1,updated_at=now() WHERE id=$2', [
        Math.round(data.refund_amount * 100) === remaining ? 'refunded' : 'partially_refunded',
        p.id,
      ]);
      await audit(
        c,
        req.user!.id,
        'record_refund',
        'reservation',
        id,
        `Refund ${data.refund_amount}: ${data.refund_reason}`,
      );
      if (r.user_id)
        await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
          r.user_id,
          id,
          'Refund recorded',
          `A refund of ${data.refund_amount} was recorded for ${r.reservation_reference}.`,
        ]);
    });
    res.status(201).json({ ok: true });
  }),
);
trackingRouter.get(
  '/notifications',
  route(async (req, res) => {
    res.json({
      notifications: (
        await pool.query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 200', [
          req.user!.id,
        ])
      ).rows,
    });
  }),
);
trackingRouter.patch(
  '/notifications/read',
  route(async (req, res) => {
    await pool.query('UPDATE notifications SET is_read=true WHERE user_id=$1', [req.user!.id]);
    res.json({ ok: true });
  }),
);
trackingRouter.patch(
  '/notifications/:id/read',
  route(async (req, res) => {
    await pool.query(
      'UPDATE notifications SET is_read=true WHERE id=$1 AND user_id=$2',
      [req.params.id, req.user!.id],
    );
    res.json({ ok: true });
  }),
);
trackingRouter.get(
  '/dashboard',
  requireStaff,
  route(async (_req, res) => {
    await expireHolds();
    const result = await pool.query(`SELECT
    (SELECT count(*) FROM reservations WHERE status='pending')::integer AS pending,
    (SELECT count(*) FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.check_in=CURRENT_DATE AND r.status='confirmed')::integer AS arrivals,
    (SELECT count(*) FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.check_out<=CURRENT_DATE AND r.status='checked_in')::integer AS departures,
    (SELECT count(*) FROM reservations WHERE status='checked_in')::integer AS in_house,
    (SELECT coalesce(sum(d.guest_count),0) FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id WHERE d.reservation_date=CURRENT_DATE AND r.status IN ('confirmed','arrived','seated'))::integer AS diners,
    (SELECT coalesce(sum(amount),0) FROM payments WHERE paid_at::date=CURRENT_DATE)-(SELECT coalesce(sum(refund_amount),0) FROM refunds WHERE processed_at::date=CURRENT_DATE) AS receipts,
    (SELECT count(*) FROM rooms WHERE housekeeping_status IN ('dirty','cleaning'))::integer AS needs_cleaning,
    CURRENT_DATE::text AS today`);
    res.json({ summary: result.rows[0] });
  }),
);
const reportRange = z.object({
  from: date.default(() => dayOffset(-30)),
  to: date.default(() => dayOffset(0)),
});
function dayOffset(offset: number) {
  const today = new Date();
  today.setUTCDate(today.getUTCDate() + offset);
  return today.toISOString().slice(0, 10);
}
trackingRouter.get(
  '/reports/summary',
  requireStaff,
  route(async (req, res) => {
    const range = reportRange.parse(req.query);
    if (range.from > range.to) throw new HttpError(400, 'From date must be on or before To date.');
    const [hotelStatus, restaurantStatus, hotelTotals, restaurantTotals, paymentsByMethod, daily] =
      await Promise.all([
        pool.query(
          `SELECT status,count(*)::integer AS count FROM reservations
           WHERE reservation_type='hotel' AND created_at::date BETWEEN $1 AND $2
           GROUP BY status ORDER BY status`,
          [range.from, range.to],
        ),
        pool.query(
          `SELECT status,count(*)::integer AS count FROM reservations
           WHERE reservation_type='restaurant' AND created_at::date BETWEEN $1 AND $2
           GROUP BY status ORDER BY status`,
          [range.from, range.to],
        ),
        pool.query(
          `SELECT
             count(*)::integer AS bookings,
             coalesce(sum(h.check_out - h.check_in),0)::integer AS room_nights,
             coalesce(sum(r.subtotal_amount),0) AS subtotal,
             coalesce(sum(r.tax_amount),0) AS tax,
             coalesce(sum(r.service_fee_amount),0) AS service_fee,
             coalesce(sum(r.total_amount),0) AS total,
             coalesce((SELECT sum(p.amount) FROM payments p JOIN reservations pr ON pr.id=p.reservation_id
               WHERE pr.reservation_type='hotel' AND p.paid_at::date BETWEEN $1 AND $2),0) AS paid,
             coalesce((SELECT sum(f.refund_amount) FROM refunds f
               JOIN payments p ON p.id=f.payment_id
               JOIN reservations pr ON pr.id=p.reservation_id
               WHERE pr.reservation_type='hotel' AND f.processed_at::date BETWEEN $1 AND $2),0) AS refunded
           FROM reservations r
           JOIN hotel_reservations h ON h.reservation_id=r.id
           WHERE r.reservation_type='hotel' AND r.created_at::date BETWEEN $1 AND $2`,
          [range.from, range.to],
        ),
        pool.query(
          `SELECT
             count(*)::integer AS bookings,
             coalesce(sum(d.guest_count),0)::integer AS covers,
             count(*) FILTER (WHERE r.status='completed')::integer AS completed,
             count(*) FILTER (WHERE r.status='no_show')::integer AS no_show,
             count(*) FILTER (WHERE r.status='cancelled')::integer AS cancelled
           FROM reservations r
           JOIN restaurant_reservations d ON d.reservation_id=r.id
           WHERE r.reservation_type='restaurant' AND r.created_at::date BETWEEN $1 AND $2`,
          [range.from, range.to],
        ),
        pool.query(
          `SELECT p.payment_method AS method,count(*)::integer AS count,coalesce(sum(p.amount),0) AS amount
           FROM payments p
           WHERE p.paid_at::date BETWEEN $1 AND $2
           GROUP BY p.payment_method ORDER BY p.payment_method`,
          [range.from, range.to],
        ),
        pool.query(
          `WITH days AS (
             SELECT generate_series($1::date, $2::date, interval '1 day')::date AS day
           ),
           hotel AS (
             SELECT r.created_at::date AS day, count(*)::int AS n
             FROM reservations r WHERE r.reservation_type='hotel' AND r.created_at::date BETWEEN $1 AND $2
             GROUP BY 1
           ),
           rest AS (
             SELECT r.created_at::date AS day, count(*)::int AS n, coalesce(sum(d.guest_count),0)::int AS covers
             FROM reservations r
             JOIN restaurant_reservations d ON d.reservation_id=r.id
             WHERE r.reservation_type='restaurant' AND r.created_at::date BETWEEN $1 AND $2
             GROUP BY 1
           ),
           pay AS (
             SELECT paid_at::date AS day, coalesce(sum(amount),0) AS amount
             FROM payments WHERE paid_at::date BETWEEN $1 AND $2 GROUP BY 1
           )
           SELECT to_char(days.day,'YYYY-MM-DD') AS day,
             coalesce(hotel.n,0) AS hotel_bookings,
             coalesce(rest.n,0) AS restaurant_bookings,
             coalesce(rest.covers,0) AS covers,
             coalesce(pay.amount,0) AS payments
           FROM days
           LEFT JOIN hotel ON hotel.day=days.day
           LEFT JOIN rest ON rest.day=days.day
           LEFT JOIN pay ON pay.day=days.day
           ORDER BY days.day`,
          [range.from, range.to],
        ),
      ]);
    const ht = hotelTotals.rows[0];
    const paid = Number(ht.paid);
    const refunded = Number(ht.refunded);
    res.json({
      range,
      hotel_by_status: hotelStatus.rows,
      restaurant_by_status: restaurantStatus.rows,
      hotel_totals: {
        bookings: ht.bookings,
        room_nights: ht.room_nights,
        subtotal: ht.subtotal,
        tax: ht.tax,
        service_fee: ht.service_fee,
        total: ht.total,
        paid: ht.paid,
        refunded: ht.refunded,
        net: String(paid - refunded),
      },
      restaurant_totals: restaurantTotals.rows[0],
      payments_by_method: paymentsByMethod.rows,
      daily: daily.rows,
    });
  }),
);
trackingRouter.get(
  '/reports/reservations',
  requireStaff,
  route(async (req, res) => {
    const range = reportRange.parse(req.query);
    if (range.from > range.to) throw new HttpError(400, 'From date must be on or before To date.');
    const result = await pool.query(
      `${reservationSelect}
       WHERE r.created_at::date BETWEEN $1 AND $2
       ORDER BY r.created_at DESC LIMIT 500`,
      [range.from, range.to],
    );
    res.json({ reservations: result.rows });
  }),
);
trackingRouter.get(
  '/reports/payments',
  requireStaff,
  route(async (req, res) => {
    const range = reportRange.parse(req.query);
    if (range.from > range.to) throw new HttpError(400, 'From date must be on or before To date.');
    const result = await pool.query(
      `SELECT p.*, r.reservation_reference, r.reservation_type
       FROM payments p
       JOIN reservations r ON r.id=p.reservation_id
       WHERE p.paid_at::date BETWEEN $1 AND $2
       ORDER BY p.paid_at DESC LIMIT 500`,
      [range.from, range.to],
    );
    res.json({ payments: result.rows });
  }),
);
trackingRouter.get(
  '/activity',
  requireStaff,
  route(async (_req, res) => {
    res.json({
      logs: (
        await pool.query(
          'SELECT l.*,u.first_name,u.last_name FROM admin_activity_logs l JOIN users u ON u.id=l.user_id ORDER BY l.created_at DESC LIMIT 200',
        )
      ).rows,
    });
  }),
);
trackingRouter.get(
  '/users',
  requireAdmin,
  route(async (_req, res) => {
    res.json({
      users: (
        await pool.query(
          'SELECT id,role,first_name,last_name,email,phone_number,created_at FROM users ORDER BY created_at DESC LIMIT 500',
        )
      ).rows,
    });
  }),
);
trackingRouter.patch(
  '/users/:id/role',
  requireAdmin,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id),
      data = z.object({ role: z.enum(['customer', 'staff', 'admin']) }).parse(req.body);
    if (id === req.user!.id) throw new HttpError(400, 'You cannot change your own role.');
    await transaction(async (c) => {
      const result = await c.query('UPDATE users SET role=$1,updated_at=now() WHERE id=$2 RETURNING id', [
        data.role,
        id,
      ]);
      if (!result.rowCount) throw new HttpError(404, 'User not found.');
      await c.query('DELETE FROM auth_sessions WHERE user_id=$1', [id]);
      await audit(
        c,
        req.user!.id,
        'change_role',
        'user',
        id,
        `Assigned role ${data.role}. Existing sessions revoked.`,
      );
    });
    res.json({ ok: true });
  }),
);
