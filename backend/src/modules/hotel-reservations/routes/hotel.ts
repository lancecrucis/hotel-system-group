import { stayQuote } from '../services/billing.js';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireVerifiedCustomer, requireHotelStaff, isHotelDesk } from '../../../middleware/auth.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { route, uuid, text, date, time, money, HttpError } from '../../../shared/utils/http.js';
import { nightlyRates, roomAvailable, roomTypeAvailable, stayCapacity, validateStay } from '../repositories/rooms.js';
import {
  cancelScheduledChange, listScheduledChanges, scheduleRoomChange, scheduledChangeInput, updateScheduledChange, upcomingCategoryChanges,
} from '../services/room-schedule.js';
import { audit, expireHolds, reservationSelect } from '../../reservation-tracking/repositories/reservations.js';
import { createHotelReservation, hotelReservationInput } from '../services/reservations.js';
import { xenditConfigured } from '../../payments/services/xendit.js';
import { createOnlineCheckout } from '../../payments/services/checkout.js';
import { xenditGateway } from '../../payments/services/xendit-gateway.js';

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
  late_checkout_hourly_rate: z.number().min(0).max(100000),
  max_late_checkout_hours: z.number().int().min(0).max(24),
  arrival_reminder_hours: z.number().int().min(1).max(168),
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
        'UPDATE hotel_settings SET check_in_time=$1,check_out_time=$2,cancellation_notice_hours=$3,no_show_grace_minutes=$4,tax_rate=$5,service_fee_rate=$6,late_checkout_hourly_rate=$7,max_late_checkout_hours=$8,arrival_reminder_hours=$9,updated_at=now() WHERE id=1',
        [data.check_in_time, data.check_out_time, data.cancellation_notice_hours, data.no_show_grace_minutes, data.tax_rate, data.service_fee_rate, data.late_checkout_hourly_rate, data.max_late_checkout_hours,data.arrival_reminder_hours],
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
    const [arrivals, occupied, departures, needsCleaning, roomCounts, assignmentQueue, openMaintenance, holds] = await Promise.all([
      // Paid, confirmed stays only. Missed arrivals (up to 14 days back) and the next 7 days
      // feed the Today / Upcoming / Overdue filters. Unpaid holds are listed separately.
      pool.query(
        `${reservationSelect}
         JOIN hotel_reservations h ON h.reservation_id=r.id
         WHERE r.reservation_type='hotel' AND r.status='confirmed'
           AND h.check_in BETWEEN CURRENT_DATE-14 AND CURRENT_DATE+7
         ORDER BY h.check_in,CASE WHEN h.room_id IS NULL THEN 0 ELSE 1 END,r.created_at`,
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
        `SELECT rm.id,rm.room_number,rm.room_type,rm.housekeeping_status,
                recent.reservation_id,recent.contact_name,recent.reservation_reference,recent.checked_out_at
         FROM rooms rm
         LEFT JOIN LATERAL (
           SELECT r.id AS reservation_id,r.contact_name,r.reservation_reference,h.checked_out_at
           FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
           WHERE h.room_id=rm.id AND r.status='checked_out'
           ORDER BY h.checked_out_at DESC NULLS LAST,r.updated_at DESC LIMIT 1
         ) recent ON true
         WHERE (rm.status='needs_preparation' AND rm.housekeeping_status IN ('dirty','cleaning','clean'))
            OR (rm.status='available' AND rm.housekeeping_status='clean' AND recent.checked_out_at > now()-interval '1 day')
         ORDER BY CASE rm.housekeeping_status WHEN 'dirty' THEN 0 WHEN 'cleaning' THEN 1 ELSE 2 END,rm.room_number`,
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
      pool.query(
        `${reservationSelect} JOIN hotel_reservations h ON h.reservation_id=r.id
         WHERE r.reservation_type='hotel' AND r.status='confirmed' AND h.room_id IS NULL
           AND h.check_in BETWEEN CURRENT_DATE AND CURRENT_DATE+7
           -- Only stays whose held room cannot take them need a desk decision; a ready held
           -- room is confirmed automatically at check-in.
           AND (h.inventory_room_id IS NULL
             OR NOT EXISTS (SELECT 1 FROM rooms rm WHERE rm.id=h.inventory_room_id
               AND rm.status='available' AND rm.housekeeping_status IN ('clean','inspected')))
         ORDER BY h.check_in,r.created_at`,
      ),
      pool.query(`SELECT m.id,m.issue,m.status,m.opened_at,rm.id AS room_id,rm.room_number,rm.room_type
        FROM room_maintenance m JOIN rooms rm ON rm.id=m.room_id WHERE m.status<>'resolved'
        ORDER BY CASE m.status WHEN 'open' THEN 0 ELSE 1 END,m.opened_at`),
      pool.query(
        `${reservationSelect}
         JOIN hotel_reservations h ON h.reservation_id=r.id
         WHERE r.reservation_type='hotel' AND r.status='pending' AND r.hold_expires_at>now()
         ORDER BY r.hold_expires_at`,
      ),
    ]);
    // Expected times: the guest's quoted check-in time, else the property's; checkout uses an
    // approved late checkout when there is one, else the property's checkout time. Local (Asia/Manila).
    const stayIds = [...new Set([...arrivals.rows, ...occupied.rows, ...departures.rows, ...assignmentQueue.rows, ...holds.rows].map((row) => row.id))];
    const times = stayIds.length ? (await pool.query(
      `SELECT h.reservation_id,
         to_char(h.check_in+coalesce(h.quoted_check_in_time,s.check_in_time),'YYYY-MM-DD"T"HH24:MI') AS expected_check_in,
         to_char(greatest(h.check_out+s.check_out_time,coalesce((SELECT timezone('Asia/Manila',max(l.approved_until)) FROM late_checkout_requests l
           WHERE l.reservation_id=h.reservation_id AND l.status='approved'),h.check_out+s.check_out_time)),'YYYY-MM-DD"T"HH24:MI') AS expected_check_out
       FROM hotel_reservations h CROSS JOIN hotel_settings s WHERE h.reservation_id=ANY($1::uuid[])`,
      [stayIds],
    )).rows : [];
    const schedule = new Map<string, { expected_check_in: string; expected_check_out: string }>(
      times.map((row) => [row.reservation_id, { expected_check_in: row.expected_check_in, expected_check_out: row.expected_check_out }] as const),
    );
    const withSchedule = (rows: { id: string }[]) => rows.map((row) => ({ ...row, schedule: schedule.get(row.id) ?? null }));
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
      arrivals: withSchedule(arrivals.rows),
      occupied: withSchedule(occupied.rows),
      departures: withSchedule(departures.rows),
      assignment_queue: withSchedule(assignmentQueue.rows),
      holds: withSchedule(holds.rows),
      maintenance:openMaintenance.rows,
      needs_cleaning: needsCleaning.rows,
      room_counts: rooms,
    });
  }),
);
hotelRouter.get('/maintenance',requireUser,requireHotelStaff,route(async(_req,res)=>{
  const incidents=await pool.query(`SELECT m.*,rm.room_number,rm.room_type,u.first_name||' '||u.last_name AS assignee
    FROM room_maintenance m JOIN rooms rm ON rm.id=m.room_id LEFT JOIN users u ON u.id=m.assigned_to
    WHERE m.status<>'resolved' ORDER BY CASE m.status WHEN 'open' THEN 0 ELSE 1 END,m.opened_at`);
  res.json({incidents:incidents.rows});
}));
hotelRouter.post('/rooms/:id/maintenance',requireUser,requireHotelStaff,route(async(req,res)=>{
  const roomId=uuid.parse(req.params.id);
  const data=z.object({issue:text(1000).min(3),assigned_to:uuid.optional(),notes:text(2000).default(''),starts_on:date.optional(),ends_on:date.optional()}).parse(req.body);
  const incident=await transaction(async(c)=>{
    if(data.assigned_to){const assignee=await c.query("SELECT 1 FROM users WHERE id=$1 AND role IN ('hotel_staff','admin') AND is_active=true",[data.assigned_to]);if(!assignee.rowCount)throw new HttpError(400,'Choose an active hotel staff member.');}
    const roomType=(await c.query('SELECT room_type_id FROM rooms WHERE id=$1',[roomId])).rows[0];
    if(!roomType) throw new HttpError(404,'Room not found.');
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[roomType.room_type_id]);
    const room=(await c.query('SELECT * FROM rooms WHERE id=$1 FOR UPDATE',[roomId])).rows[0];
    if(!room || room.room_type_id!==roomType.room_type_id) throw new HttpError(409,'The room category changed. Try again.');
    const startsOn=data.starts_on??(await c.query('SELECT CURRENT_DATE::text AS today')).rows[0].today;
    if(data.ends_on && data.ends_on<=startsOn) throw new HttpError(400,'The maintenance end date must follow its start date.');
    const conflicts=await c.query(`SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
      WHERE coalesce(h.room_id,h.inventory_room_id)=$1 AND h.check_in<coalesce($3::date,'infinity'::date)
        AND (h.check_out>$2::date OR (r.status='checked_in' AND $2::date<=CURRENT_DATE))
        AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now())) LIMIT 1`,[roomId,startsOn,data.ends_on??null]);
    if(conflicts.rowCount) throw new HttpError(409,'This room has a stay during that maintenance period. Reassign it before scheduling work.');
    const created=(await c.query('INSERT INTO room_maintenance(room_id,issue,assigned_to,notes,opened_by,starts_on,ends_on) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[roomId,data.issue,data.assigned_to??null,data.notes,req.user!.id,startsOn,data.ends_on??null])).rows[0];
    if(startsOn<=(await c.query('SELECT CURRENT_DATE::text AS today')).rows[0].today && !data.ends_on)
      await c.query("UPDATE rooms SET status='maintenance',housekeeping_status='out_of_order',housekeeping_notes=$1,housekeeping_updated_at=now() WHERE id=$2",[data.issue,roomId]);
    await audit(c,req.user!.id,'maintenance_open','room',roomId,`Room ${room.room_number}: ${data.issue}`);
    return created;
  });
  res.status(201).json({incident});
}));
hotelRouter.patch('/maintenance/:id',requireUser,requireHotelStaff,route(async(req,res)=>{
  const id=uuid.parse(req.params.id);
  const data=z.object({status:z.enum(['open','in_progress','resolved']),assigned_to:uuid.nullable().optional(),notes:text(2000).optional()}).parse(req.body);
  const incident=await transaction(async(c)=>{
    if(data.assigned_to){const assignee=await c.query("SELECT 1 FROM users WHERE id=$1 AND role IN ('hotel_staff','admin') AND is_active=true",[data.assigned_to]);if(!assignee.rowCount)throw new HttpError(400,'Choose an active hotel staff member.');}
    const current=(await c.query('SELECT * FROM room_maintenance WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!current) throw new HttpError(404,'Maintenance record not found.');
    if(current.status==='resolved'&&data.status!=='resolved') throw new HttpError(409,'Resolved maintenance records cannot be reopened; create a new incident.');
    const result=(await c.query("UPDATE room_maintenance SET status=$1,assigned_to=coalesce($2,assigned_to),notes=coalesce($3,notes),resolved_by=CASE WHEN $1='resolved' THEN $4 ELSE resolved_by END,resolved_at=CASE WHEN $1='resolved' THEN now() ELSE resolved_at END WHERE id=$5 RETURNING *",[data.status,data.assigned_to??null,data.notes??null,req.user!.id,id])).rows[0];
    if(data.status==='resolved' && !current.ends_on) await c.query(`UPDATE rooms SET status='needs_preparation',housekeeping_status='dirty',housekeeping_updated_at=now()
      WHERE id=$1 AND status='maintenance' AND NOT EXISTS
      (SELECT 1 FROM room_maintenance WHERE room_id=$1 AND status<>'resolved' AND ends_on IS NULL)`,[current.room_id]);
    await audit(c,req.user!.id,`maintenance_${data.status}`,'room',current.room_id,`Maintenance ${id}: ${data.status}.`);
    return result;
  });
  res.json({incident});
}));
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
        // Lets a stay's own hold drop out of the availability answer, so the desk can tell a
        // free room from one another guest already occupies.
        reservation_id: uuid.optional(),
        benefit_kind: z.enum(['senior']).optional(),
      })
      .parse(req.query);
    if (!!filter.check_in !== !!filter.check_out)
      throw new HttpError(400, 'Choose both check-in and check-out dates.');
    if (filter.check_in && !(await validateStay(pool, filter.check_in, filter.check_out!)))
      throw new HttpError(400, 'Choose a future stay between 1 and 30 nights.');
    if (!isHotelDesk(req.user?.role)) {
      const catalog = await pool.query(
        `SELECT rt.*,rt.id AS room_type_id,
          (SELECT count(*)::int FROM rooms rm WHERE rm.room_type_id=rt.id AND rm.room_number<>'E54' AND rm.room_type NOT ILIKE 'Assistant Suite%' AND rm.status='available' AND rm.housekeeping_status IN ('clean','inspected')) AS inventory_count,
          COALESCE((SELECT json_agg(i ORDER BY i.display_order) FROM room_images i JOIN rooms rm ON rm.id=i.room_id WHERE rm.room_type_id=rt.id),'[]') AS images,
          0::float AS rating,0::int AS rating_count
         FROM room_types rt
         WHERE rt.is_active AND rt.name NOT ILIKE 'Assistant Suite%' AND ($2::text='' OR rt.name=$2)
           AND ($3::boolean OR rt.capacity >= $1 OR EXISTS (SELECT 1 FROM room_scheduled_changes s WHERE s.room_type_id=rt.id
             AND s.status='pending' AND (s.changes->>'capacity')::int >= $1))
           AND ($3::boolean OR NOT rt.rate_review_required)
         ORDER BY rt.public_rate,rt.name`,
        [filter.guests, filter.room_type, filter.include_unavailable],
      );
      const settings = (await pool.query("SELECT * FROM hotel_settings WHERE id=1")).rows[0];
      const rooms = [];
      const upcoming = await upcomingCategoryChanges();
      for (const type of catalog.rows) {
        // With dates, rate and capacity follow any scheduled room update night by night.
        const capacity = filter.check_in ? await stayCapacity(pool, type.id, filter.check_in, filter.check_out!) : Number(type.capacity);
        const fits = capacity >= filter.guests;
        const available = !type.rate_review_required && fits &&
          (filter.check_in
            ? await roomTypeAvailable(pool, type.id, filter.check_in, filter.check_out!, filter.guests)
            : Number(type.inventory_count)>0);
        if (!filter.include_unavailable && !available) continue;
        const rates = filter.check_in ? await nightlyRates(pool, type.id, filter.check_in, filter.check_out!) : null;
        rooms.push({
          ...type,quote:rates ? stayQuote(rates, rates.length, settings, filter.check_in!, filter.benefit_kind==='senior'?1:0, filter.guests) : undefined,id:type.id,room_number:'',room_type:type.name,price_per_night:type.public_rate,
          capacity,upcoming_changes:upcoming.get(type.id) ?? [],
          available,availability_reason:available?null:(type.rate_review_required?'rate_review':!fits?'capacity':'fully_booked'),
        });
      }
      res.json({rooms,room_types:catalog.rows.map((row)=>row.name)});
      return;
    }
    const result = await pool.query(
      `SELECT rm.*,rt.public_rate,
         CASE WHEN rm.status <> 'available' THEN rm.status
              WHEN EXISTS (SELECT 1 FROM room_maintenance m WHERE m.room_id=rm.id AND m.status<>'resolved'
                AND m.starts_on<=CURRENT_DATE AND (m.ends_on IS NULL OR m.ends_on>CURRENT_DATE)) THEN 'maintenance'
              WHEN rm.housekeeping_status NOT IN ('clean','inspected') THEN 'needs_preparation'
             WHEN EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=rm.id AND r.status='checked_in' AND ($5::uuid IS NULL OR r.id<>$5)) THEN 'occupied'
             WHEN EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE coalesce(h.room_id,h.inventory_room_id)=rm.id AND h.check_in<=CURRENT_DATE AND h.check_out>CURRENT_DATE AND (r.status='confirmed' OR (r.status='pending' AND r.hold_expires_at>now())) AND ($5::uuid IS NULL OR r.id<>$5)) THEN 'reserved'
             ELSE 'available' END AS front_desk_status,
        COALESCE((SELECT json_agg(i ORDER BY i.display_order) FROM room_images i WHERE i.room_id=rm.id),'[]') AS images,
        COALESCE((SELECT round(avg(rr.rating)::numeric,1) FROM room_ratings rr WHERE rr.room_id=rm.id),0)::float AS rating,
        (SELECT count(*)::int FROM room_ratings rr WHERE rr.room_id=rm.id) AS rating_count
    FROM rooms rm JOIN room_types rt ON rt.id=rm.room_type_id WHERE ($1::boolean OR $2::boolean OR rm.status='available') AND rm.capacity>=$3
    AND ($4::text='' OR room_type=$4) ORDER BY price_per_night,room_number`,
      [isHotelDesk(req.user?.role), filter.include_unavailable, filter.guests, filter.room_type, filter.reservation_id ?? null],
    );
    const settings = filter.check_in ? (await pool.query('SELECT * FROM hotel_settings WHERE id=1')).rows[0] : null;
    const rooms = [];
    for (const room of result.rows) {
      const available =
        room.status === 'available' && ['clean', 'inspected'].includes(room.housekeeping_status) &&
        (!filter.check_in
          ? room.front_desk_status === 'available'
          : await roomAvailable(pool, room.id, filter.check_in, filter.check_out!, filter.reservation_id));
      if (available || filter.include_unavailable) {
        rooms.push({
          ...room,
          quote: filter.check_in ? stayQuote(await nightlyRates(pool, room.room_type_id, filter.check_in, filter.check_out!), (Date.parse(filter.check_out!)-Date.parse(filter.check_in))/86400000, settings, filter.check_in, 0, filter.guests) : undefined,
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
/**
 * Night-by-night availability for one room category, for the customer calendar.
 * A date's status describes the night that starts on it. Uses the same rules as
 * findInventoryRoom (holds, check-in overstays, maintenance, capacity); booking
 * still re-checks the whole stay under a lock, so this is display only.
 * Check-out is exclusive (h.check_out > day), so a departure day stays open for a new arrival.
 */
hotelRouter.get(
  '/room-types/:id/availability',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const q = z
      .object({ from: date, to: date, guests: z.coerce.number().int().min(1).max(6).default(1) })
      .parse(req.query);
    const span = (Date.parse(q.to) - Date.parse(q.from)) / 86400000;
    if (span < 1 || span > 100) throw new HttpError(400, 'Choose a date range of up to 100 days.');
    const type = (await pool.query(
      "SELECT id,rate_review_required FROM room_types WHERE id=$1 AND is_active AND name NOT ILIKE 'Assistant Suite%'",
      [id],
    )).rows[0];
    if (!type) throw new HttpError(404, 'Room not found.');
    const result = await pool.query(
      `WITH days AS (SELECT d::date AS day FROM generate_series($2::date,$3::date-1,interval '1 day') d),
       usable AS (
         SELECT d.day,rm.id FROM days d JOIN rooms rm ON rm.room_type_id=$1 AND room_capacity_on(rm.id,d.day)>=$4
           AND (room_status_on(rm.id,d.day)='available' OR (room_status_on(rm.id,d.day)='needs_preparation' AND d.day>CURRENT_DATE))
           AND NOT EXISTS (SELECT 1 FROM room_maintenance m WHERE m.room_id=rm.id AND m.status<>'resolved'
             AND m.starts_on<=d.day AND (m.ends_on IS NULL OR m.ends_on>d.day))
       ),
       free AS (
         SELECT u.day,count(*) AS rooms FROM usable u WHERE NOT EXISTS (
           SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
           WHERE coalesce(h.room_id,h.inventory_room_id)=u.id AND h.check_in<=u.day
             AND (h.check_out>u.day OR (r.status='checked_in' AND u.day<=CURRENT_DATE))
             AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now())))
         GROUP BY u.day
       ),
       legacy AS (
         SELECT d.day,count(*) AS reserved FROM days d JOIN hotel_reservations h ON h.check_in<=d.day AND h.check_out>d.day
           JOIN reservations r ON r.id=h.reservation_id
         WHERE h.room_type_id=$1 AND h.room_id IS NULL AND h.inventory_room_id IS NULL
           AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now()))
         GROUP BY d.day
       )
       SELECT d.day::text AS date,
         CASE WHEN d.day<CURRENT_DATE OR NOT EXISTS (SELECT 1 FROM usable u WHERE u.day=d.day) THEN 'unavailable'
              WHEN coalesce(f.rooms,0)-coalesce(l.reserved,0)>0 THEN 'available'
              ELSE 'booked' END AS status
       FROM days d LEFT JOIN free f ON f.day=d.day LEFT JOIN legacy l ON l.day=d.day
       ORDER BY d.day`,
      [id, q.from, q.to, q.guests],
    );
    // Nights the signed-in guest already has a stay on (any category) cannot be booked again by them.
    const ownNights = new Set<string>();
    if (req.user) {
      const own = await pool.query(
        `SELECT DISTINCT d::date::text AS date
         FROM reservations r JOIN hotel_reservations h ON h.reservation_id=r.id,
           generate_series(greatest(h.check_in,$2::date),least(h.check_out,$3::date)-1,interval '1 day') d
         WHERE r.user_id=$1 AND r.reservation_type='hotel' AND h.check_in<$3::date AND h.check_out>$2::date
           AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now()))`,
        [req.user.id, q.from, q.to],
      );
      for (const row of own.rows) ownNights.add(row.date);
    }
    res.json({
      days: result.rows.map((row: { date: string; status: string }) => ({
        date: row.date,
        status: type.rate_review_required ? 'unavailable' : ownNights.has(row.date) && row.status !== 'unavailable' ? 'booked' : row.status,
        ...(ownNights.has(row.date) ? { own: true } : {}),
      })),
    });
  }),
);
async function saveRoom(id: string | null, data: z.infer<typeof roomSchema>, actor: string) {
  return transaction(async (c) => {
    const existingType=(await c.query('SELECT id FROM room_types WHERE name=$1',[data.room_type])).rows[0];
    if(existingType){
      const invalidated=await c.query("SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_type_id=$1 AND h.guest_count>$2 AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now())) LIMIT 1",[existingType.id,data.capacity]);
      if(invalidated.rowCount) throw new HttpError(409,'Active reservations exceed the proposed room-category capacity.');
    }
    const roomType = (await c.query(
      `INSERT INTO room_types(name,description,public_rate,capacity,bed_type,bed_count,image_url,has_wifi,breakfast_included,special_amenities,rate_review_required)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false)
       ON CONFLICT(name) DO UPDATE SET description=excluded.description,public_rate=excluded.public_rate,
         capacity=excluded.capacity,bed_type=excluded.bed_type,bed_count=excluded.bed_count,image_url=excluded.image_url,
         has_wifi=excluded.has_wifi,breakfast_included=excluded.breakfast_included,
         special_amenities=excluded.special_amenities,rate_review_required=false,updated_at=now()
       RETURNING id`,
      [data.room_type,data.description,data.price_per_night,data.capacity,data.bed_type,data.bed_count,data.image_url,data.has_wifi,data.breakfast_included,data.special_amenities],
    )).rows[0];
    if (id) {
       const old = await c.query('SELECT id,room_type_id,housekeeping_status FROM rooms WHERE id=$1 FOR UPDATE', [id]);
      if (!old.rowCount) throw new HttpError(404, 'Room not found.');
       if (data.status === 'available' && !['clean', 'inspected'].includes(old.rows[0].housekeeping_status))
         throw new HttpError(409, 'A room must be clean or inspected before it can be made available.');
      const conflict = await c.query(
        `SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=$1
        AND r.status IN ('pending','confirmed','checked_in') AND (r.status<>'pending' OR r.hold_expires_at>now())
        AND (h.guest_count>$2 OR $3<>'available' OR $4<>$5) LIMIT 1`,
        [id, data.capacity, data.status, roomType.id, old.rows[0].room_type_id],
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
          `UPDATE rooms SET room_number=$1,room_type=$2,description=$3,price_per_night=$4,capacity=$5,bed_type=$6,bed_count=$7,status=$8,image_url=$9,has_wifi=$10,breakfast_included=$11,special_amenities=$12,room_type_id=$13 WHERE id=$14 RETURNING *`,
          [...values, roomType.id, id],
        )
      : await c.query(
          `INSERT INTO rooms(room_number,room_type,description,price_per_night,capacity,bed_type,bed_count,status,image_url,has_wifi,breakfast_included,special_amenities,room_type_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
          [...values, roomType.id],
        );
    const room = result.rows[0];
    await c.query(
      `UPDATE rooms SET description=$1,price_per_night=$2,capacity=$3,bed_type=$4,bed_count=$5,image_url=$6,has_wifi=$7,breakfast_included=$8,special_amenities=$9
       WHERE room_type_id=$10 AND id<>$11`,
      [data.description,data.price_per_night,data.capacity,data.bed_type,data.bed_count,data.image_url,data.has_wifi,data.breakfast_included,data.special_amenities,roomType.id,room.id],
    );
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
// Scheduled room updates: rate, capacity, amenities (whole category) and status (this room).
hotelRouter.get(
  '/scheduled-changes',
  requireUser,
  requireHotelStaff,
  route(async (_req, res) => {
    res.json({ changes: await listScheduledChanges() });
  }),
);
hotelRouter.post(
  '/rooms/:id/scheduled-changes',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    const change = await scheduleRoomChange(uuid.parse(req.params.id), scheduledChangeInput.parse(req.body), req.user!.id);
    res.status(201).json({ change });
  }),
);
hotelRouter.patch(
  '/scheduled-changes/:id',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    res.json({ change: await updateScheduledChange(uuid.parse(req.params.id), scheduledChangeInput.parse(req.body), req.user!.id) });
  }),
);
hotelRouter.delete(
  '/scheduled-changes/:id',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    res.json(await cancelScheduledChange(uuid.parse(req.params.id), req.user!.id));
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
  '/rooms/:id/housekeeping',
  requireUser,
  requireHotelStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z.object({
      housekeeping_status: z.enum(['dirty', 'cleaning', 'clean', 'inspected', 'out_of_order']),
      housekeeping_notes: text(1000).optional(),
    }).parse(req.body);
    const room = await transaction(async (c) => {
      const current = (await c.query('SELECT * FROM rooms WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!current) throw new HttpError(404, 'Room not found.');
      const inHouse = await c.query("SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=$1 AND r.status='checked_in' LIMIT 1", [id]);
      if (inHouse.rowCount) throw new HttpError(409, 'This room is occupied. Record housekeeping after checkout or move the guest first.');
      const transitions: Record<string, string[]> = {
        dirty: ['cleaning', 'out_of_order'],
        cleaning: ['clean', 'out_of_order'],
        clean: ['inspected', 'dirty', 'out_of_order'],
        inspected: ['dirty', 'out_of_order'],
        out_of_order: ['dirty', 'cleaning'],
      };
      if (current.housekeeping_status !== data.housekeeping_status &&
          !transitions[current.housekeeping_status]?.includes(data.housekeeping_status))
        throw new HttpError(409, `Cannot move a room from ${current.housekeeping_status} to ${data.housekeeping_status}.`);
      if (data.housekeeping_status === 'dirty' || data.housekeeping_status === 'cleaning' || data.housekeeping_status === 'out_of_order') {
        if (current.status === 'available') {
          await c.query("UPDATE rooms SET status=$1 WHERE id=$2", [data.housekeeping_status === 'out_of_order' ? 'maintenance' : 'needs_preparation', id]);
        }
      }
      if (data.housekeeping_status === 'inspected' && current.status === 'needs_preparation') {
        const occupied = await c.query(
          "SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=$1 AND r.status='checked_in' LIMIT 1",
          [id],
        );
        if (occupied.rowCount) throw new HttpError(409, 'Check out the current guest before inspecting this room.');
        await c.query("UPDATE rooms SET status='available' WHERE id=$1", [id]);
      }
      if (data.housekeeping_status === 'out_of_order')
        await c.query("UPDATE rooms SET status='maintenance' WHERE id=$1", [id]);
      if (data.housekeeping_status !== 'out_of_order' && current.status === 'maintenance' && current.housekeeping_status === 'out_of_order')
        await c.query("UPDATE rooms SET status='needs_preparation' WHERE id=$1", [id]);
      let updated = (await c.query(
        `UPDATE rooms SET housekeeping_status=$1,housekeeping_notes=coalesce($2,housekeeping_notes),housekeeping_updated_at=now() WHERE id=$3 RETURNING *`,
        [data.housekeeping_status, data.housekeeping_notes, id],
      )).rows[0];
      // Marking a room clean releases it for guests (inspection is an optional follow-up).
      // Runs after the housekeeping update: an available room must be clean or inspected.
      if (data.housekeeping_status === 'clean' && current.status === 'needs_preparation')
        updated = (await c.query("UPDATE rooms SET status='available' WHERE id=$1 RETURNING *", [id])).rows[0];
      await audit(c, req.user!.id, 'housekeeping_status', 'room', id,
        `Room ${current.room_number}: ${current.housekeeping_status} → ${data.housekeeping_status}.`);
      return updated;
    });
    res.json({ room });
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
      if (!['clean', 'inspected'].includes(current.housekeeping_status))
        throw new HttpError(409, 'Complete housekeeping and inspection before marking this room ready.');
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
export const contactSchema = z.object({
  contact_name: text(160).min(2),
  contact_email: z.email().max(254),
  contact_phone: text(20).transform((v) => v.replace(/\s/g, '')).pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, 'Include a valid country calling code')),
  special_requests: text(2000).default(''),
});
hotelRouter.post(
  '/reservations',
  requireUser,
  requireVerifiedCustomer,
  route(async (req, res) => {
    const data = hotelReservationInput
      .extend({
        walk_in: z.boolean().default(false),
        payment_method: z.enum(['property', 'online']).optional(),
        walk_in_payment: z.object({
          kind: z.enum(['deposit', 'full']),
          method: z.enum(['cash', 'bank_transfer', 'external_card']),
          reference: text(100).optional(),
        }).optional(),
      })
      .parse(req.body);
    const staffWalkIn = data.walk_in && isHotelDesk(req.user!.role);
    if (data.walk_in && !staffWalkIn) throw new HttpError(403, 'Hotel desk access required for walk-in bookings.');
    if (!staffWalkIn && data.payment_method === 'property') throw new HttpError(400,'Public room bookings require a deposit.');
    if (staffWalkIn && !data.walk_in_payment) throw new HttpError(400,'Record a deposit or full payment before confirming a walk-in room.');
    if (data.benefit && !staffWalkIn) throw new HttpError(403,'Contact the front desk for a verified benefit quote before paying.');
    const onlinePayment = !staffWalkIn;
    if (onlinePayment && !xenditConfigured())
      throw new HttpError(503, 'Online deposits are temporarily unavailable. Please contact reception.');

    const created = await transaction(async (c) => {
      const reservation = await createHotelReservation(c, data, req.user!, {
        walkIn: staffWalkIn,
        onlinePayment,
        walkInPayment: data.walk_in_payment ? { kind: data.walk_in_payment.kind, method: data.walk_in_payment.method, reference: data.walk_in_payment.reference } : undefined,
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
    }, xenditGateway);
    res.status(201).json({ reservation: created, payment });
  }),
);

hotelRouter.get('/reservations/:id/benefit-card', requireUser, route(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const result = await pool.query(
    `SELECT c.image_data FROM hotel_benefit_cards c JOIN reservations r ON r.id=c.reservation_id
     WHERE c.reservation_id=$1 AND (r.user_id=$2 OR $3::boolean)`,
    [id, req.user!.id, isHotelDesk(req.user!.role)],
  );
  if (!result.rowCount) throw new HttpError(404, 'Card image not found.');
  res.set('Cache-Control', 'no-store');
  res.json({ image_data: result.rows[0].image_data });
}));

hotelRouter.patch('/reservations/:id/benefit-card', requireUser, requireHotelStaff, route(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const result = await pool.query(
    `UPDATE hotel_benefit_cards SET status='reviewed',reviewed_by=$2,reviewed_at=now()
     WHERE reservation_id=$1 AND status='pending' RETURNING reservation_id`,
    [id, req.user!.id],
  );
  if (!result.rowCount) throw new HttpError(404, 'Pending card upload not found.');
  res.json({ status: 'reviewed' });
}));
