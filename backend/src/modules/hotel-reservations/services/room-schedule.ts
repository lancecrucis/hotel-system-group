import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { HttpError, date, money, text } from '../../../shared/utils/http.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { audit } from '../../reservation-tracking/repositories/reservations.js';

/**
 * Scheduled room updates (migration 045).
 * Nightly rate, capacity, and amenities are shared by every room in a category, so they change
 * the category. Status changes only the one room. Quotes and availability read the scheduled
 * values night by night (room_type_rate_on, room_capacity_on, room_status_on), and
 * applyDueRoomChanges writes them on the effective date. Reservations are never repriced.
 */
export const CATEGORY_FIELDS = ['price_per_night', 'capacity', 'special_amenities', 'has_wifi', 'breakfast_included'] as const;

export const scheduledChangeInput = z.object({
  effective_date: date,
  changes: z
    .object({
      price_per_night: money.optional(),
      capacity: z.number().int().min(1).max(20).optional(),
      special_amenities: text(1000).optional(),
      has_wifi: z.boolean().optional(),
      breakfast_included: z.boolean().optional(),
      status: z.enum(['available', 'maintenance', 'inactive']).optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'Change the nightly rate, capacity, amenities, or room status.'),
});
export type ScheduledChangeInput = z.infer<typeof scheduledChangeInput>;
type Changes = ScheduledChangeInput['changes'];
type Db = Pick<PoolClient, 'query'>;

const ACTIVE_STAY = `(r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now()))`;
const LABELS: Record<string, string> = {
  price_per_night: 'Nightly rate', capacity: 'Capacity', special_amenities: 'Amenities',
  has_wifi: 'Wi-Fi', breakfast_included: 'Breakfast', status: 'Status',
};
const show = (key: string, value: unknown) =>
  value === undefined || value === null ? '—'
    : key === 'price_per_night' ? `PHP ${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : typeof value === 'boolean' ? (value ? 'Yes' : 'No')
    : key === 'special_amenities' ? `"${String(value) || 'none'}"`
    : String(value).replace('_', ' ');
/** "Nightly rate PHP 4,700.00 → PHP 5,000.00; Capacity 2 → 3" */
export function describeChanges(previous: Record<string, unknown>, next: Record<string, unknown>) {
  return Object.keys(next).map((key) => `${LABELS[key] ?? key} ${show(key, previous[key])} → ${show(key, next[key])}`).join('; ');
}

async function currentValues(c: Db, roomId: string) {
  const row = (await c.query(
    `SELECT rm.id,rm.room_number,rm.room_type,rm.room_type_id,rm.status,rm.housekeeping_status,
       rt.public_rate::float AS price_per_night,rt.capacity,rt.special_amenities,rt.has_wifi,rt.breakfast_included
     FROM rooms rm JOIN room_types rt ON rt.id=rm.room_type_id WHERE rm.id=$1`,
    [roomId],
  )).rows[0];
  if (!row) throw new HttpError(404, 'Room not found.');
  return row as Record<string, unknown> & { room_number: string; room_type: string; room_type_id: string; status: string };
}

function pick(values: Record<string, unknown>, changes: Changes) {
  return Object.fromEntries(Object.keys(changes).map((key) => [key, values[key]]));
}

/**
 * Reservations the change would break: guests over the new capacity, or stays in a room that
 * would stop being available. Only nights this change governs count (until the next scheduled
 * change of the same field). Booked prices are never a conflict: they stay as booked.
 */
async function conflictMessage(c: Db, change: { id?: string; room_id: string; room_type_id: string; effective_date: string; changes: Changes }) {
  const { changes } = change;
  if (changes.capacity !== undefined) {
    const until = (await c.query(
      `SELECT min(effective_date)::text AS until FROM room_scheduled_changes
       WHERE room_type_id=$1 AND status='pending' AND changes ? 'capacity' AND effective_date>$2::date AND id<>coalesce($3::uuid,'00000000-0000-0000-0000-000000000000')`,
      [change.room_type_id, change.effective_date, change.id ?? null],
    )).rows[0].until as string | null;
    const stays = await c.query(
      `SELECT r.reservation_reference AS ref FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
       WHERE h.room_type_id=$1 AND h.guest_count>$2 AND ${ACTIVE_STAY}
         AND (h.check_out>$3::date OR (r.status='checked_in' AND $3::date<=CURRENT_DATE))
         AND ($4::date IS NULL OR h.check_in<$4::date)
       ORDER BY h.check_in LIMIT 3`,
      [change.room_type_id, changes.capacity, change.effective_date, until],
    );
    if (stays.rowCount)
      return `${stays.rows.map((row) => row.ref).join(', ')} ${stays.rowCount === 1 ? 'has' : 'have'} more than ${changes.capacity} ${changes.capacity === 1 ? 'guest' : 'guests'} on or after this date. Change those bookings first, or choose a later date.`;
  }
  if (changes.status && changes.status !== 'available') {
    const until = (await c.query(
      `SELECT min(effective_date)::text AS until FROM room_scheduled_changes
       WHERE room_id=$1 AND status='pending' AND changes ? 'status' AND effective_date>$2::date AND id<>coalesce($3::uuid,'00000000-0000-0000-0000-000000000000')`,
      [change.room_id, change.effective_date, change.id ?? null],
    )).rows[0].until as string | null;
    const stays = await c.query(
      `SELECT r.reservation_reference AS ref FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
       WHERE coalesce(h.room_id,h.inventory_room_id)=$1 AND ${ACTIVE_STAY}
         AND (h.check_out>$2::date OR (r.status='checked_in' AND $2::date<=CURRENT_DATE))
         AND ($3::date IS NULL OR h.check_in<$3::date)
       ORDER BY h.check_in LIMIT 3`,
      [change.room_id, change.effective_date, until],
    );
    if (stays.rowCount)
      return `${stays.rows.map((row) => row.ref).join(', ')} ${stays.rowCount === 1 ? 'is' : 'are'} booked in this room on or after this date. Move ${stays.rowCount === 1 ? 'that stay' : 'those stays'} to another room first, or choose a later date.`;
  }
  return null;
}

/** Shared checks for creating and editing a scheduled update. Locks the category like bookings do. */
async function validate(c: Db, roomId: string, input: ScheduledChangeInput, excludeId?: string) {
  const room = await currentValues(c, roomId);
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [room.room_type_id]);
  const window = (await c.query(
    `SELECT $1::date>CURRENT_DATE AS future,$1::date<=CURRENT_DATE+365 AS within_year`, [input.effective_date],
  )).rows[0];
  if (!window.future) throw new HttpError(400, 'Choose an effective date after today. To change the room today, use Apply now.');
  if (!window.within_year) throw new HttpError(400, 'Choose an effective date within the next 12 months.');
  // Drop values that match what is already in force, so "no change" is never scheduled.
  const changes = Object.fromEntries(
    Object.entries(input.changes).filter(([key, value]) => (key === 'price_per_night' ? Number(room[key]) !== value : room[key] !== value)),
  ) as Changes;
  if (!Object.keys(changes).length) throw new HttpError(400, 'These values match the room today. Change the rate, capacity, amenities, or status to schedule an update.');
  const sameDay = (await c.query(
    `SELECT s.room_id=$1 AS same_room,s.changes FROM room_scheduled_changes s
     WHERE s.status='pending' AND s.effective_date=$3::date AND s.id<>coalesce($4::uuid,'00000000-0000-0000-0000-000000000000')
       AND (s.room_id=$1 OR s.room_type_id=$2)`,
    [roomId, room.room_type_id, input.effective_date, excludeId ?? null],
  )).rows;
  if (sameDay.some((row) => row.same_room))
    throw new HttpError(409, `Room ${room.room_number} already has an update scheduled for that date. Edit that update instead.`);
  const shared = CATEGORY_FIELDS.filter((key) => key in changes && sameDay.some((row) => key in row.changes));
  if (shared.length)
    throw new HttpError(409, `Another ${room.room_type} room already changes the ${shared.map((key) => LABELS[key].toLowerCase()).join(' and ')} on that date. These are shared by the whole category, so edit that update instead.`);
  const conflict = await conflictMessage(c, { id: excludeId, room_id: roomId, room_type_id: room.room_type_id, effective_date: input.effective_date, changes });
  if (conflict) throw new HttpError(409, conflict);
  return { room, changes };
}

const listSelect = `SELECT s.id,s.room_id,s.room_type_id,s.effective_date::text AS effective_date,s.changes,s.previous_values,
    s.status,s.failure_reason,s.created_at,s.updated_at,s.applied_at,rm.room_number,rm.room_type,
    trim(u.first_name||' '||u.last_name) AS scheduled_by,
    json_build_object('price_per_night',rt.public_rate::float,'capacity',rt.capacity,'special_amenities',rt.special_amenities,
      'has_wifi',rt.has_wifi,'breakfast_included',rt.breakfast_included,'status',rm.status) AS current_values
  FROM room_scheduled_changes s JOIN rooms rm ON rm.id=s.room_id JOIN room_types rt ON rt.id=s.room_type_id
  JOIN users u ON u.id=s.created_by`;

/** Pending and failed updates, plus those applied or cancelled in the last 7 days. */
export async function listScheduledChanges(db: Db = pool) {
  return (await db.query(
    `${listSelect} WHERE s.status IN ('pending','failed')
       OR (s.status IN ('applied','cancelled') AND coalesce(s.applied_at,s.cancelled_at)>now()-interval '7 days')
     ORDER BY CASE s.status WHEN 'failed' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,s.effective_date,rm.room_number`,
  )).rows;
}

export async function scheduleRoomChange(roomId: string, input: ScheduledChangeInput, actorId: string) {
  return transaction(async (c) => {
    const { room, changes } = await validate(c, roomId, input);
    const previous = pick(room, changes);
    const row = (await c.query(
      `INSERT INTO room_scheduled_changes(room_id,room_type_id,effective_date,changes,previous_values,created_by)
       VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
      [roomId, room.room_type_id, input.effective_date, JSON.stringify(changes), JSON.stringify(previous), actorId],
    )).rows[0];
    await audit(c, actorId, 'room_schedule_create', 'room', roomId,
      `Scheduled an update to Room ${room.room_number} (${room.room_type}) effective ${input.effective_date}: ${describeChanges(previous, changes)}.`);
    return (await c.query(`${listSelect} WHERE s.id=$1`, [row.id])).rows[0];
  });
}

