import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import { tokenHash } from '../../src/middleware/auth.js';

test('report PDF is generated for admin only from the current database', async context => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const suffix = randomUUID().slice(0, 8);
  const ids: string[] = [];
  const reservations: string[] = [];
  context.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.query('DELETE FROM payments WHERE reservation_id=ANY($1::uuid[])', [reservations]);
    await pool.query('DELETE FROM reservations WHERE id=ANY($1::uuid[])', [reservations]);
    await pool.query('DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])', [ids]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids]);
  });
  const cookies: string[] = [];
  for (const role of ['admin', 'customer']) {
    const user = await pool.query(
      `INSERT INTO users(role,first_name,last_name,email,password_hash,phone_number)
       VALUES($1,'Report','Tester',$2,'unused','+639171234567') RETURNING id`,
      [role, `report-${role}-${suffix}@example.com`],
    );
    ids.push(user.rows[0].id);
    const token = randomBytes(32).toString('hex');
    await pool.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), user.rows[0].id]);
    cookies.push(`session=${token}`);
  }
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/reports/pdf?from=2026-01-01&to=2026-01-31`;
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url, { headers: { cookie: cookies[1] } })).status, 403);
  const response = await fetch(url, { headers: { cookie: cookies[0] } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /application\/pdf/);
  const pdf = Buffer.from(await response.arrayBuffer());
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  if (process.env.PDF_PREVIEW_OUT) await writeFile(process.env.PDF_PREVIEW_OUT, pdf);

  const booking = await pool.query(
    `INSERT INTO reservations(user_id,reservation_type,status,total_amount,contact_name,contact_email,contact_phone,reservation_reference)
     VALUES($1,'restaurant','confirmed',1000,'Report Guest',$2,'+639171234567',$3) RETURNING id`,
    [ids[1], `report-customer-${suffix}@example.com`, `PDF-${suffix}`],
  );
  const reservationId = booking.rows[0].id as string;
  reservations.push(reservationId);
  await pool.query(
    "INSERT INTO restaurant_reservations(reservation_id,reservation_date,start_time,end_time,guest_count) VALUES($1,current_date+1,'18:00','20:00',2)",
    [reservationId],
  );
  const payment = await pool.query(
    "INSERT INTO payments(reservation_id,amount,payment_method,transaction_reference) VALUES($1,500,'cash',$2) RETURNING id",
    [reservationId, `PDF-PAY-${suffix}`],
  );
  const documentBase = url.replace(/\/admin\/reports\/pdf\?.*$/, '');
  const confirmation = `${documentBase}/reservations/${reservationId}/confirmation.pdf`;
  const receipt = `${documentBase}/payments/${payment.rows[0].id}/receipt.pdf`;
  assert.equal((await fetch(confirmation, { headers: { cookie: cookies[1] } })).status, 200);
  assert.equal((await fetch(receipt, { headers: { cookie: cookies[1] } })).status, 200);
  assert.equal((await fetch(receipt)).status, 401);
});
