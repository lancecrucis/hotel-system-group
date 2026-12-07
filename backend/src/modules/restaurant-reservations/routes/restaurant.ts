import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireVerifiedCustomer, requireStaff, requireRestaurantStaff, isRestaurantDesk } from '../../../middleware/auth.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { route, uuid, text, date, time, HttpError } from '../../../shared/utils/http.js';
import { contactSchema } from '../../hotel-reservations/routes/hotel.js';
import { expireHolds, recordStatus, audit, notifyGuest } from '../../reservation-tracking/repositories/reservations.js';
import { peakOccupancy, minutes, clock, tableFree, type DiningTable, type TableBooking } from '../repositories/capacity.js';
import {
  LOCATION_CATEGORIES,
  fitsOperatingHours,
  locationLabel,
  openStartTimes,
  tableDisplayLabel,
  type OperatingHours,
} from '../repositories/dining.js';

export const restaurantRouter = Router();
const search = z.object({
  date,
  guests: z.coerce.number().int().min(1).max(500),
  time: time.optional(),
});
const locationCategory = z.enum(['west_wing', 'east_wing', 'terrace', 'private']);
// shape stays in the API for existing clients; the staff UI no longer collects it.
const tableSchema = z.object({
  name: text(40).min(1),
  shape: z.enum(['round', 'square', 'rectangle']).default('square'),
  capacity: z.number().int().min(1).max(20),
  table_number: text(40).default(''),
  location_category: locationCategory.default('west_wing'),
  active: z.boolean().default(true),
});