export async function updateScheduledChange(id: string, input: ScheduledChangeInput, actorId: string) {
  return transaction(async (c) => {
    const current = (await c.query('SELECT *,effective_date::text AS effective_day FROM room_scheduled_changes WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!current) throw new HttpError(404, 'Scheduled update not found.');
    if (current.status !== 'pending') throw new HttpError(409, `This update was already ${current.status} and can no longer be edited.`);
    const { room, changes } = await validate(c, current.room_id, input, id);
    const previous = pick(room, changes);
    await c.query(
      `UPDATE room_scheduled_changes SET effective_date=$2,changes=$3,previous_values=$4,updated_by=$5,updated_at=now() WHERE id=$1`,
      [id, input.effective_date, JSON.stringify(changes), JSON.stringify(previous), actorId],
    );
    await audit(c, actorId, 'room_schedule_update', 'room', current.room_id,
      `Edited the scheduled update to Room ${room.room_number} (${room.room_type}). Was effective ${current.effective_day}: ${describeChanges(current.previous_values, current.changes)}. Now effective ${input.effective_date}: ${describeChanges(previous, changes)}.`);
    return (await c.query(`${listSelect} WHERE s.id=$1`, [id])).rows[0];
  });
}

/** Cancels a pending update, or dismisses a failed one. Applied updates stay in history. */
export async function cancelScheduledChange(id: string, actorId: string) {
  return transaction(async (c) => {
    const current = (await c.query(
      `SELECT s.*,s.effective_date::text AS effective_day,rm.room_number,rm.room_type FROM room_scheduled_changes s JOIN rooms rm ON rm.id=s.room_id WHERE s.id=$1 FOR UPDATE OF s`, [id],
    )).rows[0];
    if (!current) throw new HttpError(404, 'Scheduled update not found.');
    if (!['pending', 'failed'].includes(current.status)) throw new HttpError(409, `This update was already ${current.status}.`);
    await c.query(
      `UPDATE room_scheduled_changes SET status='cancelled',cancelled_by=$2,cancelled_at=now(),updated_at=now() WHERE id=$1`, [id, actorId],
    );
    await audit(c, actorId, 'room_schedule_cancel', 'room', current.room_id,
      `${current.status === 'failed' ? 'Dismissed the failed' : 'Cancelled the'} scheduled update to Room ${current.room_number} (${current.room_type}) effective ${current.effective_day}: ${describeChanges(current.previous_values, current.changes)}.`);
    return { ok: true };
  });
}

/**
 * Applies every pending update whose effective date has arrived (Asia/Manila, the database time
 * zone). Each runs in its own transaction under the category lock that bookings also take.
 * An update that would now break a reservation is marked failed instead, and shown to admins.
 */
export async function applyDueRoomChanges() {
  const due = (await pool.query(
    `SELECT id FROM room_scheduled_changes WHERE status='pending' AND effective_date<=CURRENT_DATE ORDER BY effective_date,created_at`,
  )).rows as { id: string }[];
  let applied = 0;
  for (const { id } of due) {
    try {
      if (await applyOne(id)) applied += 1;
    } catch (error) {
      console.error(`Scheduled room update ${id} failed:`, (error as Error).message);
    }
  }
  return applied;
}

async function applyOne(id: string) {
  return transaction(async (c) => {
    const change = (await c.query(
      `SELECT s.*,s.effective_date::text AS effective_date,trim(u.first_name||' '||u.last_name) AS scheduled_by
       FROM room_scheduled_changes s JOIN users u ON u.id=s.created_by
       WHERE s.id=$1 AND s.status='pending' AND s.effective_date<=CURRENT_DATE FOR UPDATE OF s SKIP LOCKED`, [id],
    )).rows[0];
    if (!change) return false;
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [change.room_type_id]);
    const room = await currentValues(c, change.room_id);
    const changes = change.changes as Changes;
    const previous = pick(room, changes);
    const label = `Room ${room.room_number} (${room.room_type})`;
    const conflict = await conflictMessage(c, { ...change, changes });
    if (conflict) {
      await c.query(
        `UPDATE room_scheduled_changes SET status='failed',failure_reason=$2,updated_at=now() WHERE id=$1`, [id, conflict],
      );
      await audit(c, change.created_by, 'room_schedule_failed', 'room', change.room_id,
        `The scheduled update to ${label} effective ${change.effective_date} (scheduled by ${change.scheduled_by}) was not applied: ${conflict}`);
      return false;
    }
    if (CATEGORY_FIELDS.some((key) => key in changes)) {
      const values = [changes.price_per_night ?? null, changes.capacity ?? null, changes.special_amenities ?? null, changes.has_wifi ?? null, changes.breakfast_included ?? null, change.room_type_id];
      await c.query(
        `UPDATE room_types SET public_rate=coalesce($1,public_rate),capacity=coalesce($2,capacity),special_amenities=coalesce($3,special_amenities),
           has_wifi=coalesce($4,has_wifi),breakfast_included=coalesce($5,breakfast_included),updated_at=now() WHERE id=$6`, values,
      );
      await c.query(
        `UPDATE rooms SET price_per_night=coalesce($1,price_per_night),capacity=coalesce($2,capacity),special_amenities=coalesce($3,special_amenities),
           has_wifi=coalesce($4,has_wifi),breakfast_included=coalesce($5,breakfast_included) WHERE room_type_id=$6`, values,
      );
    }
    let note = '';
    if (changes.status) {
      // The database only allows "available" for a clean room; otherwise housekeeping prepares it first.
      const status = (await c.query(
        `UPDATE rooms SET status=CASE WHEN $2='available' AND housekeeping_status NOT IN ('clean','inspected') THEN 'needs_preparation' ELSE $2 END
         WHERE id=$1 RETURNING status`, [change.room_id, changes.status],
      )).rows[0].status;
      if (status !== changes.status) note = ' The room needs cleaning first, so it was set to needs preparation.';
    }
    await c.query(
      `UPDATE room_scheduled_changes SET status='applied',previous_values=$2,applied_at=now(),updated_at=now() WHERE id=$1`,
      [id, JSON.stringify(previous)],
    );
    await audit(c, change.created_by, 'room_schedule_applied', 'room', change.room_id,
      `Applied the scheduled update to ${label} effective ${change.effective_date} (scheduled by ${change.scheduled_by}): ${describeChanges(previous, changes)}.${note} Existing reservations keep their booked prices.`);
    return true;
  });
}

export type UpcomingChange = {
  effective_date: string;
  price_per_night?: number;
  capacity?: number;
  special_amenities?: string;
  has_wifi?: boolean;
  breakfast_included?: boolean;
};
/** Category changes guests should know about (next 90 days), by room category. Never who made them. */
export async function upcomingCategoryChanges(db: Db = pool) {
  const rows = (await db.query(
    `SELECT room_type_id,effective_date::text AS effective_date,changes FROM room_scheduled_changes
     WHERE status='pending' AND effective_date>CURRENT_DATE AND effective_date<=CURRENT_DATE+90
     ORDER BY effective_date,created_at`,
  )).rows as { room_type_id: string; effective_date: string; changes: Record<string, unknown> }[];
  const byType = new Map<string, UpcomingChange[]>();
  for (const row of rows) {
    const visible = Object.fromEntries(Object.entries(row.changes).filter(([key]) => (CATEGORY_FIELDS as readonly string[]).includes(key)));
    if (!Object.keys(visible).length) continue;
    const list = byType.get(row.room_type_id) ?? [];
    const sameDay = list.find((item) => item.effective_date === row.effective_date);
    if (sameDay) Object.assign(sameDay, visible);
    else list.push({ effective_date: row.effective_date, ...visible });
    byType.set(row.room_type_id, list);
  }
  return byType;
}
