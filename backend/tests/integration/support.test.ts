import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import { tokenHash } from '../../src/middleware/auth.js';
import { hashPassword } from '../../src/modules/account-management/services/password.js';

test('support tickets stay with their guest and admins can respond', async (context) => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const suffix = randomUUID().slice(0, 8);
  const userIds: string[] = [];

  context.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
    await pool.query('DELETE FROM notifications WHERE user_id=ANY($1::uuid[])', [userIds]);
    await pool.query('DELETE FROM admin_activity_logs WHERE user_id=ANY($1::uuid[])', [userIds]);
    await pool.query('DELETE FROM complaints WHERE reporter_id=ANY($1::uuid[])', [userIds]);
    await pool.query('DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])', [userIds]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [userIds]);
  });

  const passwordHash = await hashPassword('Test123!');
  async function account(role: 'customer' | 'admin', name: string) {
    const user = (await pool.query(
      `INSERT INTO users(role,first_name,last_name,email,password_hash,phone_number,email_verified_at)
       VALUES($1,'Ticket',$2,$3,$4,'+639171234567',now()) RETURNING id`,
      [role, name, `ticket-${name}-${suffix}@example.com`, passwordHash],
    )).rows[0];
    userIds.push(user.id);
    const session = randomBytes(32).toString('hex');
    await pool.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [tokenHash(session), user.id]);
    return `session=${session}`;
  }

  const guest = await account('customer', 'guest');
  const otherGuest = await account('customer', 'other');
  const admin = await account('admin', 'admin');
  async function request(path: string, method = 'GET', data?: unknown, cookie = '') {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }

  const details = { kind: 'complaint', category: 'service', subject: 'Slow check-in', message: 'The check-in queue took longer than expected.' };
  assert.equal((await request('/support/tickets', 'POST', details)).status, 401);
  assert.equal((await request('/support/tickets', 'POST', { ...details, reservation_id: randomUUID() }, guest)).status, 404);
  const created = await request('/support/tickets', 'POST', details, guest);
  assert.equal(created.status, 201);
  assert.match(created.body.ticket.ticket_reference, /^TKT-[A-F0-9]{12}$/);
  assert.equal(created.body.ticket.status, 'open');
  const id = created.body.ticket.id;

  const feedback = await request('/support/tickets', 'POST', { ...details, kind: 'feedback', subject: 'Helpful staff' }, guest);
  assert.equal(feedback.status, 201);
  assert.equal(feedback.body.ticket.kind, 'feedback');
  assert.equal((await request('/support/tickets', 'GET', undefined, guest)).body.tickets.length, 2);
  assert.equal((await request('/support/tickets', 'GET', undefined, otherGuest)).body.tickets.length, 0);
  assert.equal((await request('/admin/complaints', 'GET', undefined, guest)).status, 403);
  assert.equal((await request(`/admin/complaints/${id}`, 'PATCH', { status: 'resolved', resolution_note: 'Resolved.' }, guest)).status, 403);

  const adminList = await request('/admin/complaints', 'GET', undefined, admin);
  assert.equal(adminList.status, 200);
  assert.ok(adminList.body.tickets.some((ticket: { id: string }) => ticket.id === id));
  assert.equal((await request(`/admin/complaints/${id}`, 'PATCH', { status: 'resolved' }, admin)).status, 400);
  const updated = await request(`/admin/complaints/${id}`, 'PATCH', { status: 'resolved', priority: 'high', resolution_note: 'We reviewed the check-in delay and spoke with the desk team.' }, admin);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.ticket.status, 'resolved');
  assert.equal(updated.body.ticket.priority, 'high');
  const guestList = await request('/support/tickets', 'GET', undefined, guest);
  assert.equal(guestList.body.tickets.find((ticket: { id: string }) => ticket.id === id).resolution_note, updated.body.ticket.resolution_note);
  const notices = await pool.query('SELECT 1 FROM notifications WHERE user_id=$1 AND title=$2', [userIds[0], 'Support ticket updated']);
  assert.equal(notices.rowCount, 1);
});
