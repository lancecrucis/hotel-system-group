import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { HttpError, date, text, uuid } from '../../../shared/utils/http.js';
import { expireHolds, recordStatus } from '../../reservation-tracking/repositories/reservations.js';
import { resolveRoomTypeId, roomAvailable, roomTypeAvailable, validateStay } from '../repositories/rooms.js';
import { calculateHotelTotals } from './billing.js';

export const hotelReservationInput = z.object({
  room_type_id: uuid.optional(),
  room_id: uuid.optional(),
  check_in: date,
  check_out: date,
  guest_count: z.number().int().min(1).max(6),
  contact_name: text(160).min(2),
  contact_email: z.email().max(254),
  contact_phone: text(18).regex(/^\+63[0-9 ]{9,14}$/, 'Use a Philippine number beginning with +63'),
  special_requests: text(2000).default(''),
}).refine((value) => Boolean(value.room_type_id || value.room_id), 'Choose a room category.');

export type HotelReservationInput = z.infer<typeof hotelReservationInput>;

type ReservationActor = {
  id: string;
  role: 'customer' | 'hotel_staff' | 'restaurant_staff' | 'admin';
};

export async function createHotelReservation(
  client: PoolClient,
  data: HotelReservationInput,
  actor: ReservationActor,
  options: { walkIn?: boolean; onlinePayment?: boolean } = {},
) {
  const staffWalkIn = Boolean(options.walkIn) && actor.role !== 'customer';
  // Online payments start as a timed hold; Xendit confirms it to `confirmed`.
  const onlinePayment = Boolean(options.onlinePayment) && !staffWalkIn;
  const roomTypeId = await resolveRoomTypeId(client, data.room_type_id, data.room_id);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [roomTypeId]);
  const type = (await client.query('SELECT * FROM room_types WHERE id=$1 AND is_active=true FOR UPDATE', [roomTypeId])).rows[0];
  if (!type || type.capacity < data.guest_count || type.rate_review_required)
    throw new HttpError(409, type?.rate_review_required ? 'This room category needs a rate review before it can be booked.' : 'This room category cannot accommodate your party.');
  const room = data.room_id
    ? (await client.query('SELECT * FROM rooms WHERE id=$1 AND room_type_id=$2 FOR UPDATE', [data.room_id, roomTypeId])).rows[0]
    : null;
  if (data.room_id && (!room || room.status !== 'available' || !['clean','inspected'].includes(room.housekeeping_status)))
    throw new HttpError(409, 'This room is not available for your party.');
  const nights = await validateStay(client, data.check_in, data.check_out);
  if (!nights) throw new HttpError(400, 'Choose a future stay between 1 and 30 nights.');
  await expireHolds(client);
  if (room) {
    if (!(await roomTypeAvailable(client, roomTypeId, data.check_in, data.check_out, data.guest_count)))
      throw new HttpError(409, 'This room category just sold out for those dates. Choose another category or dates.');
    if (!(await roomAvailable(client, room.id, data.check_in, data.check_out)))
      throw new HttpError(409, 'This room was just booked for those dates. Choose another room or dates.');
  } else if (!(await roomTypeAvailable(client, roomTypeId, data.check_in, data.check_out, data.guest_count))) {
    throw new HttpError(409, 'This room category just sold out for those dates. Choose another category or dates.');
  }

  const reference = `HTL-${randomBytes(5).toString('hex').toUpperCase()}`;
  const billing = (await client.query('SELECT tax_rate,service_fee_rate FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0];
  const totals = calculateHotelTotals(
    Number(type.public_rate) * nights,
    Number(billing.tax_rate),
    Number(billing.service_fee_rate),
  );
  const depositAmount = Math.min(totals.total, Number(type.public_rate));
  const initialStatus = onlinePayment ? 'pending' : 'confirmed';
  const inserted = await client.query(
    `INSERT INTO reservations(user_id,created_by,booking_source,reservation_type,status,subtotal_amount,tax_amount,service_fee_amount,total_amount,deposit_amount,contact_name,contact_email,contact_phone,reservation_reference,hold_expires_at)
     VALUES($1,$2,$3,'hotel',$14,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [
      staffWalkIn ? null : actor.id,
      actor.id,
      staffWalkIn ? 'walk_in' : 'online',
      totals.subtotal,
      totals.tax,
      totals.serviceFee,
      totals.total,
      depositAmount,
      data.contact_name,
      data.contact_email,
      data.contact_phone,
      reference,
      // 35-minute hold vs the 30-minute Xendit session: the payment window always
      // closes first, so dates can never be released while payment is still possible.
      onlinePayment ? new Date(Date.now() + 35 * 60 * 1000) : null,
      initialStatus,
    ],
  );
  const reservation = inserted.rows[0];
  await client.query(
    `INSERT INTO hotel_reservations(reservation_id,room_id,room_type_id,check_in,check_out,guest_count,price_per_night,special_requests)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [reservation.id, room?.id ?? null, roomTypeId, data.check_in, data.check_out, data.guest_count, type.public_rate, data.special_requests],
  );
  if (room) await client.query('INSERT INTO hotel_room_assignments(reservation_id,room_id,assigned_by,reason) VALUES($1,$2,$3,$4)', [reservation.id, room.id, actor.id, staffWalkIn ? 'Assigned during walk-in booking' : 'Legacy client room selection']);
  await recordStatus(
    client,
    { ...reservation, status: '' },
    initialStatus,
    staffWalkIn
      ? 'Walk-in room reservation created and confirmed by staff.'
      : onlinePayment
        ? 'Reservation created. Complete the online payment to confirm it.'
        : 'Room reservation confirmed automatically.',
    actor.id,
    // Guests only need the confirmation notice, not a "pending" notification.
    !onlinePayment,
  );
  return reservation;
}