restaurantRouter.get(
  '/tables',
  requireUser,
  requireStaff,
  route(async (_req, res) => {
    const result = await pool.query(
      `SELECT * FROM dining_tables
       ORDER BY active DESC,
         CASE location_category
           WHEN 'west_wing' THEN 1 WHEN 'east_wing' THEN 2
           WHEN 'terrace' THEN 3 ELSE 4
         END,
         table_number NULLS LAST, name`,
    );
    res.json({ tables: result.rows });
  }),
);
restaurantRouter.post(
  '/tables',
  requireUser,
  requireRestaurantStaff,
  route(async (req, res) => {
    const data = tableSchema.parse(req.body);
    const tableNumber = data.table_number || data.name;
    const table = await transaction(async (c) => {
      const duplicate = await c.query(
        `SELECT 1 FROM dining_tables
         WHERE active AND (
           lower(name)=lower($1)
           OR (table_number<>'' AND lower(table_number)=lower($2) AND location_category=$3)
         ) LIMIT 1`,
        [data.name, tableNumber, data.location_category],
      );
      if (duplicate.rowCount) throw new HttpError(409, 'That table number already exists in this location.');
      const result = await c.query(
        `INSERT INTO dining_tables(name,shape,capacity,table_number,location_category,active)
         VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
        [data.name, data.shape, data.capacity, tableNumber, data.location_category, data.active],
      );
      await audit(c, req.user!.id, 'create', 'dining_table', result.rows[0].id, `Table ${tableDisplayLabel(result.rows[0])}.`);
      return result.rows[0];
    });
    res.status(201).json({ table });
  }),
);
restaurantRouter.patch(
  '/reservations/:id/table-assignment',
  requireUser,
  requireRestaurantStaff,
  route(async (req,res)=>{
    const id=uuid.parse(req.params.id);
    const data=z.object({table_id:uuid,note:text(500).default('Table assigned by restaurant staff.')}).parse(req.body);
    const assignment=await transaction(async(c)=>{
      const r=(await c.query('SELECT * FROM reservations WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!r||r.reservation_type!=='restaurant') throw new HttpError(404,'Dining reservation not found.');
      if(!['confirmed','arrived','seated'].includes(r.status)) throw new HttpError(409,'Only active dining reservations can be assigned.');
      const booking=(await c.query('SELECT * FROM restaurant_reservations WHERE reservation_id=$1 FOR UPDATE',[id])).rows[0];
      const table=(await c.query('SELECT * FROM dining_tables WHERE id=$1 AND active=true FOR UPDATE',[data.table_id])).rows[0];
      if(!table||table.capacity<booking.guest_count) throw new HttpError(409,'Choose an active table that can seat this party.');
      if(r.status==='seated' && (await c.query("SELECT 1 FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id WHERE d.table_id=$1 AND r.status='seated' AND r.id<>$2",[table.id,id])).rowCount)
        throw new HttpError(409,'The other party is still seated at this table.');
      const bookings=(await c.query(`SELECT d.table_id,d.start_time,d.end_time,to_char(d.completed_at,'HH24:MI') AS completed_time
        FROM restaurant_reservations d JOIN reservations x ON x.id=d.reservation_id
        WHERE d.reservation_date=$1 AND x.status IN ('confirmed','arrived','seated','completed') AND x.id<>$2`,[booking.reservation_date,id])).rows as TableBooking[];
      if(!tableFree(bookings,table.id,minutes(String(booking.start_time).slice(0,5)),minutes(String(booking.end_time).slice(0,5))))
        throw new HttpError(409,'That table is already allocated during this service.');
      await c.query("UPDATE restaurant_reservations SET table_id=$1,table_assignment_status='confirmed',table_assigned_by=$2 WHERE reservation_id=$3",[table.id,req.user!.id,id]);
      await notifyGuest(c,r,'Table assignment confirmed',`Your table is ${tableDisplayLabel(table)}.`);
      await audit(c,req.user!.id,'assign_table','reservation',id,`${r.reservation_reference}: assigned ${tableDisplayLabel(table)}. ${data.note}`);
      return {table_id:table.id,table_name:tableDisplayLabel(table)};
    });
    res.json({assignment});
  }),
);
restaurantRouter.patch(
  '/tables/:id',
  requireUser,
  requireRestaurantStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = tableSchema.parse(req.body);
    const table = await transaction(async (c) => {
      const current = (await c.query('SELECT * FROM dining_tables WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!current) throw new HttpError(404, 'Dining table not found.');
      const tableNumber = data.table_number || data.name;
      const duplicate = await c.query(
        `SELECT 1 FROM dining_tables
         WHERE id<>$1 AND active AND (
           lower(name)=lower($2)
           OR (table_number<>'' AND lower(table_number)=lower($3) AND location_category=$4)
         ) LIMIT 1`,
        [id, data.name, tableNumber, data.location_category],
      );
      if (duplicate.rowCount) throw new HttpError(409, 'That table number already exists in this location.');
      if (!data.active || data.capacity < current.capacity) {
        const conflict = await c.query(
          `SELECT 1 FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
           WHERE d.table_id=$1 AND d.reservation_date>=CURRENT_DATE
           AND r.status IN ('pending','confirmed','arrived','seated')
           AND (r.status<>'pending' OR r.hold_expires_at>now())
           AND (d.guest_count>$2 OR $3=false) LIMIT 1`,
          [id, data.capacity, data.active],
        );
        if (conflict.rowCount) throw new HttpError(409, 'Active reservations prevent reducing this table or taking it offline.');
        const remainingCapacity = (
          await c.query<{ capacity: number }>('SELECT COALESCE(max(capacity),0)::integer AS capacity FROM dining_tables WHERE active=true AND id<>$1', [id])
        ).rows[0].capacity;
        const settings = (await c.query<{ max_guest_per_booking: number }>('SELECT max_guest_per_booking FROM restaurant_settings WHERE id=1')).rows[0];
        if (remainingCapacity < settings.max_guest_per_booking)
          throw new HttpError(409, 'Keep at least one active table that can fit the restaurant party-size limit.');
      }
      const result = await c.query(
        `UPDATE dining_tables
         SET name=$1,shape=$2,capacity=$3,table_number=$4,location_category=$5,active=$6,updated_at=now()
         WHERE id=$7 RETURNING *`,
        [data.name, data.shape, data.capacity, tableNumber, data.location_category, data.active, id],
      );
      await audit(c, req.user!.id, 'update', 'dining_table', id, `Table ${tableDisplayLabel(result.rows[0])}.`);
      return result.rows[0];
    });
    res.json({ table });
  }),
);
restaurantRouter.get(
  '/settings',
  route(async (_req, res) => {
    res.json({ settings: (await pool.query('SELECT * FROM restaurant_settings WHERE id=1')).rows[0] });
  }),
);
restaurantRouter.put(
  '/settings',
  requireUser,
  requireRestaurantStaff,
  route(async (req, res) => {
    const data = z
      .object({
        max_capacity: z.number().int().min(1).max(500),
        max_guest_per_booking: z.number().int().min(1),
        opening_time: time,
        closing_time: time,
        reservation_duration_minutes: z.number().int().min(15).max(600),
        tax_rate: z.number().min(0).max(100),
        service_fee_rate: z.number().min(0).max(100),
        dining_reminder_hours: z.number().int().min(1).max(48),
      })
      .refine(
        (d) =>
          d.max_guest_per_booking <= d.max_capacity &&
          d.opening_time < d.closing_time &&
          minutes(d.closing_time) - minutes(d.opening_time) >= d.reservation_duration_minutes,
        'Check capacity, opening hours, and reservation length.',
      )
      .parse(req.body);
    await transaction(async (c) => {
      await c.query('SELECT id FROM restaurant_settings WHERE id=1 FOR UPDATE');
      const largestTable = await c.query<{ capacity: number }>(
        "SELECT COALESCE(max(capacity),0)::integer AS capacity FROM dining_tables WHERE active=true",
      );
      if (data.max_guest_per_booking > largestTable.rows[0].capacity)
        throw new HttpError(400, `Party size cannot exceed the largest table (${largestTable.rows[0].capacity}).`);
      const conflict = await c.query(
        `SELECT 1 FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
      WHERE d.reservation_date>=CURRENT_DATE AND r.status IN ('pending','confirmed','arrived','seated') AND (r.status<>'pending' OR r.hold_expires_at>now())
      AND (d.start_time<$1::time OR d.end_time>$2::time OR d.guest_count>$3) LIMIT 1`,
        [data.opening_time, data.closing_time, data.max_guest_per_booking],
      );
      if (conflict.rowCount)
        throw new HttpError(409, 'Existing reservations conflict with these hours or party-size limits.');
      const peak = await c.query(
        `WITH e AS (SELECT d.reservation_date AS day,d.start_time AS t,d.guest_count AS n FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id WHERE d.reservation_date>=CURRENT_DATE AND (r.status IN ('confirmed','arrived','seated') OR (r.status='pending' AND r.hold_expires_at>now())) UNION ALL SELECT d.reservation_date,d.end_time,-d.guest_count FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id WHERE d.reservation_date>=CURRENT_DATE AND (r.status IN ('confirmed','arrived','seated') OR (r.status='pending' AND r.hold_expires_at>now()))),g AS (SELECT day,t,sum(n) AS n FROM e GROUP BY day,t),p AS (SELECT sum(n) OVER (PARTITION BY day ORDER BY t) AS n FROM g) SELECT coalesce(max(n),0)::integer AS n FROM p`,
      );
      if (peak.rows[0].n > data.max_capacity)
        throw new HttpError(409, 'Existing reservations exceed the proposed capacity.');
      await c.query(
        'UPDATE restaurant_settings SET max_capacity=$1,max_guest_per_booking=$2,opening_time=$3,closing_time=$4,reservation_duration_minutes=$5,tax_rate=$6,service_fee_rate=$7,dining_reminder_hours=$8,updated_at=now() WHERE id=1',
        [
          data.max_capacity,
          data.max_guest_per_booking,
          data.opening_time,
          data.closing_time,
          data.reservation_duration_minutes,
          data.tax_rate,
          data.service_fee_rate,
          data.dining_reminder_hours,
        ],
      );
      await audit(
        c,
        req.user!.id,
        'update',
        'restaurant_settings',
        null,
        'Updated restaurant capacity, operating hours, and reservation length.',
      );
    });
    res.json({ ok: true });
  }),
);
restaurantRouter.get(
  '/availability',
  route(async (req, res) => {
    const data = search.parse(req.query);
    const settings = (await pool.query('SELECT * FROM restaurant_settings WHERE id=1')).rows[0];
    const hours = settings as OperatingHours;
    const duration = Number(settings.reservation_duration_minutes);
    const starts = openStartTimes(hours);
    if (data.time && !starts.includes(data.time)) {
      const lastStart = starts.length ? starts[starts.length - 1] : String(settings.opening_time).slice(0, 5);
      throw new HttpError(
        400,
        `Choose a start time from ${String(settings.opening_time).slice(0, 5)} to ${lastStart}, every 30 minutes.`,
      );
    }
    const current = (
      await pool.query("SELECT CURRENT_DATE::text AS today,to_char(LOCALTIME,'HH24:MI') AS time")
    ).rows[0];
    if (data.date < current.today) throw new HttpError(400, 'Choose today or a future date.');
    const tables = (await pool.query<DiningTable>('SELECT * FROM dining_tables WHERE active=true ORDER BY name')).rows;
    const bookings = (
      await pool.query<TableBooking>(
        `SELECT d.table_id,d.start_time,d.end_time,
                to_char(d.completed_at,'HH24:MI') AS completed_time
         FROM restaurant_reservations d
         JOIN reservations r ON r.id=d.reservation_id
         WHERE d.reservation_date=$1 AND
         (r.status IN ('confirmed','arrived','seated','completed') OR
          (r.status='pending' AND r.hold_expires_at>now()))`,
        [data.date],
      )
    ).rows;
    const slots = [];
    for (const start of starts) {
      const m = minutes(start);
      if (data.time && m !== minutes(data.time)) continue;
      const end = clock(m + duration);
      if (data.date === current.today && start <= current.time) continue;
      const availableSeats = settings.max_capacity - (await peakOccupancy(pool, data.date, start, end));
      const freeTables = tables.filter((table) => tableFree(bookings, table.id, m, m + duration));
      const largestFreeTable = freeTables.reduce((max, table) => Math.max(max, table.capacity), 0);
      const maxPartySize = Math.max(
        0,
        Math.min(Number(settings.max_guest_per_booking), largestFreeTable, Math.max(0, availableSeats)),
      );
      const slotTables = tables.map((table) => ({
        ...table,
        table_number: table.table_number || table.name,
        location_category: table.location_category || 'west_wing',
        location_label: locationLabel(table.location_category),
        display_label: tableDisplayLabel(table),
        available:
          table.capacity >= data.guests &&
          tableFree(bookings, table.id, m, m + duration) &&
          data.guests <= availableSeats &&
          data.guests <= settings.max_guest_per_booking,
      }));
      slots.push({
        start_time: start,
        end_time: end,
        available_seats: Math.max(0, availableSeats),
        max_party_size: maxPartySize,
        available: slotTables.some((table) => table.available),
        tables: isRestaurantDesk(req.user?.role) ? slotTables : [],
      });
    }
    res.json({
      slots,
      settings,
      locations: LOCATION_CATEGORIES.map((id) => ({ id, label: locationLabel(id) })),
    });
  }),
);
restaurantRouter.post(
  '/reservations',
  requireUser,
  requireVerifiedCustomer,
  route(async (req, res) => {
    const data = contactSchema
      .extend({
        reservation_date: date,
        start_time: time,
        guest_count: z.number().int().min(1).max(500),
        table_id: z.string().uuid().optional(), // legacy staff callers only; guests never choose a physical table
        walk_in: z.boolean().default(false),
      })
      .parse(req.body);
    const staffWalkIn = data.walk_in && isRestaurantDesk(req.user!.role);
    if (data.walk_in && !staffWalkIn) throw new HttpError(403, 'Restaurant desk access required for walk-in bookings.');
    const result = await transaction(async (c) => {
      const settings = (await c.query('SELECT * FROM restaurant_settings WHERE id=1 FOR UPDATE')).rows[0];
      const duration = Number(settings.reservation_duration_minutes);
      const current = (
        await c.query("SELECT CURRENT_DATE::text AS today,to_char(LOCALTIME,'HH24:MI') AS time")
      ).rows[0];
      const start = minutes(data.start_time),
        end = clock(start + duration);
      if (
        data.reservation_date < current.today ||
        (data.reservation_date === current.today && data.start_time <= current.time)
      )
        throw new HttpError(400, 'Choose a future dining time.');
      if (!fitsOperatingHours(data.start_time, settings) || data.guest_count > settings.max_guest_per_booking)
        throw new HttpError(400, 'That time or party size is outside restaurant limits.');
      await expireHolds(c);
      const tables = (
        await c.query<DiningTable>(
          'SELECT * FROM dining_tables WHERE active=true AND ($1::uuid IS NULL OR id=$1) AND capacity >= $2 ORDER BY capacity,name',
          [staffWalkIn ? (data.table_id ?? null) : null, data.guest_count],
        )
      ).rows;
      const bookings = (
        await c.query<TableBooking>(
          `SELECT d.table_id,d.start_time,d.end_time,
                  to_char(d.completed_at,'HH24:MI') AS completed_time
           FROM restaurant_reservations d
           JOIN reservations r ON r.id=d.reservation_id
           WHERE d.reservation_date=$1 AND
           (r.status IN ('confirmed','arrived','seated','completed') OR
            (r.status='pending' AND r.hold_expires_at>now()))`,
          [data.reservation_date],
        )
      ).rows;
      let table: DiningTable | undefined;
      if (staffWalkIn && data.table_id) {
        table = tables.find((candidate) => candidate.id === data.table_id);
        if (!table) throw new HttpError(404, 'That table is unavailable or cannot seat this party size.');
        if (!tableFree(bookings, table.id, start, start + duration))
          throw new HttpError(409, 'That table is already booked at this time. Choose another table or time.');
      } else {
        if (!tables.length) throw new HttpError(400, 'No table fits this party size.');
        table = tables.find((candidate) => tableFree(bookings, candidate.id, start, start + duration));
        if (!table) throw new HttpError(409, 'No tables are available at that time. Choose another time.');
      }
      const occupied = await peakOccupancy(c, data.reservation_date, data.start_time, end);
      if (occupied + data.guest_count > settings.max_capacity)
        throw new HttpError(409, 'This time slot has filled up. Choose another time.');
      const inserted = await c.query(
        `INSERT INTO reservations(user_id,created_by,booking_source,reservation_type,status,total_amount,contact_name,contact_email,contact_phone,reservation_reference,hold_expires_at)
      VALUES($1,$2,$3,'restaurant','confirmed',0,$4,$5,$6,$7,$8) RETURNING *`,
        [
          staffWalkIn ? null : req.user!.id,
          req.user!.id,
          staffWalkIn ? 'walk_in' : 'online',
          data.contact_name,
          data.contact_email,
          data.contact_phone,
          `DIN-${randomBytes(5).toString('hex').toUpperCase()}`,
          null,
        ],
      );
      const r = inserted.rows[0];
      await c.query(
        `INSERT INTO restaurant_reservations(reservation_id,reservation_date,start_time,end_time,guest_count,special_requests,table_id,table_assignment_status,table_assigned_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          r.id,
          data.reservation_date,
          data.start_time,
          end,
          data.guest_count,
          data.special_requests,
          table.id,
          staffWalkIn ? 'confirmed' : 'provisional',
          staffWalkIn ? req.user!.id : null,
        ],
      );
      await recordStatus(
        c,
        { ...r, status: '' },
        'confirmed',
        staffWalkIn
          ? 'Walk-in dining reservation created and confirmed by staff.'
          : 'Dining reservation confirmed automatically.',
        req.user!.id,
      );
      if (staffWalkIn)
        await audit(
          c,
          req.user!.id,
          'create_walk_in',
          'reservation',
          r.id,
          `${r.reservation_reference}: dining reservation for ${data.contact_name}.`,
        );
      return r;
    });
    res.status(201).json({ reservation: result });
  }),
);
