import type { PoolClient } from 'pg';
import { HttpError } from '../../../shared/utils/http.js';

export async function roomTypeAvailable(
  client: Pick<PoolClient, 'query'>,
  roomTypeId: string,
  start: string,
  end: string,
  guestCount: number,
  excludeReservationId?: string,
) {
  const result = await client.query(
    `WITH sellable AS (
       SELECT rm.id FROM rooms rm
       WHERE rm.room_type_id=$1 AND rm.status='available'
         AND rm.housekeeping_status IN ('clean','inspected') AND rm.capacity >= $4
     ), demand AS (
       SELECT count(*)::int AS n FROM hotel_reservations h
       JOIN reservations r ON r.id=h.reservation_id
       WHERE h.room_type_id=$1 AND h.check_in<$3::date AND h.check_out>$2::date
         AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now()))
         AND ($5::uuid IS NULL OR r.id<>$5)
     ), usable AS (SELECT count(*)::int AS n FROM sellable)
     SELECT usable.n-demand.n AS remaining FROM usable,demand`,
    [roomTypeId, start, end, guestCount, excludeReservationId ?? null],
  );
  return result.rows[0].remaining > 0;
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
    WHERE h.room_id=$1 AND h.check_in<$3::date
    AND (h.check_out>$2::date OR (r.status='checked_in' AND $2::date<=CURRENT_DATE))
    AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now())
    ) AND ($4::uuid IS NULL OR r.id<>$4) LIMIT 1`,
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
