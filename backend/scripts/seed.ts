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
  const demoAccounts = [
    ['admin', 'Alex', 'admin@example.com'],
    ['hotel_staff', 'Sam', 'hotel@example.com'],
    ['restaurant_staff', 'Rita', 'restaurant@example.com'],
    ['customer', 'Jamie', 'guest@example.com'],
  ] as const;
  for (const [role, first, email] of demoAccounts) {
    await c.query(
      `INSERT INTO users(role,first_name,last_name,email,password_hash,phone_number,email_verified_at) VALUES($1,$2,'Demo',$3,$4,'+63 917 123 4567',now()) ON CONFLICT(email) DO NOTHING`,
      [role, first, email, password],
    );
  }
  await c.query(
    'UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()) WHERE email = ANY($1::text[])',
    [demoAccounts.map(([, , email]) => email)],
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
    ['101', 'Mia R.', 5, 'Comfortable room and a lovely stay.'],
    ['101', 'Daniel C.', 4, 'Clean, quiet, and great value.'],
    ['101', 'Lara S.', 5, 'Warm service and a very comfortable bed.'],
    ['102', 'Paolo M.', 5, 'The twin beds were perfect for our trip.'],
    ['102', 'Nina T.', 4, 'Neat room with everything we needed.'],
    ['103', 'Bea L.', 5, 'Peaceful room and helpful staff.'],
    ['104', 'Ella M.', 5, 'Lovely garden view and a restful night.'],
    ['104', 'Noah P.', 4, 'Bright room with a comfortable reading corner.'],
    ['201', 'Marco D.', 5, 'Spacious room with a beautiful balcony.'],
    ['201', 'Iris G.', 4, 'Lovely stay; breakfast was a nice bonus.'],
    ['203', 'Rina C.', 5, 'The balcony and morning light were wonderful.'],
    ['203', 'Adam J.', 4, 'A quiet corner room with a very comfortable bed.'],
    ['202', 'Sam P.', 5, 'Plenty of room and a relaxing view.'],
    ['301', 'Jules A.', 5, 'The family had lots of space to unwind.'],
    ['302', 'Celine V.', 4, 'Bright, spacious, and comfortable.'],
    ['303', 'Tess R.', 5, 'The sitting area made the suite feel special.'],
    ['303', 'Owen K.', 4, 'Spacious, quiet, and perfect for a longer stay.'],
    ['401', 'Theo B.', 5, 'A special stay with excellent amenities.'],
    ['401', 'Ana F.', 5, 'Beautiful suite and attentive service.'],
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
  const guest = (await c.query("SELECT id FROM users WHERE email='guest@example.com'")).rows[0].id;

  // Remove legacy synthetic crowd records when this idempotent seed is run on an older dev database.
  await c.query("DELETE FROM notifications WHERE reservation_id IN (SELECT id FROM reservations WHERE reservation_reference LIKE 'DEMO-CROWD-%')");
  await c.query("DELETE FROM restaurant_reservations WHERE reservation_id IN (SELECT id FROM reservations WHERE reservation_reference LIKE 'DEMO-CROWD-%')");
  await c.query("DELETE FROM reservations WHERE reservation_reference LIKE 'DEMO-CROWD-%'");
  for (const [type, ref] of [
    ['hotel', 'DEMO-HTL-001'],
    ['hotel', 'DEMO-HTL-002'],
    ['hotel', 'DEMO-HTL-003'],
    ['restaurant', 'DEMO-DIN-001'],
  ]) {
    const inserted = await c.query(
      `INSERT INTO reservations(user_id,reservation_type,status,total_amount,contact_name,contact_email,contact_phone,reservation_reference)
      VALUES($1,$2,'confirmed',$3,'Jamie Demo','guest@example.com','+63 917 123 4567',$4) ON CONFLICT(reservation_reference) DO NOTHING RETURNING id`,
      [guest, type, type === 'hotel' ? (ref === 'DEMO-HTL-002' ? 6400 : 9000) : 0, ref],
    );
    if (!inserted.rowCount) continue;
    const id = inserted.rows[0].id;
    if (type === 'hotel')
      await c.query(
        `INSERT INTO hotel_reservations(reservation_id,room_id,room_type_id,check_in,check_out,guest_count,price_per_night,special_requests)
      SELECT $1,id,room_type_id,CURRENT_DATE+1,CURRENT_DATE+3,2,CASE WHEN $2='103' THEN 3200 ELSE 4500 END,'A quiet room, please.' FROM rooms WHERE room_number=$2`,
        [id, ref === 'DEMO-HTL-002' ? '103' : ref === 'DEMO-HTL-003' ? '202' : '201'],
      );
    else
      await c.query(
        "INSERT INTO restaurant_reservations(reservation_id,reservation_date,start_time,end_time,guest_count,special_requests,table_id) VALUES($1,CURRENT_DATE+1,'18:00','19:00',4,'One vegetarian guest.',(SELECT id FROM dining_tables WHERE name='T05'))",
        [id],
      );
    await c.query(
      "INSERT INTO reservation_status_history(reservation_id,new_status,reason) VALUES($1,'confirmed','Demo reservation created.')",
      [id],
    );
    await c.query(
      "INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,'Booking confirmed',$3)",
      [guest, id, `Your demo reservation ${ref} is confirmed.`],
    );
  }
  const hotelStaff = (await c.query("SELECT id FROM users WHERE email='hotel@example.com'")).rows[0].id;
  const restaurantStaff = (await c.query("SELECT id FROM users WHERE email='restaurant@example.com'")).rows[0].id;
  const daysAgo = (n: number) => new Date(Date.now() - n * 86400000);
  const demoStays = [
    {
      ref: 'DEMO-HTL-010', status: 'pending', room: '101', roomType: null, ci: 5, co: 7, guests: 2, source: 'online',
      user: guest, name: 'Jamie Demo', email: 'guest@example.com', phone: '+63 917 123 4567',
      created: 0, hold: "now() + interval '8 hours'", cancelledAt: null, cancelReason: null,
      checkedInAt: null, checkedOutAt: null, roomAfter: null, special: 'High floor if available.',
      history: [[null, 'pending', 'Online booking created; awaiting payment.']],
      notify: ['Payment required', 'Complete your payment to confirm this stay.'],
      invoice: false, payment: false,
    },
    {
      ref: 'DEMO-HTL-011', status: 'confirmed', room: '302', roomType: null, ci: 0, co: 3, guests: 4, source: 'phone',
      user: null, name: 'John Reyes', email: 'john.reyes@example.com', phone: '+63 918 555 0102',
      created: 1, hold: null, cancelledAt: null, cancelReason: null,
      checkedInAt: null, checkedOutAt: null, roomAfter: null, special: 'Family of four; crib requested.',
      history: [[null, 'confirmed', 'Phone reservation confirmed by the front desk.']],
      notify: null, invoice: false, payment: false,
    },
    {
      ref: 'DEMO-HTL-012', status: 'checked_in', room: '401', roomType: null, ci: -1, co: 2, guests: 2, source: 'walk_in',
      user: guest, name: 'Jamie Demo', email: 'guest@example.com', phone: '+63 917 123 4567',
      created: 3, hold: null, cancelledAt: null, cancelReason: null,
      checkedInAt: new Date(Date.now() - 20 * 3600000), checkedOutAt: null, roomAfter: null,
      special: 'Late checkout if possible.',
      history: [[null, 'confirmed', 'Walk-in booking confirmed at the front desk.'], ['confirmed', 'checked_in', 'Guest checked in to the executive suite.']],
      notify: ['Room check-in', 'Your stay in room 401 has started. Enjoy your visit!'],
      invoice: false, payment: false,
    },
    {
      ref: 'DEMO-HTL-013', status: 'checked_out', room: '102', roomType: null, ci: -10, co: -8, guests: 2, source: 'online',
      user: null, name: 'Roberto Lim', email: 'roberto.lim@example.com', phone: '+63 920 555 0104',
      created: 12, hold: null, cancelledAt: null, cancelReason: null,
      checkedInAt: daysAgo(10), checkedOutAt: daysAgo(8),
      roomAfter: `UPDATE rooms SET status='needs_preparation',housekeeping_status='dirty',housekeeping_notes='Left after checkout of DEMO-HTL-013.',housekeeping_updated_at=now() WHERE room_number='102'`,
      special: 'Quiet room away from the elevator.',
      history: [[null, 'confirmed', 'Online booking confirmed.'], ['confirmed', 'checked_in', 'Guest checked in.'], ['checked_in', 'checked_out', 'Guest checked out; room released for housekeeping.']],
      notify: null, invoice: true, payment: true,
    },
    {
      ref: 'DEMO-HTL-014', status: 'cancelled', room: '302', roomType: null, ci: 3, co: 4, guests: 3, source: 'online',
      user: guest, name: 'Jamie Demo', email: 'guest@example.com', phone: '+63 917 123 4567',
      created: 6, hold: null, cancelledAt: daysAgo(2), cancelReason: 'Guest travel plans changed.',
      checkedInAt: null, checkedOutAt: null, roomAfter: null, special: '',
      history: [[null, 'confirmed', 'Online booking confirmed.'], ['confirmed', 'cancelled', 'Cancelled by guest: travel plans changed.']],
      notify: ['Booking cancelled', 'Your reservation was cancelled. We hope to see you again.'],
      invoice: false, payment: false,
    },
    {
      ref: 'DEMO-HTL-015', status: 'no_show', room: '403', roomType: null, ci: -2, co: 0, guests: 3, source: 'phone',
      user: null, name: 'Kevin Tan', email: 'kevin.tan@example.com', phone: '+63 922 555 0106',
      created: 5, hold: null, cancelledAt: null, cancelReason: null,
      checkedInAt: null, checkedOutAt: null, roomAfter: null, special: 'Requested a late arrival.',
      history: [[null, 'confirmed', 'Phone reservation confirmed.'], ['confirmed', 'no_show', 'Guest did not arrive before the no-show cutoff.']],
      notify: null, invoice: false, payment: false,
    },
    {
      ref: 'DEMO-HTL-016', status: 'confirmed', room: null, roomType: 'Family Suite', ci: 2, co: 4, guests: 4, source: 'staff',
      user: null, name: 'Priya Patel', email: 'priya.patel@example.com', phone: '+63 923 555 0107',
      created: 0, hold: null, cancelledAt: null, cancelReason: null,
      checkedInAt: null, checkedOutAt: null, roomAfter: null,
      special: 'Category booking; assign any Family Suite before arrival.',
      history: [[null, 'confirmed', 'Confirmed by staff; room assignment pending.']],
      notify: null, invoice: false, payment: false,
    },
  ];
  for (const stay of demoStays) {
    let roomId: string | null = null;
    let typeId: string;
    let rate: number;
    if (stay.room) {
      const r = (await c.query('SELECT id,room_type_id,price_per_night FROM rooms WHERE room_number=$1', [stay.room])).rows[0];
      roomId = r.id;
      typeId = r.room_type_id;
      rate = Number(r.price_per_night);
    } else {
      const t = (await c.query('SELECT id,public_rate FROM room_types WHERE name=$1', [stay.roomType!])).rows[0];
      typeId = t.id;
      rate = Number(t.public_rate);
    }
    const nights = stay.co - stay.ci;
    const subtotal = rate * nights;
    const tax = Math.round(subtotal * 0.12 * 100) / 100;
    const svc = Math.round(subtotal * 0.1 * 100) / 100;
    const total = Math.round((subtotal + tax + svc) * 100) / 100;
    const deposit = Math.min(total, rate);
    const inserted = await c.query(
      `INSERT INTO reservations(user_id,created_by,booking_source,reservation_type,status,subtotal_amount,tax_amount,service_fee_amount,total_amount,deposit_amount,contact_name,contact_email,contact_phone,reservation_reference,hold_expires_at,cancelled_at,cancellation_reason,created_at)
       VALUES($1,$2,$3,'hotel',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,${stay.hold ?? 'NULL'},$14,$15,now()-($16::int * interval '1 day'))
       ON CONFLICT(reservation_reference) DO NOTHING RETURNING id`,
      [stay.user, stay.user ?? hotelStaff, stay.source, stay.status, subtotal, tax, svc, total, deposit,
       stay.name, stay.email, stay.phone, stay.ref, stay.cancelledAt, stay.cancelReason, stay.created],
    );
    if (!inserted.rowCount) continue;
    const id = inserted.rows[0].id;
    await c.query(
      `INSERT INTO hotel_reservations(reservation_id,room_id,room_type_id,check_in,check_out,guest_count,price_per_night,special_requests,checked_in_at,checked_out_at)
       VALUES($1,$2,$3,CURRENT_DATE+$4::int,CURRENT_DATE+$5::int,$6,$7,$8,$9,$10)`,
      [id, roomId, typeId, stay.ci, stay.co, stay.guests, rate, stay.special, stay.checkedInAt, stay.checkedOutAt],
    );
    if (roomId)
      await c.query(
        `INSERT INTO hotel_room_assignments(reservation_id,room_id,assigned_by,reason,assigned_at,released_at)
         VALUES($1,$2,$3,'Pre-arrival room assignment',now(),$4)`,
        [id, roomId, hotelStaff,
         ['checked_out', 'cancelled', 'no_show'].includes(stay.status)
           ? (stay.checkedOutAt ?? stay.cancelledAt ?? new Date())
           : null],
      );
    for (const [prev, next, reason] of stay.history)
      await c.query(
        'INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',
        [id, prev, next, reason, hotelStaff],
      );
    if (stay.notify && stay.user)
      await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
        stay.user, id, stay.notify[0], `${stay.ref}: ${stay.notify[1]}`,
      ]);
    if (stay.invoice)
      await c.query(
        `INSERT INTO invoices(reservation_id,invoice_number,subtotal_amount,tax_amount,service_fee_amount,total_amount,status,paid_at)
         VALUES($1,'DEMO-INV-013',$2,$3,$4,$5,'paid',$6)`,
        [id, subtotal, tax, svc, total, stay.checkedOutAt],
      );
    if (stay.payment)
      await c.query(
        `INSERT INTO payments(reservation_id,amount,payment_method,payment_status,transaction_reference,paid_at)
         VALUES($1,$2,'cash','completed','DEMO-PAY-013',$3)`,
        [id, total, stay.checkedOutAt],
      );
    if (stay.roomAfter) await c.query(stay.roomAfter);
  }
  const demoDining = [
    {
      ref: 'DEMO-DIN-002', status: 'confirmed', day: 2, start: '19:00', end: '21:00', guests: 6, table: 'T10',
      source: 'phone', user: null, name: 'Carlos Mendoza', email: 'carlos.mendoza@example.com', phone: '+63 924 555 0108',
      created: 1, special: 'Birthday dinner; window table if possible.',
      history: [[null, 'confirmed', 'Phone reservation confirmed.']],
      notify: null, arrivedAt: null, seatedAt: null, completedAt: null, cancelledAt: null, cancelReason: null,
    },
    {
      ref: 'DEMO-DIN-003', status: 'completed', day: -3, start: '18:00', end: '20:00', guests: 4, table: 'T06',
      source: 'walk_in', user: null, name: 'Yumi Tanaka', email: 'yumi.tanaka@example.com', phone: '+63 925 555 0109',
      created: 4, special: '',
      history: [[null, 'confirmed', 'Walk-in reservation recorded.'], ['confirmed', 'arrived', 'Party arrived.'], ['arrived', 'seated', 'Party seated at table 6.'], ['seated', 'completed', 'Dining visit completed.']],
      notify: null, arrivedAt: daysAgo(3), seatedAt: new Date(Date.now() - 3 * 86400000 + 5 * 60000),
      completedAt: new Date(Date.now() - 3 * 86400000 + 2 * 3600000), cancelledAt: null, cancelReason: null,
    },
    {
      ref: 'DEMO-DIN-004', status: 'cancelled', day: 1, start: '12:00', end: '14:00', guests: 2, table: 'T02',
      source: 'online', user: guest, name: 'Jamie Demo', email: 'guest@example.com', phone: '+63 917 123 4567',
      created: 2, special: 'Anniversary lunch.',
      history: [[null, 'confirmed', 'Online reservation confirmed.'], ['confirmed', 'cancelled', 'Cancelled by guest before the deadline.']],
      notify: ['Booking cancelled', 'Your dining reservation was cancelled.'],
      arrivedAt: null, seatedAt: null, completedAt: null, cancelledAt: daysAgo(1), cancelReason: 'Cancelled by guest before the deadline.',
    },
  ];
  for (const dine of demoDining) {
    const inserted = await c.query(
      `INSERT INTO reservations(user_id,created_by,booking_source,reservation_type,status,total_amount,contact_name,contact_email,contact_phone,reservation_reference,hold_expires_at,cancelled_at,cancellation_reason,created_at)
       VALUES($1,$2,$3,'restaurant',$4,0,$5,$6,$7,$8,NULL,$9,$10,now()-($11::int * interval '1 day'))
       ON CONFLICT(reservation_reference) DO NOTHING RETURNING id`,
      [dine.user, dine.user ?? restaurantStaff, dine.source, dine.status, dine.name, dine.email, dine.phone,
       dine.ref, dine.cancelledAt, dine.cancelReason, dine.created],
    );
    if (!inserted.rowCount) continue;
    const id = inserted.rows[0].id;
    await c.query(
      `INSERT INTO restaurant_reservations(reservation_id,reservation_date,start_time,end_time,guest_count,special_requests,table_id,table_assignment_status,table_assigned_by,arrived_at,seated_at,completed_at)
       VALUES($1,CURRENT_DATE+$2::int,$3,$4,$5,$6,(SELECT id FROM dining_tables WHERE name=$7),'confirmed',$8,$9,$10,$11)`,
      [id, dine.day, dine.start, dine.end, dine.guests, dine.special, dine.table, restaurantStaff,
       dine.arrivedAt, dine.seatedAt, dine.completedAt],
    );
    for (const [prev, next, reason] of dine.history)
      await c.query(
        'INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',
        [id, prev, next, reason, restaurantStaff],
      );
    if (dine.notify && dine.user)
      await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
        dine.user, id, dine.notify[0], `${dine.ref}: ${dine.notify[1]}`,
      ]);
  }
  await c.query('COMMIT');
  console.log(
    'Demo data ready. admin@example.com / hotel@example.com / restaurant@example.com / guest@example.com — password: Prototype123!',
  );
  console.log(
    'Demo bookings: DEMO-HTL-010..016 (pending/confirmed/in-house/checked-out/cancelled/no-show) and DEMO-DIN-002..004 — search by reference, name (John Reyes, Roberto Lim, Kevin Tan), email, or phone.',
  );
} catch (error) {
  await c.query('ROLLBACK');
  throw error;
} finally {
  c.release();
  await pool.end();
}
