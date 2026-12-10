import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { HttpError, date, text, uuid } from '../../../shared/utils/http.js';
import { expireHolds, notifyReservationTeam, recordStatus } from '../../reservation-tracking/repositories/reservations.js';
import { findInventoryRoom, nightlyRates, resolveRoomTypeId, stayCapacity, validateStay } from '../repositories/rooms.js';
import { stayQuote } from './billing.js';

export const hotelReservationInput = z.object({
  quote_key: z.string().max(250).optional(),
  guarantee_reason: text(300).optional(),
  room_type_id: uuid.optional(),
  room_id: uuid.optional(),
  check_in: date,
  check_out: date,
  guest_count: z.number().int().min(1).max(6),
  contact_name: text(160).min(2),
  contact_email: z.email().max(254),
  contact_phone: text(20).transform((v) => v.replace(/\s/g, '')).pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, 'Include a valid country calling code')),
  special_requests: text(2000).default(''),
  benefit_card: z.object({
    kind: z.enum(['senior', 'pwd']),
    image_data: z.string().max(750000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/, 'Upload a JPG, PNG, or WebP card image'),
  }).optional(),
  benefit: z.object({kind:z.enum(['senior','pwd']),eligible_count:z.number().int().min(1).max(6),
    external_reference:text(100).min(3),tax_amount:z.number().min(0).max(1000000),
    service_fee_amount:z.number().min(0).max(1000000),discount_amount:z.number().positive().max(1000000),
    vat_exempt_amount:z.number().min(0).max(1000000)}).optional(),
}).refine((value) => Boolean(value.room_type_id || value.room_id), 'Choose a room category.');

export type HotelReservationInput = z.infer<typeof hotelReservationInput>;

/** Unpaid online bookings hold the room for this long before payment must be completed. */
export const PAYMENT_HOLD_MINUTES = 20;

type ReservationActor = {
  id: string;
  role: 'customer' | 'hotel_staff' | 'restaurant_staff' | 'admin';
};

