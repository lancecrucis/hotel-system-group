import { pool } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { hashPassword } from '../src/modules/account-management/services/password.js';
if (env.NODE_ENV === 'production') throw new Error('Demo seeding is disabled in production.');
const c = await pool.connect();
try {
  await c.query('BEGIN');
  await c.query('SELECT pg_advisory_xact_lock(987322)');
  await c.query(`DELETE FROM rooms WHERE room_number='204' AND NOT EXISTS (SELECT 1 FROM hotel_reservations WHERE room_id=rooms.id)`);
  await c.query(`UPDATE rooms SET status='inactive' WHERE room_number='204'`);
  await c.query(`UPDATE rooms SET status='inactive' WHERE room_number='E54' OR room_type ILIKE 'Assistant Suite%'`);
  await c.query(`UPDATE room_types SET is_active=false WHERE name ILIKE 'Assistant Suite%'`);
  const password = await hashPassword('Prototype123!');
  const accounts = [
    ['admin', 'Victoria', 'Santos', 'admin@laillustrada.test', '+639171210101'],
    ['hotel_staff', 'Miguel', 'Reyes', 'hotel@laillustrada.test', '+639171210102'],
    ['restaurant_staff', 'Bianca', 'Navarro', 'restaurant@laillustrada.test', '+639171210103'],
    ['customer', 'Lance', 'Crucis', 'lance.crucis@laillustrada.test', '+639171210111'],
    ['customer', 'Redgie', 'Blanco', 'redgie.blanco@laillustrada.test', '+639171210112'],
    ['customer', 'Kath', 'Batioco', 'kath.batioco@laillustrada.test', '+639171210113'],
    ['customer', 'Jose', 'Velasques', 'jose.velasques@laillustrada.test', '+639171210114'],
    ['customer', 'Andy', 'Anciro', 'andy.anciro@laillustrada.test', '+639171210115'],
    ['customer', 'Jesus', 'Cruz', 'jesus.cruz@laillustrada.test', '+639171210116'],
  ] as const;
  for (const [role, first, last, email, phone] of accounts) {
    await c.query(
      `INSERT INTO users(role,first_name,last_name,email,password_hash,phone_number,email_verified_at) VALUES($1,$2,$3,$4,$5,$6,now()) ON CONFLICT(email) DO NOTHING`,
      [role, first, last, email, password, phone],
    );
  }
  await c.query(
    'UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()) WHERE email = ANY($1::text[])',
    [accounts.map(([, , , email]) => email)],
  );
  const rooms = [
    [
      '101',
      'Standard Queen',
      3200,
      2,
      'Queen',
      1,
      'A comfortable room for a short stay.',
      'Courtyard view',
      false,
    ],
    [
      '102',
      'Standard Twin',
      3200,
      2,
      'Single',
      2,
      'Two separate beds and a practical workspace.',
      'Work desk',
      false,
    ],
    [
      '103',
      'Standard Queen',
      3200,
      2,
      'Queen',
      1,
      'A quiet room close to the lobby.',
      'Accessible shower',
      false,
    ],
    [
      '104',
      'Garden Queen',
      3600,
      2,
      'Queen',
      1,
      'A bright queen room overlooking the courtyard garden.',
      'Garden view, reading chair',
      false,
    ],
    [
      '201',
      'Deluxe King',
      4500,
      2,
      'King',
      1,
      'Extra space with a seating area and natural light.',
      'Balcony, coffee maker',
      true,
    ],
    [
      '203',
      'Balcony King',
      5200,
      2,
      'King',
      1,
      'A corner room with a private balcony and morning light.',
      'Private balcony, coffee maker',
      true,
    ],
    [
      '202',
      'Deluxe Twin',
      4500,
      3,
      'Double',
      2,
      'A generous room for friends or a small family.',
      'Balcony, coffee maker',
      true,
    ],
    [
      '301',
      'Family Suite',
      6500,
      4,
      'Queen',
      2,
      'A separate lounge and space for the whole family.',
      'Living area, kitchenette',
      true,
    ],
    [
      '303',
      'Junior Suite',
      7200,
      3,
      'Queen',
      1,
      'A separate sitting nook makes longer stays feel easy.',
      'Living area, soaking tub',
      true,
    ],
    [
      '302',
      'Family Suite',
      6500,
      4,
      'Queen',
      2,
      'A spacious suite for a relaxed family stay.',
      'Living area, kitchenette',
      true,
    ],
    [
      '401',
      'Executive Suite',
      8500,
      2,
      'King',
      1,
      'Our largest suite with a private lounge.',
      'Terrace, bathtub, living area',
      true,
    ],
    [
      '402',
      'Family Room',
      9800,
      6,
      'Queen',
      3,
      'A bright three-bed room with space for six guests to relax together.',
      'Balcony, lounge seating, garden view',
      true,
    ],
    [
      '403',
      'Blue Triple Suite',
      10500,
      5,
      'Queen',
      3,
      'A spacious blue-toned three-bed suite for a group of five.',
      'Balcony, lounge seating, garden view',
      true,
    ],
    [
      '404',
      'Navy Family Room',
      10800,
      5,
      'Queen',
      3,
      'A modern navy-accented room with three beds and a shared sitting area.',
      'Lounge seating, garden view',
      true,
    ],
  ];
  for (const [, type, price, capacity, bed, count, description, amenities, breakfast] of rooms) {
    await c.query(
      `INSERT INTO room_types(name,description,public_rate,capacity,bed_type,bed_count,breakfast_included,special_amenities)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(name) DO NOTHING`,
      [type, description, price, capacity, bed, count, breakfast, amenities],
    );
  }
  for (const [number, type, price, capacity, bed, count, description, amenities, breakfast] of rooms) {
    await c.query(
      `INSERT INTO rooms(room_number,room_type,price_per_night,capacity,bed_type,bed_count,description,special_amenities,breakfast_included,room_type_id)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,(SELECT id FROM room_types WHERE name=$2::varchar)) ON CONFLICT(room_number) DO NOTHING`,
      [number, type, price, capacity, bed, count, description, amenities, breakfast],
    );
  }
  await c.query(
    `UPDATE rooms SET image_url='/images/rooms/family-room-402.png' WHERE room_number='402'`,
  );
  for (const [imageUrl, displayOrder, isPrimary] of [
    ['/images/rooms/family-room-402.png', 0, true],
    ['/images/rooms/family-room-402-sage.png', 1, false],
  ] as const) {
    await c.query(
      `INSERT INTO room_images(room_id,image_url,is_primary,display_order)
       SELECT id,$1,$2,$3 FROM rooms WHERE room_number='402'
       AND NOT EXISTS (SELECT 1 FROM room_images WHERE room_id=rooms.id AND image_url=$1)`,
      [imageUrl, isPrimary, displayOrder],
    );
  }
  for (const [roomNumber, primaryImage, alternateImage] of [
    ['403', '/images/rooms/blue-triple-suite-403.png', '/images/rooms/navy-family-room-404.png'],
    ['404', '/images/rooms/navy-family-room-404.png', '/images/rooms/blue-triple-suite-403.png'],
  ] as const) {
    await c.query(`UPDATE rooms SET image_url=$1 WHERE room_number=$2`, [primaryImage, roomNumber]);
    for (const [imageUrl, displayOrder, isPrimary] of [
      [primaryImage, 0, true],
      [alternateImage, 1, false],
    ] as const) {
      await c.query(
        `INSERT INTO room_images(room_id,image_url,is_primary,display_order)
         SELECT id,$1,$2,$3 FROM rooms WHERE room_number=$4
         AND NOT EXISTS (SELECT 1 FROM room_images WHERE room_id=rooms.id AND image_url=$1)`,
        [imageUrl, isPrimary, displayOrder, roomNumber],
      );
    }
  }
  for (const [roomNumber, imageUrl] of [
    ['201', '/images/rooms/deluxe-king-gallery.png'],
    ['301', '/images/rooms/family-suite-gallery.png'],
    ['302', '/images/rooms/family-suite-gallery.png'],
    ['402', '/images/rooms/family-room-gallery.png'],
    ['403', '/images/rooms/blue-triple-suite-gallery.png'],
    ['404', '/images/rooms/navy-family-room-gallery.png'],
  ] as const) {
    await c.query(
      `INSERT INTO room_images(room_id,image_url,is_primary,display_order)
       SELECT id,$1,false,2 FROM rooms WHERE room_number=$2
       AND NOT EXISTS (SELECT 1 FROM room_images WHERE room_id=rooms.id AND image_url=$1)`,
      [imageUrl, roomNumber],
    );
  }
  await c.query(`UPDATE rooms SET status='inactive' WHERE room_type='Garden Queen'`);
  await c.query(`UPDATE room_types SET is_active=false WHERE name='Garden Queen'`);
  await c.query(`UPDATE rooms SET status='inactive' WHERE room_type = ANY($1::text[])`, [['Junior Suite', 'Balcony King']]);
  await c.query(`UPDATE room_types SET is_active=false WHERE name = ANY($1::text[])`, [['Junior Suite', 'Balcony King']]);
  await c.query(
    `UPDATE rooms SET status='available' WHERE room_type = ANY($1::text[]) AND status='inactive'`,
    [['Deluxe Twin', 'Family Suite', 'Family Room', 'Blue Triple Suite', 'Navy Family Room']],
  );
  await c.query(
    `UPDATE room_types SET is_active=true WHERE name = ANY($1::text[])`,
    [['Deluxe Twin', 'Family Suite', 'Family Room', 'Blue Triple Suite', 'Navy Family Room']],
  );
  await c.query(`UPDATE rooms SET status='available' WHERE room_number='202'`);
  const sampleRatings = [
    ['101', 'Mia Ramos', 5, 'Comfortable room and a lovely stay.'],
    ['101', 'Daniel Cruz', 4, 'Clean, quiet, and great value.'],
    ['101', 'Lara Santos', 5, 'Warm service and a very comfortable bed.'],
    ['102', 'Paolo Mendoza', 5, 'The twin beds were perfect for our trip.'],
    ['102', 'Nina Torres', 4, 'Neat room with everything we needed.'],
    ['103', 'Bea Lopez', 5, 'Peaceful room and helpful staff.'],
    ['104', 'Ella Mercado', 5, 'Lovely garden view and a restful night.'],
    ['104', 'Noah Perez', 4, 'Bright room with a comfortable reading corner.'],
    ['201', 'Marco Dela Cruz', 5, 'Spacious room with a beautiful balcony.'],
    ['201', 'Iris Garcia', 4, 'Lovely stay; breakfast was a nice bonus.'],
    ['203', 'Rina Castillo', 5, 'The balcony and morning light were wonderful.'],
    ['203', 'Adam Javier', 4, 'A quiet corner room with a very comfortable bed.'],
    ['202', 'Samuel Pineda', 5, 'Plenty of room and a relaxing view.'],
    ['301', 'Jules Aquino', 5, 'The family had lots of space to unwind.'],
    ['302', 'Celine Villanueva', 4, 'Bright, spacious, and comfortable.'],
    ['303', 'Tess Rivera', 5, 'The sitting area made the suite feel special.'],
    ['303', 'Owen Kim', 4, 'Spacious, quiet, and perfect for a longer stay.'],
    ['401', 'Theo Bautista', 5, 'A special stay with excellent amenities.'],
    ['401', 'Ana Flores', 5, 'Beautiful suite and attentive service.'],
  ] as const;
  for (const [roomNumber, reviewer, rating, review] of sampleRatings) {
    await c.query(
      `INSERT INTO room_ratings(room_id,reviewer_name,rating,review_text)
       SELECT id,$2,$3,$4 FROM rooms WHERE room_number=$1
       ON CONFLICT(room_id,reviewer_name,review_text) DO NOTHING`,
      [roomNumber, reviewer, rating, review],
    );
  }
  await c.query(
    "INSERT INTO restaurant_settings(id,max_capacity,opening_time,closing_time,max_guest_per_booking) VALUES(1,40,'08:00','22:00',12) ON CONFLICT(id) DO UPDATE SET max_guest_per_booking=12, max_capacity=40, updated_at=now()",
  );
  await c.query(
    `UPDATE dining_tables SET
       table_number = CASE WHEN table_number='' OR table_number IS NULL THEN ltrim(substring(name from 2),'0') ELSE table_number END,
       location_category = CASE
         WHEN name IN ('T01','T02','T03','T04') THEN 'west_wing'
         WHEN name IN ('T05','T06','T07','T08','T09') THEN 'east_wing'
         WHEN name IN ('T10','T11','T12') THEN 'terrace'
         ELSE location_category
       END
     WHERE table_number='' OR table_number IS NULL OR location_category IS DISTINCT FROM CASE
         WHEN name IN ('T01','T02','T03','T04') THEN 'west_wing'
         WHEN name IN ('T05','T06','T07','T08','T09') THEN 'east_wing'
         WHEN name IN ('T10','T11','T12') THEN 'terrace'
         ELSE location_category
       END`,
  );
  const accountRows = await c.query<{ id: string; email: string }>(
    'SELECT id,email FROM users WHERE email = ANY($1::text[])',
    [accounts.map(([, , , email]) => email)],
  );
  const userIds = new Map(accountRows.rows.map((row) => [row.email, row.id]));
  const hotelStaff = userIds.get('hotel@laillustrada.test')!;
  const restaurantStaff = userIds.get('restaurant@laillustrada.test')!;
  const dayMs = 86400000;
  const daysAgo = (n: number) => new Date(Date.now() - n * dayMs);

  const contacts = {
    lance: ['Lance Crucis', 'lance.crucis@laillustrada.test', '+639171210111'],
    redgie: ['Redgie Blanco', 'redgie.blanco@laillustrada.test', '+639171210112'],
    kath: ['Kath Batioco', 'kath.batioco@laillustrada.test', '+639171210113'],
    jose: ['Jose Velasques', 'jose.velasques@laillustrada.test', '+639171210114'],
    andy: ['Andy Anciro', 'andy.anciro@laillustrada.test', '+639171210115'],
    jesus: ['Jesus Cruz', 'jesus.cruz@laillustrada.test', '+639171210116'],
    maria: ['Maria Villanueva', 'maria.villanueva@laillustrada.test', '+639171210117'],
  } as const;
  type Person = keyof typeof contacts;
  type Stay = {
    ref: string; person: Person; status: string; room: string | null; roomType?: string;
    ci: number; co: number; guests: number; source: 'online' | 'phone' | 'walk_in' | 'staff';
    created: number; special: string; payment?: 'deposit' | 'total';
    refund?: 'requested' | 'processing' | 'completed'; refundReason?: string;
  };
  const stays: Stay[] = [
    { ref: 'H-1001', person: 'lance', status: 'checked_in', room: '201', ci: -1, co: 2, guests: 2, source: 'online', created: 7, special: 'Quiet room requested.', payment: 'deposit' },
    { ref: 'H-1002', person: 'redgie', status: 'confirmed', room: '101', ci: 1, co: 3, guests: 2, source: 'online', created: 5, special: 'Arrival after 6 PM.', payment: 'deposit' },
    { ref: 'H-1003', person: 'kath', status: 'confirmed', room: '302', ci: 3, co: 6, guests: 4, source: 'online', created: 4, special: 'Extra pillows requested.', payment: 'deposit' },
    { ref: 'H-1004', person: 'jose', status: 'checked_in', room: '103', ci: -4, co: -1, guests: 1, source: 'walk_in', created: 5, special: 'Guest has not checked out; front desk follow-up required.', payment: 'deposit' },
    { ref: 'H-1005', person: 'andy', status: 'checked_in', room: '401', ci: 0, co: 2, guests: 2, source: 'phone', created: 3, special: 'Airport arrival confirmed.', payment: 'total' },
    { ref: 'H-1006', person: 'jesus', status: 'checked_out', room: '102', ci: -9, co: -7, guests: 2, source: 'online', created: 14, special: '', payment: 'total' },
    { ref: 'H-1007', person: 'jesus', status: 'confirmed', room: '202', ci: 2, co: 5, guests: 3, source: 'online', created: 3, special: 'Twin beds requested.', payment: 'deposit' },
    { ref: 'H-1008', person: 'lance', status: 'confirmed', room: '501', ci: 7, co: 9, guests: 2, source: 'online', created: 2, special: '', payment: 'deposit' },
    { ref: 'H-1009', person: 'redgie', status: 'cancelled', room: '504', ci: 4, co: 6, guests: 4, source: 'online', created: 9, special: '', payment: 'deposit', refund: 'completed', refundReason: 'Guest cancelled before the refund cutoff.' },
    { ref: 'H-1010', person: 'kath', status: 'cancelled', room: '503', ci: 5, co: 7, guests: 4, source: 'online', created: 8, special: '', payment: 'deposit', refund: 'processing', refundReason: 'Guest requested a refund after cancelling.' },
    { ref: 'H-1011', person: 'andy', status: 'cancelled', room: '506', ci: 4, co: 6, guests: 5, source: 'phone', created: 6, special: '', payment: 'deposit', refund: 'requested', refundReason: 'Reservation cancelled due to a change in travel dates.' },
    { ref: 'H-1012', person: 'jose', status: 'expired', room: '505', ci: 1, co: 2, guests: 3, source: 'online', created: 3, special: '' },
    { ref: 'H-1013', person: 'jesus', status: 'no_show', room: '502', ci: -3, co: -1, guests: 2, source: 'phone', created: 6, special: 'Expected late arrival.', payment: 'deposit' },
    { ref: 'H-1014', person: 'maria', status: 'confirmed', room: null, roomType: 'Family Suite', ci: 2, co: 4, guests: 4, source: 'phone', created: 2, special: 'Assign a Family Suite before arrival.' },
    { ref: 'H-1015', person: 'lance', status: 'pending', room: '404', ci: 7, co: 9, guests: 4, source: 'online', created: 0, special: '' },
  ];

  for (const stay of stays) {
    const [name, email, phone] = contacts[stay.person];
    const userId = stay.source === 'online' ? userIds.get(email) ?? null : null;
    const room = stay.room
      ? (await c.query<{ id: string; room_type_id: string; price_per_night: string }>(
          'SELECT id,room_type_id,price_per_night FROM rooms WHERE room_number=$1', [stay.room],
        )).rows[0]
      : null;
    const category = room ? null
      : (await c.query<{ id: string; public_rate: string }>(
          'SELECT id,public_rate FROM room_types WHERE name=$1', [stay.roomType],
        )).rows[0];
    if (!room && !category) throw new Error(`Missing category for ${stay.ref}`);
    const rate = Number(room?.price_per_night ?? category!.public_rate);
    const nights = stay.co - stay.ci;
    const subtotal = rate * nights;
    const tax = Math.round(subtotal * 0.12 * 100) / 100;
    const service = Math.round(subtotal * 0.1 * 100) / 100;
    const total = Math.round((subtotal + tax + service) * 100) / 100;
    const deposit = Math.min(total, rate);
    const cancelledAt = stay.status === 'cancelled' ? daysAgo(1) : null;
    const hold = stay.status === 'pending' ? new Date(Date.now() + 2 * 3600000)
      : stay.status === 'expired' ? daysAgo(2) : null;
    const inserted = await c.query<{ id: string }>(
      `INSERT INTO reservations(user_id,created_by,booking_source,reservation_type,status,
        subtotal_amount,tax_amount,service_fee_amount,total_amount,deposit_amount,
        contact_name,contact_email,contact_phone,reservation_reference,hold_expires_at,
        cancelled_at,cancellation_reason,created_at)
       VALUES($1,$2,$3,'hotel',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       ON CONFLICT(reservation_reference) DO NOTHING RETURNING id`,
      [userId, userId ?? hotelStaff, stay.source, stay.status, subtotal, tax, service, total,
       deposit, name, email, phone, stay.ref, hold, cancelledAt,
       cancelledAt ? 'Guest cancelled before arrival.' : null, daysAgo(stay.created)],
    );
    if (!inserted.rowCount) continue;
    const id = inserted.rows[0].id;
    const checkedInAt = stay.status === 'checked_in' || stay.status === 'checked_out'
      ? daysAgo(Math.max(0, -stay.ci)) : null;
    const checkedOutAt = stay.status === 'checked_out' ? daysAgo(Math.max(0, -stay.co)) : null;
    await c.query(
      `INSERT INTO hotel_reservations(reservation_id,room_id,inventory_room_id,room_type_id,
         check_in,check_out,guest_count,price_per_night,special_requests,checked_in_at,checked_out_at)
       VALUES($1,$2,$2,$3,CURRENT_DATE+$4::int,CURRENT_DATE+$5::int,$6,$7,$8,$9,$10)`,
      [id, room?.id ?? null, room?.room_type_id ?? category!.id, stay.ci, stay.co, stay.guests,
       rate, stay.special, checkedInAt, checkedOutAt],
    );
    if (room) await c.query(
      `INSERT INTO hotel_room_assignments(reservation_id,room_id,assigned_by,reason,assigned_at,released_at)
       VALUES($1,$2,$3,'Room assigned at booking',$4,$5)`,
      [id, room.id, hotelStaff, daysAgo(stay.created),
       ['checked_out', 'cancelled', 'no_show', 'expired'].includes(stay.status)
         ? checkedOutAt ?? cancelledAt ?? daysAgo(1) : null],
    );
    const history: Array<[string | null, string, string]> = [[null, stay.status === 'pending' || stay.status === 'expired' ? 'pending' : 'confirmed', 'Reservation recorded.']];
    if (stay.status === 'checked_out') history.push(['confirmed', 'checked_in', 'Guest checked in at the front desk.']);
    if (stay.status !== 'pending' && stay.status !== 'confirmed') {
      history.push([stay.status === 'expired' ? 'pending' : stay.status === 'checked_out' ? 'checked_in' : 'confirmed', stay.status, stay.status === 'checked_in'
        ? 'Guest checked in at the front desk.'
        : stay.status === 'checked_out' ? 'Guest checked out.'
        : stay.status === 'cancelled' ? 'Guest cancelled the reservation.'
        : stay.status === 'no_show' ? 'Guest did not arrive.'
        : 'Payment hold expired.']);
    }
    for (const [previous, next, reason] of history) await c.query(
      'INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',
      [id, previous, next, reason, hotelStaff],
    );
    if (userId && ['confirmed', 'checked_in'].includes(stay.status)) await c.query(
      'INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)',
      [userId, id, 'Reservation update', `${stay.ref}: Your stay is ${stay.status.replace('_', ' ')}.`],
    );
    if (stay.payment) {
      const paid = stay.payment === 'total' ? total : deposit;
      const paymentRef = stay.ref.replace('H-', 'PAY-');
      const paidAt = daysAgo(Math.max(0, stay.created - 1));
      const payment = await c.query<{ id: string }>(
        `INSERT INTO payments(reservation_id,amount,payment_method,payment_status,transaction_reference,paid_at)
         VALUES($1,$2,$3,'completed',$4,$5) RETURNING id`,
        [id, paid, stay.source === 'online' ? 'external_card' : 'cash', paymentRef, paidAt],
      );
      if (stay.status === 'checked_out') await c.query(
        `INSERT INTO invoices(reservation_id,invoice_number,subtotal_amount,tax_amount,service_fee_amount,total_amount,status,paid_at)
         VALUES($1,$2,$3,$4,$5,$6,'paid',$7)`,
        [id, stay.ref.replace('H-', 'INV-'), subtotal, tax, service, total, checkedOutAt],
      );
      if (stay.refund) {
        const ticketRef = stay.ref.replace('H-', 'RFT-');
        const completed = stay.refund === 'completed';
        const processing = stay.refund === 'processing';
        const ticket = await c.query<{ id: string }>(
          `INSERT INTO refund_tickets(reservation_id,ticket_reference,requested_amount,refund_reason,
             status,requested_by,reviewed_by,external_reference,review_note,requested_at,
             processing_started_at,processed_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
          [id, ticketRef, paid, stay.refundReason, stay.refund, userId ?? hotelStaff,
           completed || processing ? hotelStaff : null, completed ? `BANK-${stay.ref.slice(2)}` : '',
           completed ? 'Return sent to the original payment method.' : processing ? 'Return initiated with the payment provider.' : '',
           daysAgo(1), completed || processing ? daysAgo(1) : null, completed ? daysAgo(0) : null],
        );
        await c.query(
          'INSERT INTO refund_ticket_allocations(ticket_id,payment_id,amount) VALUES($1,$2,$3)',
          [ticket.rows[0].id, payment.rows[0].id, paid],
        );
        if (completed) {
          await c.query(
            `INSERT INTO refunds(payment_id,refund_amount,refund_reason,refund_reference,processed_by,processed_at)
             VALUES($1,$2,$3,$4,$5,$6)`,
            [payment.rows[0].id, paid, stay.refundReason, `${ticketRef}-1`, hotelStaff, daysAgo(0)],
          );
          await c.query('UPDATE payments SET payment_status=$1 WHERE id=$2', ['refunded', payment.rows[0].id]);
        }
      }
    }
  }

  await c.query(
    `UPDATE rooms SET status='needs_preparation',housekeeping_status='dirty',
      housekeeping_notes='Awaiting cleaning after checkout from H-1006.',housekeeping_updated_at=now()
     WHERE room_number='102'`,
  );

  const dining = [
    { ref: 'D-2001', person: 'lance' as Person, status: 'confirmed', day: 1, start: '18:00', end: '20:00', guests: 2, table: 'T05', source: 'online', created: 3, special: 'Window table if available.' },
    { ref: 'D-2002', person: 'kath' as Person, status: 'confirmed', day: 2, start: '19:00', end: '21:00', guests: 4, table: 'T10', source: 'phone', created: 2, special: 'Birthday dinner.' },
    { ref: 'D-2003', person: 'redgie' as Person, status: 'completed', day: -2, start: '12:00', end: '14:00', guests: 3, table: 'T06', source: 'walk_in', created: 3, special: '' },
    { ref: 'D-2004', person: 'jose' as Person, status: 'cancelled', day: 1, start: '12:00', end: '14:00', guests: 2, table: 'T02', source: 'online', created: 4, special: '' },
  ] as const;
  for (const visit of dining) {
    const [name, email, phone] = contacts[visit.person];
    const userId = visit.source === 'online' ? userIds.get(email) ?? null : null;
    const inserted = await c.query<{ id: string }>(
      `INSERT INTO reservations(user_id,created_by,booking_source,reservation_type,status,
         total_amount,contact_name,contact_email,contact_phone,reservation_reference,
         cancelled_at,cancellation_reason,created_at)
       VALUES($1,$2,$3,'restaurant',$4,0,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT(reservation_reference) DO NOTHING RETURNING id`,
      [userId, userId ?? restaurantStaff, visit.source, visit.status, name, email, phone,
       visit.ref, visit.status === 'cancelled' ? daysAgo(1) : null,
       visit.status === 'cancelled' ? 'Guest cancelled before the visit.' : null, daysAgo(visit.created)],
    );
    if (!inserted.rowCount) continue;
    const id = inserted.rows[0].id;
    await c.query(
      `INSERT INTO restaurant_reservations(reservation_id,reservation_date,start_time,end_time,
         guest_count,special_requests,table_id,table_assignment_status,table_assigned_by,
         arrived_at,seated_at,completed_at)
       VALUES($1,CURRENT_DATE+$2::int,$3,$4,$5,$6,(SELECT id FROM dining_tables WHERE name=$7),
         'confirmed',$8,$9,$10,$11)`,
      [id, visit.day, visit.start, visit.end, visit.guests, visit.special, visit.table,
       restaurantStaff, visit.status === 'completed' ? daysAgo(2) : null,
       visit.status === 'completed' ? daysAgo(2) : null,
       visit.status === 'completed' ? daysAgo(2) : null],
    );
    await c.query(
      'INSERT INTO reservation_status_history(reservation_id,new_status,reason,changed_by) VALUES($1,$2,$3,$4)',
      [id, 'confirmed', 'Dining reservation recorded.', restaurantStaff],
    );
    if (visit.status !== 'confirmed') await c.query(
      'INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',
      [id, 'confirmed', visit.status, visit.status === 'cancelled' ? 'Guest cancelled the table.' : 'Dining visit completed.', restaurantStaff],
    );
  }
  // Tomorrow's dinner service is busy across all tables from 18:00 to 20:00.
  // D-2001 already occupies T05; these parties fill the remaining tables.
  const dinnerBookings = [
    ['D-2101', 'T01', 2, 'Sofia Ramirez', 'sofia.ramirez@laillustrada.test', '+639181220101'],
    ['D-2102', 'T02', 2, 'Paolo Mendoza', 'paolo.mendoza@laillustrada.test', '+639181220102'],
    ['D-2103', 'T03', 2, 'Isabella Garcia', 'isabella.garcia@laillustrada.test', '+639181220103'],
    ['D-2104', 'T04', 2, 'Daniel Cruz', 'daniel.cruz@laillustrada.test', '+639181220104'],
    ['D-2105', 'T06', 3, 'Celine Villanueva', 'celine.villanueva@laillustrada.test', '+639181220105'],
    ['D-2106', 'T07', 3, 'Marco Dela Cruz', 'marco.delacruz@laillustrada.test', '+639181220106'],
    ['D-2107', 'T08', 3, 'Ana Flores', 'ana.flores@laillustrada.test', '+639181220107'],
    ['D-2108', 'T09', 3, 'Rina Castillo', 'rina.castillo@laillustrada.test', '+639181220108'],
    ['D-2109', 'T10', 4, 'Victor Lim', 'victor.lim@laillustrada.test', '+639181220109'],
    ['D-2110', 'T11', 4, 'Mara Bautista', 'mara.bautista@laillustrada.test', '+639181220110'],
    ['D-2111', 'T12', 8, 'Teresa Aquino', 'teresa.aquino@laillustrada.test', '+639181220111'],
  ] as const;
  for (const [ref, table, guests, name, email, phone] of dinnerBookings) {
    const inserted = await c.query<{ id: string }>(
      `INSERT INTO reservations(created_by,booking_source,reservation_type,status,total_amount,
         contact_name,contact_email,contact_phone,reservation_reference,created_at)
       VALUES($1,'phone','restaurant','confirmed',0,$2,$3,$4,$5,now()-interval '2 days')
       ON CONFLICT(reservation_reference) DO NOTHING RETURNING id`,
      [restaurantStaff, name, email, phone, ref],
    );
    if (!inserted.rowCount) continue;
    await c.query(
      `INSERT INTO restaurant_reservations(reservation_id,reservation_date,start_time,end_time,
         guest_count,special_requests,table_id,table_assignment_status,table_assigned_by)
       VALUES($1,CURRENT_DATE+1,'18:00','20:00',$2,'',(SELECT id FROM dining_tables WHERE name=$3),
         'confirmed',$4)`,
      [inserted.rows[0].id, guests, table, restaurantStaff],
    );
    await c.query(
      `INSERT INTO reservation_status_history(reservation_id,new_status,reason,changed_by)
       VALUES($1,'confirmed','Dinner reservation confirmed by phone.',$2)`,
      [inserted.rows[0].id, restaurantStaff],
    );
  }
  await c.query('COMMIT');
  console.log('Reservation data ready. Accounts: admin@laillustrada.test, hotel@laillustrada.test, restaurant@laillustrada.test, lance.crucis@laillustrada.test — password: Prototype123!');
  console.log('Hotel references H-1001 through H-1015; dining references D-2001 through D-2004 and D-2101 through D-2111.');
} catch (error) {
  await c.query('ROLLBACK');
  throw error;
} finally {
  c.release();
  await pool.end();
}
