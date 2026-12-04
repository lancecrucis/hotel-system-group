import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireHotelStaff, isHotelDesk } from '../../../middleware/auth.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { route, uuid, text, date, time, money, HttpError } from '../../../shared/utils/http.js';
import { roomAvailable, validateStay } from '../repositories/rooms.js';
import { audit, expireHolds, reservationSelect } from '../../reservation-tracking/repositories/reservations.js';
import { createHotelReservation, hotelReservationInput } from '../services/reservations.js';
import { xenditConfigured } from '../../payments/services/xendit.js';
import { createOnlineCheckout } from '../../payments/services/checkout.js';

export const hotelRouter = Router();
const safeImage = z.union([
  z.literal(''),
  z.url().refine((v) => /^https?:\/\//.test(v), 'Use an http or https image URL'),
]);
const roomSchema = z.object({
  room_number: text(20).min(1),
  room_type: text(80).min(1),
  description: text(2000),
  price_per_night: money,
  capacity: z.number().int().min(1).max(20),
  bed_type: text(80).min(1),
  bed_count: z.number().int().min(1).max(10),
  status: z.enum(['available', 'needs_preparation', 'maintenance', 'inactive']),
  image_url: safeImage,
  has_wifi: z.boolean(),
  breakfast_included: z.boolean(),
  special_amenities: text(1000),
  images: z
    .array(safeImage.pipe(z.string().min(1)))
    .max(8)
    .default([]),
});
const hotelSettingsSchema = z.object({
  check_in_time: time,
  check_out_time: time,
  cancellation_notice_hours: z.number().int().min(0).max(168),
  no_show_grace_minutes: z.number().int().min(0).max(1440),
  tax_rate: z.number().min(0).max(100),
  service_fee_rate: z.number().min(0).max(100),
});
hotelRouter.get(
  '/settings',
  route(async (_req, res) => {
    res.json({ settings: (await pool.query('SELECT * FROM hotel_settings WHERE id=1')).rows[0] });
  }),
);
hotelRouter.put(
  '/settings',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    const data = hotelSettingsSchema.parse(req.body);
    await transaction(async (c) => {
      await c.query('SELECT id FROM hotel_settings WHERE id=1 FOR UPDATE');
      await c.query(
        'UPDATE hotel_settings SET check_in_time=$1,check_out_time=$2,cancellation_notice_hours=$3,no_show_grace_minutes=$4,tax_rate=$5,service_fee_rate=$6,updated_at=now() WHERE id=1',
        [data.check_in_time, data.check_out_time, data.cancellation_notice_hours, data.no_show_grace_minutes, data.tax_rate, data.service_fee_rate],
      );
      await audit(c, req.user!.id, 'update', 'hotel_settings', null, 'Updated hotel policies and room billing rates.');
    });
    res.json({ ok: true });
  }),
);
hotelRouter.get(
  '/operations',
  requireUser,
  requireHotelStaff,
  route(async (_req, res) => {
    await expireHolds();
    const [arrivals, occupied, departures, needsCleaning, roomCounts] = await Promise.all([
      pool.query(
        `${reservationSelect}
         JOIN hotel_reservations h ON h.reservation_id=r.id
         WHERE r.reservation_type='hotel' AND r.status IN ('pending','confirmed')
           AND h.check_in=CURRENT_DATE
         ORDER BY CASE r.status WHEN 'confirmed' THEN 0 ELSE 1 END,h.check_in,r.created_at`,
      ),
      pool.query(
        `${reservationSelect}
         JOIN hotel_reservations h ON h.reservation_id=r.id
         WHERE r.reservation_type='hotel' AND r.status='checked_in'
         ORDER BY h.check_out,h.room_id`,
      ),
      pool.query(
        `${reservationSelect}
         JOIN hotel_reservations h ON h.reservation_id=r.id
         WHERE r.reservation_type='hotel' AND r.status='checked_in'
           AND h.check_out<=CURRENT_DATE
         ORDER BY h.check_out,h.room_id`,
      ),
      pool.query(
        `SELECT rm.id,rm.room_number,rm.room_type,
                recent.contact_name,recent.reservation_reference,recent.checked_out_at
         FROM rooms rm
         LEFT JOIN LATERAL (
           SELECT r.contact_name,r.reservation_reference,h.checked_out_at
           FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
           WHERE h.room_id=rm.id AND r.status='checked_out'
           ORDER BY h.checked_out_at DESC NULLS LAST,r.updated_at DESC LIMIT 1
         ) recent ON true
         WHERE rm.status='needs_preparation'
         ORDER BY rm.room_number`,
      ),
      pool.query(
        `SELECT CASE
           WHEN rm.status<>'available' THEN rm.status
           WHEN EXISTS (
             SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
             WHERE h.room_id=rm.id AND r.status='checked_in'
           ) THEN 'occupied'
           WHEN EXISTS (
             SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
             WHERE h.room_id=rm.id AND h.check_in<=CURRENT_DATE AND h.check_out>CURRENT_DATE
               AND (r.status='confirmed' OR (r.status='pending' AND r.hold_expires_at>now()))
           ) THEN 'reserved'
           ELSE 'available'
         END AS status,count(*)::int AS count
         FROM rooms rm GROUP BY 1`,
      ),
    ]);
    const rooms: Record<string, number> = {
      available: 0,
      reserved: 0,
      occupied: 0,
      needs_preparation: 0,
      maintenance: 0,
      inactive: 0,
    };
    for (const row of roomCounts.rows) rooms[row.status] = row.count;
    res.json({
      today: (await pool.query('SELECT CURRENT_DATE::text AS today')).rows[0].today,
      arrivals: arrivals.rows,
      occupied: occupied.rows,
      departures: departures.rows,
      needs_cleaning: needsCleaning.rows,
      room_counts: rooms,
    });
  }),
);
hotelRouter.get(
  '/rooms',
  route(async (req, res) => {
    const filter = z
      .object({
        check_in: date.optional(),
        check_out: date.optional(),
        guests: z.coerce.number().int().min(1).max(6).default(1),
        room_type: z.string().max(80).default(''),
        include_unavailable: z.coerce.boolean().default(false),
      })
      .parse(req.query);
    if (!!filter.check_in !== !!filter.check_out)
      throw new HttpError(400, 'Choose both check-in and check-out dates.');
    if (filter.check_in && !(await validateStay(pool, filter.check_in, filter.check_out!)))
      throw new HttpError(400, 'Choose a future stay between 1 and 30 nights.');
    const result = await pool.query(
      `SELECT rm.*,
        CASE WHEN rm.status <> 'available' THEN rm.status
             WHEN EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=rm.id AND r.status='checked_in') THEN 'occupied'
             WHEN EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=rm.id AND h.check_in<=CURRENT_DATE AND h.check_out>CURRENT_DATE AND (r.status='confirmed' OR (r.status='pending' AND r.hold_expires_at>now()))) THEN 'reserved'
             ELSE 'available' END AS front_desk_status,
        COALESCE((SELECT json_agg(i ORDER BY i.display_order) FROM room_images i WHERE i.room_id=rm.id),'[]') AS images,
        COALESCE((SELECT round(avg(rr.rating)::numeric,1) FROM room_ratings rr WHERE rr.room_id=rm.id),0)::float AS rating,
        (SELECT count(*)::int FROM room_ratings rr WHERE rr.room_id=rm.id) AS rating_count
    FROM rooms rm WHERE ($1::boolean OR $2::boolean OR status='available') AND capacity>=$3
    AND ($4::text='' OR room_type=$4) ORDER BY price_per_night,room_number`,
      [isHotelDesk(req.user?.role), filter.include_unavailable, filter.guests, filter.room_type],
    );
    const rooms = [];
    for (const room of result.rows) {
      const available =
        room.status === 'available' &&
        (!filter.check_in
          ? room.front_desk_status === 'available'
          : await roomAvailable(pool, room.id, filter.check_in, filter.check_out!));
      if (available || filter.include_unavailable || (req.user?.role !== 'customer' && req.user)) {
        rooms.push({
          ...room,
          available,
          availability_reason: available ? null : room.status !== 'available' || (!filter.check_in && room.front_desk_status !== 'available') ? 'unavailable' : 'fully_booked',
        });
      }
    }
    const roomTypes = await pool.query(
      "SELECT DISTINCT room_type FROM rooms WHERE status='available' ORDER BY room_type",
    );
    res.json({ rooms, room_types: roomTypes.rows.map((row: { room_type: string }) => row.room_type) });
  }),
);
async function saveRoom(id: string | null, data: z.infer<typeof roomSchema>, actor: string) {
  return transaction(async (c) => {
    if (id) {
      const old = await c.query('SELECT id FROM rooms WHERE id=$1 FOR UPDATE', [id]);
      if (!old.rowCount) throw new HttpError(404, 'Room not found.');
      const conflict = await c.query(
        `SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=$1
        AND r.status IN ('pending','confirmed','checked_in') AND (r.status<>'pending' OR r.hold_expires_at>now())
        AND (h.guest_count>$2 OR $3<>'available') LIMIT 1`,
        [id, data.capacity, data.status],
      );
      if (conflict.rowCount)
        throw new HttpError(
          409,
          'Active bookings prevent this capacity or room-status change. Resolve those bookings first.',
        );
    }
    const values = [
      data.room_number,
      data.room_type,
      data.description,
      data.price_per_night,
      data.capacity,
      data.bed_type,
      data.bed_count,
      data.status,
      data.image_url,
      data.has_wifi,
      data.breakfast_included,
      data.special_amenities,
    ];
    const result = id
      ? await c.query(
          `UPDATE rooms SET room_number=$1,room_type=$2,description=$3,price_per_night=$4,capacity=$5,bed_type=$6,bed_count=$7,status=$8,image_url=$9,has_wifi=$10,breakfast_included=$11,special_amenities=$12 WHERE id=$13 RETURNING *`,
          [...values, id],
        )
      : await c.query(
          `INSERT INTO rooms(room_number,room_type,description,price_per_night,capacity,bed_type,bed_count,status,image_url,has_wifi,breakfast_included,special_amenities) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
          values,
        );
    const room = result.rows[0];
    await c.query('DELETE FROM room_images WHERE room_id=$1', [room.id]);
    for (const [index, url] of data.images.entries())
      await c.query(
        'INSERT INTO room_images(room_id,image_url,is_primary,display_order) VALUES($1,$2,$3,$4)',
        [room.id, url, index === 0, index],
      );
    await audit(c, actor, id ? 'update' : 'create', 'room', room.id, `Room ${room.room_number}`);
    return room;
  });
}
hotelRouter.post(
  '/rooms',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    res.status(201).json({ room: await saveRoom(null, roomSchema.parse(req.body), req.user!.id) });
  }),
);
hotelRouter.patch(
  '/rooms/:id',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    res.json({ room: await saveRoom(uuid.parse(req.params.id), roomSchema.parse(req.body), req.user!.id) });
  }),
);
hotelRouter.delete(
  '/rooms/:id',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(async (c) => {
      const room = (await c.query('SELECT room_number FROM rooms WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!room) throw new HttpError(404, 'Room not found.');
      const hasHistory = await c.query('SELECT 1 FROM hotel_reservations WHERE room_id=$1 LIMIT 1', [id]);
      if (hasHistory.rowCount)
        throw new HttpError(409, 'This room has reservation history. Mark it inactive to archive it.');
      await c.query('DELETE FROM rooms WHERE id=$1', [id]);
      await audit(c, req.user!.id, 'delete', 'room', id, `Deleted unused room ${room.room_number}.`);
    });
    res.json({ ok: true });
  }),
);
hotelRouter.patch(
  '/rooms/:id/ready',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const room = await transaction(async (c) => {
      const current = (await c.query('SELECT * FROM rooms WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!current) throw new HttpError(404, 'Room not found.');
      if (current.status !== 'needs_preparation')
        throw new HttpError(409, 'This room does not need preparation.');
      const occupied = await c.query(
        `SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
         WHERE h.room_id=$1 AND r.status='checked_in' LIMIT 1`,
        [id],
      );
      if (occupied.rowCount) throw new HttpError(409, 'Check out the current guest before marking this room ready.');
      const updated = (await c.query("UPDATE rooms SET status='available' WHERE id=$1 RETURNING *", [id])).rows[0];
      await audit(c, req.user!.id, 'room_ready', 'room', id, `Room ${current.room_number} marked ready for guests.`);
      return updated;
    });
    res.json({ room });
  }),
);
export const contactSchema = hotelReservationInput.omit({ room_id: true, check_in: true, check_out: true, guest_count: true });
hotelRouter.post(
  '/reservations',
  requireUser,
  route(async (req, res) => {
    const data = hotelReservationInput
      .extend({
        walk_in: z.boolean().default(false),
        payment_method: z.enum(['property', 'online']).default('property'),
      })
      .parse(req.body);
    const staffWalkIn = data.walk_in && isHotelDesk(req.user!.role);
    if (data.walk_in && !staffWalkIn) throw new HttpError(403, 'Hotel desk access required for walk-in bookings.');
    const onlinePayment = data.payment_method === 'online' && !staffWalkIn;
    if (onlinePayment && !xenditConfigured())
      throw new HttpError(503, 'Online payment is not configured yet. Add XENDIT_SECRET_KEY to backend/.env.');

    const created = await transaction(async (c) => {
      const reservation = await createHotelReservation(c, data, req.user!, {
        walkIn: staffWalkIn,
        onlinePayment,
      });
      if (staffWalkIn)
        await audit(
          c,
          req.user!.id,
          'create_walk_in',
          'reservation',
          reservation.id,
          `${reservation.reservation_reference}: hotel reservation for ${data.contact_name}.`,
        );
      return reservation;
    });

    if (!onlinePayment) {
      res.status(201).json({ reservation: created });
      return;
    }

    // Network call outside the booking transaction; releases the hold if the provider fails.
    const payment = await createOnlineCheckout(created, {
      name: data.contact_name,
      email: data.contact_email,
      phone: data.contact_phone,
    });
    res.status(201).json({ reservation: created, payment });
  }),
);