export async function createHotelReservation(
  client: PoolClient,
  data: HotelReservationInput,
  actor: ReservationActor,
  options: { walkIn?: boolean; onlinePayment?: boolean; walkInPayment?: { kind: 'deposit' | 'full'; method: 'cash' | 'bank_transfer' | 'external_card'; reference?: string } } = {},
) {
  const staffWalkIn = Boolean(options.walkIn) && actor.role !== 'customer';
  // Online payments start as a timed hold; Xendit confirms it to `confirmed`.
  const onlinePayment = Boolean(options.onlinePayment) && !staffWalkIn;
  if (!onlinePayment && !staffWalkIn) throw new HttpError(400, 'Online room bookings require a payment checkout.');
  if (staffWalkIn && !options.walkInPayment) throw new HttpError(400, 'Record a deposit or full payment before confirming a walk-in room.');
  if (!staffWalkIn) {
    // One guest cannot hold two overlapping stays. Lock per guest so two tabs cannot race.
    // Check-out is exclusive, so a new stay may start on the day another ends.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('guest-stay:'||$1,0))", [actor.id]);
    const overlap = (await client.query(
      `SELECT r.reservation_reference FROM reservations r JOIN hotel_reservations h ON h.reservation_id=r.id
       WHERE r.user_id=$1 AND r.reservation_type='hotel' AND h.check_in<$3::date AND h.check_out>$2::date
         AND (r.status IN ('confirmed','checked_in') OR (r.status='pending' AND r.hold_expires_at>now()))
       LIMIT 1`,
      [actor.id, data.check_in, data.check_out],
    )).rows[0];
    if (overlap)
      throw new HttpError(409, `You already have a stay on these dates (${overlap.reservation_reference}). Choose different dates, or cancel that booking first.`);
  }
  const roomTypeId = await resolveRoomTypeId(client, data.room_type_id, data.room_id);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [roomTypeId]);
  const type = (await client.query('SELECT * FROM room_types WHERE id=$1 AND is_active=true FOR UPDATE', [roomTypeId])).rows[0];
  // Capacity for these nights, including any scheduled capacity change (see services/room-schedule.ts).
  const capacity = type ? await stayCapacity(client, roomTypeId, data.check_in, data.check_out) : 0;
  if (!type || capacity < data.guest_count || type.rate_review_required)
    throw new HttpError(409, type?.rate_review_required ? 'This room category needs a rate review before it can be booked.'
      : type ? `This room fits up to ${capacity} ${capacity === 1 ? 'guest' : 'guests'}${capacity !== Number(type.capacity) ? ' on these dates' : ''}. Reduce the number of guests or choose a larger room.`
      : 'This room category cannot accommodate your party.');
  const room = data.room_id
    ? (await client.query('SELECT * FROM rooms WHERE id=$1 AND room_type_id=$2 FOR UPDATE', [data.room_id, roomTypeId])).rows[0]
    : null;
  if (data.room_id && (!room || room.status !== 'available' || !['clean','inspected'].includes(room.housekeeping_status)))
    throw new HttpError(409, 'This room is not available for your party.');
  const nights = await validateStay(client, data.check_in, data.check_out);
  if (!nights) throw new HttpError(400, 'Choose a future stay between 1 and 30 nights.');
  await expireHolds(client);
  const inventoryRoomId = await findInventoryRoom(
    client, roomTypeId, data.check_in, data.check_out, data.guest_count, undefined, room?.id,
  );
  if (!inventoryRoomId)
    throw new HttpError(409, 'This stay just sold out. Choose another category or dates.');

  const reference = `HTL-${randomBytes(5).toString('hex').toUpperCase()}`;
  const billing = (await client.query('SELECT * FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0];
  const uploadedSenior = !staffWalkIn && data.benefit_card?.kind === 'senior';
  // Each night is priced at the rate in force that night, so a scheduled rate change applies from its date.
  const rates = await nightlyRates(client, roomTypeId, data.check_in, data.check_out);
  const totals = stayQuote(rates, nights, billing, data.check_in, uploadedSenior ? 1 : 0, data.guest_count);
  if(data.benefit && !staffWalkIn) throw new HttpError(403,'A benefit quote requires front desk verification before payment.');
  if(data.benefit && (data.benefit.eligible_count>data.guest_count ||
    Math.round(data.benefit.discount_amount*100)>Math.round(totals.subtotal*20) ||
    data.benefit.tax_amount>totals.tax || data.benefit.vat_exempt_amount>totals.tax ||
    data.benefit.service_fee_amount>totals.serviceFee ||
    [data.benefit.tax_amount,data.benefit.service_fee_amount,data.benefit.discount_amount,data.benefit.vat_exempt_amount].some(value=>Math.abs(value*100-Math.round(value*100))>0.00001)))
    throw new HttpError(400,'The verified POS benefit breakdown is invalid for this stay.');
  const charged=data.benefit?{...totals,tax:data.benefit.tax_amount,serviceFee:data.benefit.service_fee_amount,
    total:Math.round((totals.subtotal+data.benefit.tax_amount+data.benefit.service_fee_amount-data.benefit.discount_amount)*100)/100}:totals;
  if(charged.total<=0) throw new HttpError(400,'The adjusted stay total must be positive.');
  if (onlinePayment && data.quote_key !== totals.key)
    throw new HttpError(409, 'The quote has changed. Review the updated total and cancellation terms before paying.');
  const depositAmount = Math.min(charged.total, totals.deposit);
  const walkInAmount = options.walkInPayment?.kind === 'full' ? charged.total : depositAmount;
  if (staffWalkIn && walkInAmount <= 0) throw new HttpError(400, 'A positive booking payment is required.');
  if (staffWalkIn && options.walkInPayment?.method !== 'cash' && !options.walkInPayment?.reference?.trim())
    throw new HttpError(400, 'Enter the bank or card transaction reference.');
  const initialStatus = onlinePayment ? 'pending' : 'confirmed';
  const inserted = await client.query(
    `INSERT INTO reservations(user_id,created_by,booking_source,reservation_type,status,subtotal_amount,tax_amount,service_fee_amount,total_amount,deposit_amount,contact_name,contact_email,contact_phone,reservation_reference,hold_expires_at)
     VALUES($1,$2,$3,'hotel',$14,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [
      staffWalkIn ? null : actor.id,
      actor.id,
      staffWalkIn ? 'walk_in' : 'online',
      charged.subtotal,
      charged.tax,
      charged.serviceFee,
      charged.total,
      depositAmount,
      data.contact_name,
      data.contact_email,
      data.contact_phone,
      reference,
      // 20-minute payment deadline. The Xendit session closes at the same moment, and the
      // hold is released only after Xendit confirms nonpayment (see payments/verification.ts).
      onlinePayment ? new Date(Date.now() + PAYMENT_HOLD_MINUTES * 60 * 1000) : null,
      initialStatus,
    ],
  );
  const reservation = inserted.rows[0];
  if(data.benefit || uploadedSenior) await client.query('UPDATE reservations SET benefit=$2 WHERE id=$1',
    [reservation.id,JSON.stringify(data.benefit ? {...data.benefit,source:'external_pos'} : {
      kind:'senior',eligible_count:1,discount_amount:totals.discount,vat_exempt_amount:totals.vatExempt,
      source:'uploaded_card',
    })]);
  await client.query(
    `INSERT INTO hotel_reservations(reservation_id,room_id,room_type_id,check_in,check_out,guest_count,price_per_night,special_requests,nightly_rates)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    // price_per_night is the booked average nightly rate (the single rate when all nights match);
    // nightly_rates records each night's booked rate. Later rate changes never touch either.
    [reservation.id, room?.id ?? null, roomTypeId, data.check_in, data.check_out, data.guest_count,
     Math.round((totals.subtotal / nights) * 100) / 100, data.special_requests, JSON.stringify(rates)],
  );
  if (data.benefit_card) {
    const encoded = data.benefit_card.image_data.slice('data:image/jpeg;base64,'.length);
    const image = Buffer.from(encoded, 'base64');
    if (image.length < 100 || image.length > 500000 || image.toString('hex', 0, 3) !== 'ffd8ff' || image.toString('base64') !== encoded)
      throw new HttpError(400, 'Upload a valid card image under 500 KB.');
    await client.query(
      'INSERT INTO hotel_benefit_cards(reservation_id,kind,image_data) VALUES($1,$2,$3)',
      [reservation.id, data.benefit_card.kind, data.benefit_card.image_data],
    );
  }
  await client.query(
    `UPDATE hotel_reservations SET policy_version=$2,quoted_check_in_time=$3,quoted_notice_hours=$4,
       quoted_tax_rate=$5,quoted_service_rate=$6,guarantee_reason=$7,
       terms_acknowledged_at=CASE WHEN $8 THEN now() END,inventory_room_id=$9
     WHERE reservation_id=$1`,
    [reservation.id, totals.policyVersion, billing.check_in_time, billing.cancellation_notice_hours,
     billing.tax_rate, billing.service_fee_rate, staffWalkIn ? data.guarantee_reason : null,
     onlinePayment, inventoryRoomId],
  );
  if (room) await client.query('INSERT INTO hotel_room_assignments(reservation_id,room_id,assigned_by,reason) VALUES($1,$2,$3,$4)', [reservation.id, room.id, actor.id, staffWalkIn ? 'Assigned during walk-in booking' : 'Legacy client room selection']);
  if (staffWalkIn && options.walkInPayment) {
    const paymentReference = options.walkInPayment.method === 'cash'
      ? `CASH-${randomBytes(8).toString('hex').toUpperCase()}`
      : options.walkInPayment.reference!.trim();
    await client.query(
      'INSERT INTO payments(reservation_id,amount,payment_method,transaction_reference) VALUES($1,$2,$3,$4)',
      [reservation.id, walkInAmount, options.walkInPayment.method, paymentReference],
    );
    await client.query(
      `INSERT INTO invoices(reservation_id,invoice_number,subtotal_amount,tax_amount,service_fee_amount,total_amount,status,paid_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7='paid' THEN now() ELSE NULL END)`,
      [reservation.id, `INV-${reference.replace(/[^A-Za-z0-9]/g, '')}`, charged.subtotal, charged.tax, charged.serviceFee, charged.total,
        options.walkInPayment.kind === 'full' ? 'paid' : 'issued'],
    );
  }
  await recordStatus(
    client,
    { ...reservation, status: '' },
    initialStatus,
    staffWalkIn
      ? `Walk-in room reservation confirmed after ${options.walkInPayment!.kind === 'full' ? 'full payment' : 'deposit'} of ${walkInAmount.toFixed(2)} PHP.`
      : onlinePayment
        ? 'Reservation created. Complete the online payment to confirm it.'
        : 'Room reservation confirmed automatically.',
    actor.id,
    // Guests only need the confirmation notice, not a "pending" notification.
    !onlinePayment,
  );
  if (onlinePayment) await notifyReservationTeam(client, reservation, 'New reservation', 'A room booking was created and is awaiting payment.');
  return reservation;
}
