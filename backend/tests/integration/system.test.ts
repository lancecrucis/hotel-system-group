import { markPaymentSessionPaid } from '../../src/modules/payments/services/fulfillment.js';
import { mockCheckout } from './mock-checkout.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import { roomAvailable } from '../../src/modules/hotel-reservations/repositories/rooms.js';
import {
  peakOccupancy,
  minutes,
  clock,
} from '../../src/modules/restaurant-reservations/repositories/capacity.js';

test('real PostgreSQL workflows: auth, concurrency, inventory, capacity, status, payments, refunds, permissions and expiry', async (context) => {
  mockCheckout(context);
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`,
    suffix = randomUUID().slice(0, 8),
    userIds: string[] = [],
    reservationIds: string[] = [],
    roomIds: string[] = [],
    roomTypeIds: string[] = [],
    tableIds: string[] = [];
  let originalLateCheckout:{rate:string;hours:number}|null=null;
  const request = async (path: string, method = 'GET', data?: unknown, cookie = '') => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return {
      status: response.status,
      body: await response.json(),
      cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '',
    };
  };
  context.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((e) => (e ? reject(e) : resolve()));
      server.closeAllConnections();
    });
    const testReservations=await pool.query('SELECT id FROM reservations WHERE id=ANY($1::uuid[]) OR user_id=ANY($2::uuid[]) OR created_by=ANY($2::uuid[])',[reservationIds,userIds]);
    const allReservationIds=testReservations.rows.map((row:{id:string})=>row.id);
    if (allReservationIds.length) {
      await pool.query('DELETE FROM refund_tickets WHERE reservation_id=ANY($1::uuid[])', [allReservationIds]);
      await pool.query(
        'DELETE FROM refunds WHERE payment_id IN (SELECT id FROM payments WHERE reservation_id=ANY($1::uuid[]))',
        [allReservationIds],
      );
      await pool.query('DELETE FROM payments WHERE reservation_id=ANY($1::uuid[])', [allReservationIds]);
      await pool.query('DELETE FROM notifications WHERE reservation_id=ANY($1::uuid[])', [allReservationIds]);
      await pool.query('DELETE FROM reservation_reminders WHERE reservation_id=ANY($1::uuid[])', [allReservationIds]);
      await pool.query('DELETE FROM reservations WHERE id=ANY($1::uuid[])', [allReservationIds]);
    }
    await pool.query('DELETE FROM email_outbox WHERE recipient LIKE $1', [`%-${suffix}@example.com`]);
    await pool.query('DELETE FROM admin_activity_logs WHERE user_id=ANY($1::uuid[])', [userIds]);
    if (tableIds.length) await pool.query('DELETE FROM dining_tables WHERE id=ANY($1::uuid[])', [tableIds]);
    if(roomIds.length){await pool.query('DELETE FROM room_maintenance WHERE room_id=ANY($1::uuid[])',[roomIds]);await pool.query('DELETE FROM hotel_room_assignments WHERE room_id=ANY($1::uuid[])',[roomIds]);}
    await pool.query('DELETE FROM rooms WHERE id=ANY($1::uuid[])', [roomIds]);
    await pool.query('DELETE FROM room_types WHERE id=ANY($1::uuid[])', [roomTypeIds]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [userIds]);
    if(originalLateCheckout) await pool.query('UPDATE hotel_settings SET late_checkout_hourly_rate=$1,max_late_checkout_hours=$2 WHERE id=1',[originalLateCheckout.rate,originalLateCheckout.hours]);
    await pool.end();
  });
  const register = async (name: string) => {
    const email = `test-${name}-${suffix}@example.com`;
    const password = 'Integration123!';
    const r = await request('/auth/register', 'POST', {
      first_name: 'Integration',
      last_name: name,
      email,
      password,
      confirm_password: password,
      phone_number: '+63 917 123 4567',
      privacy_agreement: true,
    });
    assert.equal(r.status, 201, `register ${name}: ${JSON.stringify(r.body)}`);
    // Registration creates the account without logging the user in.
    assert.equal(r.cookie, '');
    const verificationToken = new URL(r.body.verify_link).searchParams.get('token');
    assert.equal((await request(`/auth/verify-email?token=${encodeURIComponent(verificationToken!)}`)).status, 200);
    const login = await request('/auth/login', 'POST', { email, password });
    assert.equal(login.status, 200, `login ${name}: ${JSON.stringify(login.body)}`);
    assert.equal(login.body.user.role, 'customer');
    userIds.push(login.body.user.id);
    return login;
  };
  const owner = await register('owner'),
    other = await register('other'),
    staff = await register('staff'),
    restStaff = await register('reststaff');
  await pool.query("UPDATE users SET role='hotel_staff' WHERE id=$1", [staff.body.user.id]);
  await pool.query("UPDATE users SET role='restaurant_staff' WHERE id=$1", [restStaff.body.user.id]);
  const contact = {
    contact_name: 'Integration Guest',
    contact_email: `test-owner-${suffix}@example.com`,
    contact_phone: '+63 917 123 4567',
    special_requests: 'Integration test',
  };
  assert.equal((await request('/reservations')).status, 401);
  assert.equal((await request('/users', 'GET', undefined, owner.cookie)).status, 403);
  assert.equal((await request('/users', 'GET', undefined, staff.cookie)).status, 403);
  const room = await request(
    '/hotel/rooms',
    'POST',
    {
      room_number: `TEST-${suffix}`,
      room_type: 'Integration Suite',
      description: 'Temporary test room',
      price_per_night: 100,
      capacity: 4,
      bed_type: 'Queen',
      bed_count: 2,
      status: 'available',
      image_url: '',
      has_wifi: true,
      breakfast_included: false,
      special_amenities: '',
      images: [],
    },
    staff.cookie,
  );
  assert.equal(room.status, 201);
  roomIds.push(room.body.room.id);
  roomTypeIds.push(room.body.room.room_type_id);
  const today = (
    await pool.query(
      'SELECT CURRENT_DATE::text AS today,(CURRENT_DATE+1)::text AS tomorrow,(CURRENT_DATE+2)::text AS later,(CURRENT_DATE+90)::text AS distant',
    )
  ).rows[0];
  const hotelData = {
    ...contact,
    room_type_id: room.body.room.room_type_id,
    check_in: today.today,
    check_out: today.tomorrow,
    guest_count: 2,
  };
  const guestCatalog=await request(`/hotel/rooms?check_in=${today.today}&check_out=${today.tomorrow}&guests=2`);
  assert.equal(guestCatalog.status,200);
  assert.ok(guestCatalog.body.rooms.some((option:{id:string;room_type_id:string;room_number:string})=>option.id===room.body.room.room_type_id&&option.room_number===''),'guest catalog exposes room categories without physical unit numbers');
  const quote = guestCatalog.body.rooms.find((r:{id:string})=>r.id===hotelData.room_type_id).quote;
  assert.equal((await request('/hotel/reservations','POST',{...hotelData,quote_key:'stale'},owner.cookie)).status,409);
  assert.equal((await request('/hotel/reservations','POST',{...hotelData,payment_method:'property'},owner.cookie)).status,400);
  const simultaneous = await Promise.all([
    request('/hotel/reservations', 'POST', {...hotelData,quote_key:quote.key}, owner.cookie),
    request('/hotel/reservations', 'POST', {...hotelData,quote_key:quote.key}, owner.cookie),
  ]);
  assert.deepEqual(simultaneous.map((r) => r.status).sort(), [201, 409]);
  const booking = simultaneous.find((r) => r.status === 201)!.body.reservation;
  reservationIds.push(booking.id);
  assert.equal(booking.status, 'pending');
  const filtered = await request(`/reservations?search=${booking.reservation_reference}&type=hotel&status=pending&page=1&page_size=1`, 'GET', undefined, owner.cookie);
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.total, 1);
  assert.equal(filtered.body.reservations[0].id, booking.id);
  assert.equal((await request(`/reservations?search=${booking.reservation_reference}&page=2&page_size=1`, 'GET', undefined, owner.cookie)).body.reservations.length, 0);
  assert.equal((await request('/reservations?search=NO-MATCH-REFERENCE', 'GET', undefined, owner.cookie)).body.total, 0);
  assert.equal((await request('/reservations?page=0', 'GET', undefined, owner.cookie)).status, 400);
  assert.ok(booking.hold_expires_at);
  await markPaymentSessionPaid(booking.reservation_reference,{paymentId:'DEP-'+suffix,channel:'CARDS'});
  const unassignedDetail=await request(`/reservations/${booking.id}`,'GET',undefined,owner.cookie);
  assert.equal(unassignedDetail.body.reservation.hotel.room_id,null,'new guest booking remains unassigned until the desk allocates a unit');
  assert.equal((await request(`/reservations/${booking.id}`, 'GET', undefined, other.cookie)).status, 404);
  assert.equal(
    (await request(`/reservations/${booking.id}/status`, 'PATCH', { status: 'checked_in' }, owner.cookie))
      .status,
    409,
  );
  assert.equal(
    (await request(`/reservations/${booking.id}/status`, 'PATCH', { status: 'confirmed' }, owner.cookie))
      .status,
    409,
  );
  assert.equal(
    (await request(`/reservations/${booking.id}/status`, 'PATCH', { status: 'confirmed' }, staff.cookie))
      .status,
    409,
  );
  assert.equal((await request(`/reservations/${booking.id}/room-assignment`,'PATCH',{room_id:room.body.room.id,reason:'Pre-arrival assignment'},staff.cookie)).status,200);
  assert.equal((await request(`/reservations/${booking.id}`,'GET',undefined,owner.cookie)).body.reservation.hotel.room_number,room.body.room.room_number);
  assert.equal((await request(`/hotel/rooms/${room.body.room.id}/maintenance`,'POST',{issue:'Conflicting repair',starts_on:today.today,ends_on:today.tomorrow},staff.cookie)).status,409);
  assert.equal((await request(`/hotel/rooms/${room.body.room.id}/housekeeping`, 'PATCH', { housekeeping_status: 'dirty' }, staff.cookie)).status, 200);
  assert.equal((await request(`/reservations/${booking.id}/status`, 'PATCH', { status: 'checked_in', reason: 'Early check-in approved.' }, staff.cookie)).status, 409);
  for (const housekeeping_status of ['cleaning', 'clean', 'inspected'])
    assert.equal((await request(`/hotel/rooms/${room.body.room.id}/housekeeping`, 'PATCH', { housekeeping_status }, staff.cookie)).status, 200);
  assert.equal(
    (await request(`/reservations/${booking.id}/status`, 'PATCH', { status: 'checked_in', reason: 'Early check-in approved by front desk.' }, staff.cookie))
      .status,
    200,
  );
  const priorLate=(await pool.query('SELECT late_checkout_hourly_rate,max_late_checkout_hours FROM hotel_settings WHERE id=1')).rows[0];
  originalLateCheckout={rate:String(priorLate.late_checkout_hourly_rate),hours:Number(priorLate.max_late_checkout_hours)};
  await pool.query('UPDATE hotel_settings SET late_checkout_hourly_rate=100,max_late_checkout_hours=3 WHERE id=1');
  assert.equal((await request(`/reservations/${booking.id}/late-checkout`,'POST',{hours:4},owner.cookie)).status,400);
  const lateRequest=await request(`/reservations/${booking.id}/late-checkout`,'POST',{hours:1},owner.cookie);
  assert.equal(lateRequest.status,201);
  assert.equal((await request(`/late-checkout/${lateRequest.body.request.id}`,'PATCH',{status:'approved',note:'Room schedule permits extension'},staff.cookie)).status,200);
  const hotelCurrentTotal=Number((await pool.query('SELECT total_amount FROM reservations WHERE id=$1',[booking.id])).rows[0].total_amount);
  assert.equal(await roomAvailable(pool, room.body.room.id, today.today, today.tomorrow), false);
  assert.equal(
    await roomAvailable(pool, room.body.room.id, today.tomorrow, today.later),
    true,
    'A current stay must not block unrelated future dates after scheduled checkout.',
  );
  assert.equal(
    (await request(`/reservations/${booking.id}/status`, 'PATCH', { status: 'checked_out' }, staff.cookie))
      .status,
    409,
  );
  assert.equal(
    (
      await request(
        `/reservations/${booking.id}/payments`,
        'POST',
        { amount: hotelCurrentTotal + 1, payment_method: 'cash', transaction_reference: `OVER-${suffix}` },
        staff.cookie,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await request(
        `/reservations/${booking.id}/payments`,
        'POST',
        { amount: hotelCurrentTotal-quote.deposit, payment_method: 'cash', transaction_reference: `PAY-${suffix}` },
        staff.cookie,
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await request(
        `/reservations/${booking.id}/payments`,
        'POST',
        { amount: 1, payment_method: 'cash', transaction_reference: `DUP-${suffix}` },
        staff.cookie,
      )
    ).status,
    409,
  );
  assert.equal(
    (await request(`/reservations/${booking.id}/status`, 'PATCH', { status: 'checked_out' }, staff.cookie))
      .status,
    200,
  );
  const dirtyRooms = await request('/hotel/rooms?include_unavailable=true&guests=1', 'GET', undefined, staff.cookie);
  assert.equal(dirtyRooms.body.rooms.find((r: { id: string }) => r.id === room.body.room.id).housekeeping_status, 'dirty');
  const maintenance=await request(`/hotel/rooms/${room.body.room.id}/maintenance`,'POST',{issue:'Test leaking faucet'},staff.cookie);
  assert.equal(maintenance.status,201);
  assert.equal((await request(`/hotel/maintenance/${maintenance.body.incident.id}`,'PATCH',{status:'in_progress'},staff.cookie)).status,200);
  assert.equal((await request(`/hotel/maintenance/${maintenance.body.incident.id}`,'PATCH',{status:'resolved'},staff.cookie)).status,200);
  const invoice = await request(`/reservations/${booking.id}/invoice`, 'GET', undefined, owner.cookie);
  assert.equal(invoice.status, 200);
  assert.equal(invoice.body.invoice.status, 'paid');
  assert.equal(Number(invoice.body.invoice.total_amount), hotelCurrentTotal);
  assert.equal((await request(`/hotel/rooms/${room.body.room.id}/housekeeping`, 'PATCH', { housekeeping_status: 'cleaning' }, staff.cookie)).status, 200);
  assert.equal((await request(`/hotel/rooms/${room.body.room.id}/housekeeping`, 'PATCH', { housekeeping_status: 'clean' }, staff.cookie)).status, 200);
  assert.equal((await request(`/hotel/rooms/${room.body.room.id}/housekeeping`, 'PATCH', { housekeeping_status: 'inspected', housekeeping_notes: 'Turnover complete.' }, staff.cookie)).status, 200);
  const repairEnd=(await pool.query('SELECT ($1::date+1)::text AS day',[today.distant])).rows[0].day;
  const scheduledRepair=await request(`/hotel/rooms/${room.body.room.id}/maintenance`,'POST',{issue:'Scheduled inspection',starts_on:today.distant,ends_on:repairEnd},staff.cookie);
  assert.equal(scheduledRepair.status,201,JSON.stringify(scheduledRepair.body));
  assert.equal(await roomAvailable(pool,room.body.room.id,today.distant,repairEnd),false);
  assert.equal((await request(`/hotel/maintenance/${scheduledRepair.body.incident.id}`,'PATCH',{status:'resolved'},staff.cookie)).status,200);
  assert.equal(await roomAvailable(pool,room.body.room.id,today.distant,repairEnd),true);
  const assistedDates=(await pool.query("SELECT (CURRENT_DATE+180)::text AS arrival,(CURRENT_DATE+181)::text AS departure")).rows[0];
  const assistedBenefit={kind:'senior',eligible_count:1,external_reference:`POS-ROOM-${suffix}`,
    tax_amount:0,service_fee_amount:0,discount_amount:20,vat_exempt_amount:0};
  const assisted=await request('/hotel/reservations','POST',{...hotelData,room_id:room.body.room.id,
    check_in:assistedDates.arrival,check_out:assistedDates.departure,walk_in:true,
    walk_in_payment:{kind:'full',method:'cash'},benefit:assistedBenefit},staff.cookie);
  assert.equal(assisted.status,201,JSON.stringify(assisted.body));
  reservationIds.push(assisted.body.reservation.id);
  assert.equal(Number(assisted.body.reservation.total_amount),80);
  assert.equal(Number((await pool.query('SELECT amount FROM payments WHERE reservation_id=$1',[assisted.body.reservation.id])).rows[0].amount),80);
  assert.equal((await request(`/reservations/${assisted.body.reservation.id}`,'GET',undefined,staff.cookie)).body.reservation.benefit.source,'external_pos');
  const detail = (await request(`/reservations/${booking.id}`, 'GET', undefined, owner.cookie)).body;
  const events = detail.history.map((entry: {new_status:string}) => entry.new_status);
  assert.equal(events[0], 'pending');
  assert.deepEqual(events.slice(1, 3).sort(), ['confirmed', 'payment_received']);
  assert.deepEqual(events.slice(3), [
    'room_assigned', 'checked_in', 'late_checkout_requested',
    'late_checkout_approved', 'payment_recorded', 'checked_out',
  ]);
  assert.equal(detail.reservation.status, 'checked_out');
  const refund = { amount: 50, reason: 'Test partial refund' };
  assert.equal((await request(`/reservations/${booking.id}/refund-tickets`, 'POST', refund, owner.cookie)).status, 403);
  const firstTicket = await request(`/reservations/${booking.id}/refund-tickets`, 'POST', refund, staff.cookie);
  assert.equal(firstTicket.status, 201);
  const competing = await Promise.all([
    request(`/reservations/${booking.id}/refund-tickets`, 'POST', { amount: 100, reason: 'Concurrent refund A' }, staff.cookie),
    request(`/reservations/${booking.id}/refund-tickets`, 'POST', { amount: 100, reason: 'Concurrent refund B' }, staff.cookie),
  ]);
  assert.deepEqual(competing.map((r) => r.status).sort(), [201, 409]);
  const ticket = firstTicket;
  assert.equal((await request(`/refund-tickets/${ticket.body.ticket.id}`, 'PATCH', { status: 'processing' }, staff.cookie)).status, 200);
  assert.equal((await request(`/refund-tickets/${ticket.body.ticket.id}`, 'PATCH', { status: 'completed' }, staff.cookie)).status, 400);
  assert.equal((await request(`/refund-tickets/${ticket.body.ticket.id}`, 'PATCH', { status: 'completed', external_reference: `BANK-${suffix}` }, staff.cookie)).status, 200);
  const nextTicket = await request(`/reservations/${booking.id}/refund-tickets`, 'POST', { amount: 10, reason: 'Guest requested an adjustment.' }, staff.cookie);
  assert.equal(nextTicket.status, 201);
  assert.equal((await request(`/reservations/${booking.id}/refund-tickets`, 'POST', { amount: 100, reason: 'Exceeds collected balance.' }, staff.cookie)).status, 409);
  const laterCatalog=await request('/hotel/rooms?check_in='+today.tomorrow+'&check_out='+today.later+'&guests=2');
  const laterQuote=laterCatalog.body.rooms.find((r:{id:string})=>r.id===hotelData.room_type_id).quote;
  const adjacent = await request(
    '/hotel/reservations',
    'POST',
    { ...hotelData, quote_key:laterQuote.key, check_in: today.tomorrow, check_out: today.later },
    owner.cookie,
  );
  assert.equal(adjacent.status, 201);
  reservationIds.push(adjacent.body.reservation.id);
  assert.equal(adjacent.body.reservation.status, 'pending');
  assert.equal(
    (
      await request(`/reservations/${adjacent.body.reservation.id}/edit`, 'PATCH', {
        contact_name: 'Edited Guest',
        contact_email: contact.contact_email,
        contact_phone: contact.contact_phone,
        special_requests: 'Updated front desk note',
        guest_count: 2,
        room_id: room.body.room.id,
      }, staff.cookie)
    ).status,
    200,
  );
  assert.equal(
    (
      await request(
        `/reservations/${adjacent.body.reservation.id}/status`,
        'PATCH',
        { status: 'cancelled', reason: 'Test cleanup' },
        staff.cookie,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await request(
        '/hotel/reservations',
        'POST',
        { ...hotelData, walk_in: true, guarantee_reason:'Desk guarantee', check_in: today.tomorrow, check_out: today.later },
        owner.cookie,
      )
    ).status,
    403,
  );
  await markPaymentSessionPaid(adjacent.body.reservation.reservation_reference,{paymentId:'LATE-'+suffix});
  await markPaymentSessionPaid(adjacent.body.reservation.reservation_reference,{paymentId:'LATE-'+suffix});
  const released=(await request('/reservations/'+adjacent.body.reservation.id,'GET',undefined,owner.cookie)).body;
  assert.equal(released.reservation.status,'cancelled');
  assert.equal(released.refund_tickets.length,1);
  assert.equal(Number(released.refund_tickets[0].requested_amount),laterQuote.deposit);
  const staffRefunds=await request('/refund-tickets','GET',undefined,staff.cookie);
  assert.equal(staffRefunds.status,200);
  assert.ok(staffRefunds.body.refund_tickets.some((ticket:{id:string;status:string})=>ticket.id===released.refund_tickets[0].id&&ticket.status==='requested'));
  const restaurantRefunds=await request('/refund-tickets','GET',undefined,restStaff.cookie);
  assert.equal(restaurantRefunds.status,200);
  assert.ok(!restaurantRefunds.body.refund_tickets.some((ticket:{id:string})=>ticket.id===released.refund_tickets[0].id));
  assert.equal((await request('/refund-tickets','GET',undefined,owner.cookie)).status,403);
  const walkIn = await request(
    '/hotel/reservations',
    'POST',
    { ...hotelData, walk_in: true, check_in: today.tomorrow, check_out: today.later },
    staff.cookie,
  );
  assert.equal(walkIn.status, 400, 'an unpaid walk-in cannot be confirmed');
  const paidWalkIn = await request(
    '/hotel/reservations',
    'POST',
    { ...hotelData, walk_in: true, walk_in_payment:{kind:'deposit',method:'cash'}, check_in: today.tomorrow, check_out: today.later },
    staff.cookie,
  );
  assert.equal(paidWalkIn.status, 201);
  reservationIds.push(paidWalkIn.body.reservation.id);
  assert.equal(paidWalkIn.body.reservation.status, 'confirmed');
  assert.equal(paidWalkIn.body.reservation.user_id, null);
  assert.equal(paidWalkIn.body.reservation.created_by, staff.body.user.id);
  assert.equal(paidWalkIn.body.reservation.booking_source, 'walk_in');
  const walkInPayment=(await pool.query('SELECT amount FROM payments WHERE reservation_id=$1',[paidWalkIn.body.reservation.id])).rows[0];
  assert.equal(Number(walkInPayment.amount),Number(paidWalkIn.body.reservation.deposit_amount));
  const walkInDetail = await request(`/reservations/${paidWalkIn.body.reservation.id}`, 'GET', undefined, staff.cookie);
  assert.equal(walkInDetail.status, 200);
  assert.equal(walkInDetail.body.history[0].new_status, 'confirmed');
  const settings = (await request('/restaurant/settings')).body.settings;
  const tables = await request('/restaurant/tables', 'GET', undefined, restStaff.cookie);
  assert.equal(tables.status, 200);
  assert.ok(tables.body.tables.some((table: { active: boolean }) => table.active));
  const addedTable = await request('/restaurant/tables', 'POST', { name: `TEST-${suffix}`, shape: 'square', capacity: 2, active: true }, restStaff.cookie);
  assert.equal(addedTable.status, 201);
  tableIds.push(addedTable.body.table.id);
  assert.equal((await request(`/restaurant/tables/${addedTable.body.table.id}`, 'PATCH', { name: `TEST-${suffix}`, shape: 'square', capacity: 2, active: false }, restStaff.cookie)).status, 200);
  // A hotel-desk staff member cannot manage restaurant reservations.
  assert.equal((await request('/restaurant/tables', 'POST', { name: `X-${suffix}`, shape: 'square', capacity: 2, active: true }, staff.cookie)).status, 403);
  const party = 2;
  const availability = await request(`/restaurant/availability?date=${today.distant}&guests=2`);
  assert.equal(availability.body.slots[0].tables.length,0,'guest availability must not expose physical table assignments');
  const tableId = tables.body.tables.find(
    (table: { name: string }) => table.name === 'T01',
  ).id;
  const dine = {
    ...contact,
    reservation_date: today.distant,
    start_time: settings.opening_time.slice(0, 5),
    guest_count: party,
    table_id: tableId,
  };
  const dining = await Promise.all(
    Array.from({ length: 2 }, () => request('/restaurant/reservations', 'POST', dine, owner.cookie)),
  );
  for (const result of dining) if (result.status === 201) reservationIds.push(result.body.reservation.id);
  assert.equal(dining.filter((r) => r.status === 201).length, 2,'two separate tables may accept the same service time');
  assert.equal(dining.filter((r) => r.status === 409).length, 0);
  const first = dining.find((r) => r.status === 201)!.body.reservation;
  assert.equal(first.status, 'confirmed');
  assert.equal(first.hold_expires_at, null);
  const guestDiningDetail=await request(`/reservations/${first.id}`,'GET',undefined,owner.cookie);
  assert.equal(guestDiningDetail.body.reservation.restaurant.table_name,null,'provisional seating stays hidden from guests');
  assert.equal(guestDiningDetail.body.reservation.restaurant.table_assignment_status,'provisional');
  const firstTableId=(await pool.query('SELECT table_id FROM restaurant_reservations WHERE reservation_id=$1',[first.id])).rows[0].table_id;
  assert.equal((await request(`/restaurant/reservations/${first.id}/table-assignment`,'PATCH',{table_id:firstTableId,note:'Pre-service seating plan'},restStaff.cookie)).status,200);
  assert.equal(
    (await request(`/reservations/${first.id}/status`, 'PATCH', { status: 'confirmed' }, owner.cookie))
      .status,
    409,
  );
  // The hotel desk cannot see or touch restaurant reservations.
  assert.equal(
    (await request(`/reservations/${first.id}`, 'GET', undefined, staff.cookie)).status,
    404,
  );
  assert.equal(
    (await request(`/reservations/${first.id}/status`, 'PATCH', { status: 'confirmed' }, staff.cookie))
      .status,
    404,
  );
  assert.equal(
    (await request(`/reservations/${first.id}/status`, 'PATCH', { status: 'confirmed' }, restStaff.cookie))
      .status,
    409,
  );
  assert.equal(
    (await request(`/reservations/${first.id}/status`, 'PATCH', { status: 'arrived' }, restStaff.cookie)).status,
    400,
  );
  await pool.query(
    'UPDATE restaurant_reservations SET reservation_date=CURRENT_DATE WHERE reservation_id=$1',
    [first.id],
  );
  for (const status of ['arrived', 'seated']) {
    const transition = await request(`/reservations/${first.id}/status`, 'PATCH', { status }, restStaff.cookie);
    assert.equal(transition.status, 200, `${status}: ${JSON.stringify(transition.body)}`);
  }
  const diningCheck = await request(`/reservations/${first.id}/dining-check`, 'POST', { subtotal: 100, external_reference:'POS-'+suffix, note: 'Table check 14.' }, restStaff.cookie);
  assert.equal(diningCheck.status, 200, `create dining check: ${JSON.stringify(diningCheck.body)}`);
  assert.equal(Math.round(Number(diningCheck.body.check.total) * 100), Math.round(100 * (1 + Number(settings.tax_rate) / 100 + Number(settings.service_fee_rate) / 100) * 100));
  assert.equal((await request(`/reservations/${first.id}/payments`, 'POST', { amount: Number(diningCheck.body.check.total), payment_method: 'cash', transaction_reference: `DINPAY-${suffix}` }, restStaff.cookie)).status, 201);
  assert.equal((await request(`/reservations/${first.id}/status`, 'PATCH', { status: 'completed' }, restStaff.cookie)).status, 200);
  assert.equal((await request(`/reservations/${first.id}/invoice`, 'GET', undefined, owner.cookie)).body.invoice.status, 'paid');
  assert.equal((await request(`/reservations/${first.id}/dining-check`, 'POST', { subtotal: 10, external_reference:'POS-'+suffix }, restStaff.cookie)).status, 409);
  const diningRefund = await request(`/reservations/${first.id}/refund-tickets`, 'POST', { amount: 5, reason: 'Dining service adjustment.' }, restStaff.cookie);
  assert.equal(diningRefund.status, 201);
  assert.equal((await request(`/refund-tickets/${diningRefund.body.ticket.id}`, 'PATCH', { status: 'completed', external_reference: `DIN-REF-${suffix}` }, restStaff.cookie)).status, 200);
  // Reservations run for the configured duration and cannot overlap on one table.
  const opening = minutes(settings.opening_time);
  const duration = Number(settings.reservation_duration_minutes);
  const firstSlot = await request(
    '/restaurant/reservations',
    'POST',
    { ...dine, start_time: clock(opening) },
    owner.cookie,
  );
  assert.equal(firstSlot.status, 201);
  reservationIds.push(firstSlot.body.reservation.id);
  const posBenefit={kind:'senior',eligible_count:1,tax_amount:0,service_fee_amount:0,discount_amount:20,vat_exempt_amount:12};
  assert.equal((await request(`/reservations/${firstSlot.body.reservation.id}/dining-check`,'POST',
    {subtotal:100,external_reference:`POS-BEN-${suffix}`,benefit:{...posBenefit,eligible_count:3}},restStaff.cookie)).status,400);
  const benefitCheck=await request(`/reservations/${firstSlot.body.reservation.id}/dining-check`,'POST',
    {subtotal:100,external_reference:`POS-BEN-${suffix}`,benefit:posBenefit},restStaff.cookie);
  assert.equal(benefitCheck.status,200,JSON.stringify(benefitCheck.body));
  assert.equal(Number(benefitCheck.body.check.total),80);
  const benefitRecord=(await request(`/reservations/${firstSlot.body.reservation.id}`,'GET',undefined,owner.cookie)).body.reservation.benefit;
  assert.equal(benefitRecord.discount_amount,20);
  assert.equal(benefitRecord.source,'external_pos');
  const overlappingDine=await request('/restaurant/reservations','POST',{...dine,start_time:clock(opening+duration-30)},owner.cookie);
  assert.equal(overlappingDine.status,201,'an overlapping service can accept another party when a separate table is available');
  reservationIds.push(overlappingDine.body.reservation.id);
  const firstSlotTable=(await pool.query('SELECT table_id FROM restaurant_reservations WHERE reservation_id=$1',[firstSlot.body.reservation.id])).rows[0].table_id;
  assert.equal((await request(`/restaurant/reservations/${overlappingDine.body.reservation.id}/table-assignment`,'PATCH',{table_id:firstSlotTable},restStaff.cookie)).status,409,'the same physical table cannot be assigned across overlapping service windows');
  // A booking that starts exactly when the previous one ends is allowed.
  const adjacentDine = await request(
    '/restaurant/reservations',
    'POST',
    { ...dine, start_time: clock(opening + duration) },
    owner.cookie,
  );
  assert.equal(adjacentDine.status, 201);
  reservationIds.push(adjacentDine.body.reservation.id);
  const expectedPeak=[[0,duration],[0,duration],[duration-30,duration*2-30],[duration,duration*2]].filter(([start,end])=>start!<90&&end!>60).length*party;
  assert.equal(await peakOccupancy(pool, today.distant, clock(opening + 60), clock(opening + 90)), expectedPeak);
  assert.equal(
    await peakOccupancy(pool, today.distant, clock(opening + duration * 2), clock(opening + duration * 2 + 30)),
    0,
  );
  // A cancelled reservation no longer blocks its table.
  assert.equal(
    (
      await request(
        `/reservations/${firstSlot.body.reservation.id}/status`,
        'PATCH',
        { status: 'cancelled', reason: 'Release the table for the availability test.' },
        restStaff.cookie,
      )
    ).status,
    200,
  );
  const reopened = await request(
    '/restaurant/reservations',
    'POST',
    { ...dine, start_time: clock(opening) },
    owner.cookie,
  );
  assert.equal(reopened.status, 201);
  reservationIds.push(reopened.body.reservation.id);
  const assigned = await request(
    '/restaurant/reservations',
    'POST',
    { ...dine, start_time: clock(opening + duration * 2), table_id: undefined },
    owner.cookie,
  );
  assert.equal(assigned.status, 201);
  reservationIds.push(assigned.body.reservation.id);
  const assignedDetail = await request(
    `/reservations/${assigned.body.reservation.id}`,
    'GET',
    undefined,
    owner.cookie,
  );
  assert.equal(assignedDetail.body.reservation.restaurant.table_name, null,'guests see no physical table before staff confirmation');
  assert.equal(assignedDetail.body.reservation.restaurant.table_assignment_status,'provisional');
  const notices = await request('/notifications', 'GET', undefined, owner.cookie);
  assert.ok(notices.body.notifications.length >= 10);
  assert.equal((await request('/notifications/read', 'PATCH', {}, owner.cookie)).status, 200);
  assert.equal(
    (await request('/notifications', 'GET', undefined, owner.cookie)).body.notifications.every(
      (n: { is_read: boolean }) => n.is_read,
    ),
    true,
  );
  const csrf = await fetch(base + '/auth/logout', {
    method: 'POST',
    headers: { Origin: 'https://untrusted.example', cookie: owner.cookie },
  });
  assert.equal(csrf.status, 403);
  assert.equal((await request('/auth/logout', 'POST', {}, owner.cookie)).status, 200);
  assert.equal((await request('/reservations', 'GET', undefined, owner.cookie)).status, 401);
  const settingsPayload = {
    max_capacity: settings.max_capacity,
    max_guest_per_booking: settings.max_guest_per_booking,
    opening_time: settings.opening_time.slice(0, 5),
    closing_time: settings.closing_time.slice(0, 5),
    reservation_duration_minutes: Number(settings.reservation_duration_minutes),
    tax_rate: Number(settings.tax_rate),
    service_fee_rate: Number(settings.service_fee_rate),
    dining_reminder_hours:Number(settings.dining_reminder_hours),
  };
  assert.equal((await request('/restaurant/settings', 'PUT', settingsPayload, other.cookie)).status, 403);
  assert.equal((await request('/restaurant/settings', 'PUT', settingsPayload, staff.cookie)).status, 403);
  assert.equal((await request('/restaurant/settings', 'PUT', settingsPayload, restStaff.cookie)).status, 200);
  await pool.query("UPDATE users SET role='admin' WHERE id=$1", [staff.body.user.id]);
  const operationsReport=await request(`/admin/reports?from=${today.today}&to=${today.today}`,'GET',undefined,staff.cookie);
  assert.equal(operationsReport.status,200,`admin operations report: ${JSON.stringify(operationsReport.body)}`);
  assert.ok(Array.isArray(operationsReport.body.room_categories));
  assert.ok(operationsReport.body.dining_operations);
  assert.ok(operationsReport.body.late_checkout);
  const invitation = await request('/users/invitations', 'POST', {
    first_name: 'New', last_name: 'Colleague', email: `invite-${suffix}@example.com`,
    phone_number: '+63 917 123 4567', role: 'restaurant_staff',
  }, staff.cookie);
  assert.equal(invitation.status, 201, `invite staff: ${JSON.stringify(invitation.body)}`);
  userIds.push(invitation.body.user.id);
  assert.equal((await pool.query('SELECT email_verified_at IS NOT NULL AS verified FROM users WHERE id=$1', [invitation.body.user.id])).rows[0].verified, true);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM email_outbox WHERE recipient=$1', [`invite-${suffix}@example.com`])).rows[0].count, 1);
  const users = await request('/users', 'GET', undefined, staff.cookie);
  assert.equal(users.status, 200);
  assert.equal(
    users.body.users.some((u: Record<string, unknown>) => 'password_hash' in u),
    false,
  );
  assert.equal(
    (await request(`/users/${staff.body.user.id}/role`, 'PATCH', { role: 'customer' }, staff.cookie)).status,
    400,
  );
  assert.equal(
    (await request(`/users/${other.body.user.id}/role`, 'PATCH', { role: 'hotel_staff' }, staff.cookie)).status,
    200,
  );
  assert.equal((await request(`/users/${other.body.user.id}/active`, 'PATCH', { is_active: false }, staff.cookie)).status, 200);
  assert.equal((await request('/auth/me', 'GET', undefined, other.cookie)).body.user, null);
  assert.equal((await request('/auth/login', 'POST', { email: other.body.user.email, password: 'Integration123!' })).status, 403);
  assert.equal((await request(`/users/${other.body.user.id}/active`, 'PATCH', { is_active: true }, staff.cookie)).status, 200);
  assert.equal((await request('/reservations', 'GET', undefined, other.cookie)).status, 401);
});
