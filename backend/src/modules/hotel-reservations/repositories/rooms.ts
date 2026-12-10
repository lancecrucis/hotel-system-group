import type { PoolClient } from 'pg';
import { HttpError } from '../../../shared/utils/http.js';

export async function findInventoryRoom(
  client: Pick<PoolClient, 'query'>,
  roomTypeId: string,
  start: string,
  end: string,
  guestCount: number,
  excludeReservationId?: string,
  requestedRoomId?: string,
) {
  const result = await client.query(
    `WITH candidates AS (
       SELECT rm.id FROM rooms rm WHERE rm.room_type_id=$1
         AND ($6::uuid IS NULL OR rm.id=$6)
         -- Capacity and status night by night, so scheduled room updates count (migration 045).
         AND NOT EXISTS (SELECT 1 FROM generate_series($2::date,$3::date-1,interval '1 day') g(n)
           WHERE room_capacity_on(rm.id,g.n::date) < $4
              OR NOT (room_status_on(rm.id,g.n::date)='available'
                OR (room_status_on(rm.id,g.n::date)='needs_preparation' AND $2::date>CURRENT_DATE)))
         AND NOT EXISTS (SELECT 1 FROM room_maintenance m WHERE m.room_id=rm.id
           AND m.status<>'resolved' AND m.starts_on<$3::date
           AND (m.ends_on IS NULL OR m.ends_on>$2::date))
         AND NOT EXISTS (SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
           WHERE coalesce(h.room_id,h.inventory_room_id)=rm.id AND h.check_in<$3::date
             AND (h.check_out>$2::date OR (r.status='checked_in' AND $2::date<=CURRENT_DATE))
             AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now()))
             AND ($5::uuid IS NULL OR r.id<>$5))
     ), nights AS (SELECT $2::date+n AS day FROM generate_series(0,$3::date-$2::date-1) n),
     legacy_demand AS (
       SELECT n.day,count(*) AS reserved FROM nights n JOIN hotel_reservations h
         ON h.check_in<=n.day AND h.check_out>n.day JOIN reservations r ON r.id=h.reservation_id
       WHERE h.room_type_id=$1 AND h.room_id IS NULL AND h.inventory_room_id IS NULL
         AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now()))
         AND ($5::uuid IS NULL OR r.id<>$5) GROUP BY n.day
     )
     SELECT id FROM candidates WHERE NOT EXISTS
       (SELECT 1 FROM legacy_demand d WHERE d.reserved >= (SELECT count(*) FROM candidates))
     ORDER BY id LIMIT 1`,
    [roomTypeId, start, end, guestCount, excludeReservationId ?? null, requestedRoomId ?? null],
  );
  return result.rows[0]?.id as string | undefined;
}

export async function roomTypeAvailable(...args: Parameters<typeof findInventoryRoom>) {
  return Boolean(await findInventoryRoom(...args));
}

export async function resolveRoomTypeId(client: Pick<PoolClient, 'query'>, roomTypeId?: string, roomId?: string) {
  if (roomTypeId) return roomTypeId;
  if (!roomId) throw new HttpError(400, 'Choose a room category.');
  const result = await client.query('SELECT room_type_id FROM rooms WHERE id=$1', [roomId]);
  if (!result.rowCount) throw new HttpError(404, 'Room not found.');
  return result.rows[0].room_type_id as string;
}
export async function roomAvailable(
  client: Pick<PoolClient, 'query'>,
  roomId: string,
  start: string,
  end: string,
  excludeReservationId?: string,
) {
  const result = await client.query(
    `SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id
    WHERE coalesce(h.room_id,h.inventory_room_id)=$1 AND h.check_in<$3::date
    AND (h.check_out>$2::date OR (r.status='checked_in' AND $2::date<=CURRENT_DATE))
    AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now())
    ) AND ($4::uuid IS NULL OR r.id<>$4)
    UNION ALL SELECT 1 FROM room_maintenance WHERE room_id=$1 AND status<>'resolved'
      AND starts_on<$3::date AND (ends_on IS NULL OR ends_on>$2::date)
    UNION ALL SELECT 1 FROM room_scheduled_changes s WHERE s.room_id=$1 AND s.status='pending'
      AND s.changes ? 'status' AND s.effective_date<$3::date
      AND EXISTS (SELECT 1 FROM generate_series(greatest($2::date,s.effective_date),$3::date-1,interval '1 day') g(n)
        WHERE room_status_on($1,g.n::date) NOT IN ('available','needs_preparation')) LIMIT 1`,
    [roomId, start, end, excludeReservationId ?? null],
  );
  return !result.rowCount;
}
export async function validateStay(client: Pick<PoolClient, 'query'>, start: string, end: string) {
  const result = await client.query(
    `SELECT $1::date>=CURRENT_DATE AS future, ($2::date-$1::date) AS nights`,
    [start, end],
  );
  const { future, nights } = result.rows[0];
  return future && nights >= 1 && nights <= 30 ? Number(nights) : null;
}

/** The rate of each night of a stay, using any scheduled rate change (migration 045). */
export async function nightlyRates(client: Pick<PoolClient, 'query'>, roomTypeId: string, start: string, end: string) {
  const result = await client.query(
    `SELECT room_type_rate_on($1,g.n::date)::float AS rate
     FROM generate_series($2::date,$3::date-1,interval '1 day') g(n) ORDER BY g.n`,
    [roomTypeId, start, end],
  );
  return result.rows.map((row: { rate: number }) => Number(row.rate));
}

/** The most guests the category fits on every night of a stay, including scheduled capacity changes. */
export async function stayCapacity(client: Pick<PoolClient, 'query'>, roomTypeId: string, start: string, end: string) {
  const result = await client.query(
    `SELECT min(room_type_capacity_on($1,g.n::date))::int AS capacity
     FROM generate_series($2::date,$3::date-1,interval '1 day') g(n)`,
    [roomTypeId, start, end],
  );
  return Number(result.rows[0]?.capacity ?? 0);
}
