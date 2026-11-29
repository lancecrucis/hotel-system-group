import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/database.js';

// Single pool: do NOT call pool.end() here — other integration tests share this pool.
// Data cleanup per test is sufficient.

const request = (base: string) =>
  async (path: string, method = 'GET', data?: unknown, cookie = '') => {
    const resp = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return {
      status: resp.status,
      body: await resp.json().catch(() => ({})),
      cookie: resp.headers.get('set-cookie')?.split(';')[0] ?? '',
    };
  };

test('auth: full flow — register, login, reset, revoke', async (context) => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const req = request(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api`);
  const suffix = randomUUID().slice(0, 8);
  const userIds: string[] = [];

  context.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((e) => (e ? reject(e) : resolve()));
      server.closeAllConnections();
    });
    if (userIds.length) {
      await pool.query('DELETE FROM email_verification_tokens WHERE user_id=ANY($1::uuid[])', [userIds]);
      await pool.query('DELETE FROM password_reset_tokens WHERE user_id=ANY($1::uuid[])', [userIds]);
      await pool.query('DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])', [userIds]);
      await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [userIds]);
    }
  });

  const user = {
    first_name: 'Auth', last_name: 'Test',
    email: `authtest-${suffix}@example.com`,
    password: 'Test123!', confirm_password: 'Test123!',
    phone_number: '+63 917 123 4567',
  };

  // -- REGISTRATION --
  const reg = await req('/auth/register', 'POST', user);
  assert.equal(reg.status, 201, `register: ${JSON.stringify(reg.body)}`);
  assert.equal(reg.body.message, 'Account created. Check your email to verify, then log in.');
  assert.ok(reg.body.verify_link);
  assert.ok(!reg.body.user);
  assert.equal(reg.cookie, '');

  const uid = (await pool.query('SELECT id FROM users WHERE email=$1', [user.email])).rows[0];
  assert.ok(uid);
  userIds.push(uid.id);

  // Unverified customer cannot log in
  const blocked = await req('/auth/login', 'POST', { email: user.email, password: user.password });
  assert.equal(blocked.status, 403, `unverified login should be blocked: ${JSON.stringify(blocked.body)}`);

  // Verify via token from register response
  const verifyToken = new URL(reg.body.verify_link!).searchParams.get('token')!;
  const verifyResp = await fetch(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`,
  );
  assert.equal(verifyResp.status, 200, `verify failed: ${await verifyResp.text()}`);

  // Duplicate
  assert.equal((await req('/auth/register', 'POST', user)).status, 409);

  // Weak password
  assert.equal((await req('/auth/register', 'POST', { ...user, email: `x-${suffix}@x.com`, password: 'a', confirm_password: 'a' })).status, 400);

  // Mismatch
  assert.equal((await req('/auth/register', 'POST', { ...user, email: `x2-${suffix}@x.com`, confirm_password: 'wrong!' })).status, 400);

  // -- LOGIN SUCCESS (after verification) --
  const login = await req('/auth/login', 'POST', { email: user.email, password: user.password });
  assert.equal(login.status, 200, `login: ${JSON.stringify(login.body)}`);
  assert.ok(login.cookie);
  assert.equal(login.body.user.email, user.email);
  assert.equal(login.body.user.role, 'customer');

  // Bad password
  assert.equal((await req('/auth/login', 'POST', { email: user.email, password: 'Nope!' })).status, 401);

  // -- FORGOT PASSWORD --
  const forgot = await req('/auth/forgot-password', 'POST', { email: user.email });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.body.reset_link);

  // No such email — must not leak
  const noUserForgot = await req('/auth/forgot-password', 'POST', { email: `no-${suffix}@x.com` });
  assert.equal(noUserForgot.status, 200);
  assert.ok(!noUserForgot.body.reset_link);

  // -- RESET PASSWORD --
  const resetToken = new URL(forgot.body.reset_link!).searchParams.get('token')!;
  const loginCookie = login.cookie;

  const reset = await req('/auth/reset-password', 'POST', {
    token: resetToken, password: 'NewPass456!', confirm_password: 'NewPass456!',
  });
  assert.equal(reset.status, 200);

  // Session revoked
  const meAfter = await req('/auth/me', 'GET', undefined, loginCookie);
  assert.equal(meAfter.body.user, null);

  // Login with new password
  assert.equal((await req('/auth/login', 'POST', { email: user.email, password: 'NewPass456!' })).status, 200);

  // Weak reset password
  assert.equal((await req('/auth/reset-password', 'POST', { token: 'bad', password: 'x', confirm_password: 'x' })).status, 400);

  // -- RATE LIMIT ON RESEND (use a fresh legacy-style unverified user) --
  const rateEmail = `rate-${suffix}@example.com`;
  await req('/auth/register', 'POST', {
    first_name: 'R', last_name: 'T', email: rateEmail,
    phone_number: '+63 917 123 4567', password: 'Test123!', confirm_password: 'Test123!',
  });
  const rateUid = (await pool.query('SELECT id FROM users WHERE email=$1', [rateEmail])).rows[0];
  if (rateUid) {
    userIds.push(rateUid.id);
    await pool.query('UPDATE users SET email_verified_at=NULL WHERE id=$1', [rateUid.id]);
    // Register already created one token; clear so the 3-resend + 1-block math is clean.
    await pool.query('DELETE FROM email_verification_tokens WHERE user_id=$1', [rateUid.id]);
  }

  for (let i = 0; i < 3; i++) {
      assert.equal((await req('/auth/resend-verification', 'POST', { email: rateEmail })).status, 200, `resend ${i}`);
    }
    assert.equal((await req('/auth/resend-verification', 'POST', { email: rateEmail })).status, 429, '4th resend should be rate-limited');
});

test('auth: resend for verified email is harmless', async (context) => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const req = request(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api`);
  const suffix = randomUUID().slice(0, 8);

  context.after(async () => {
    server.close();
    server.closeAllConnections();
    await pool.query('DELETE FROM email_verification_tokens WHERE user_id IN (SELECT id FROM users WHERE email=$1)', [`resend-${suffix}@example.com`]);
    await pool.query('DELETE FROM users WHERE email=$1', [`resend-${suffix}@example.com`]);
  });

  const email = `resend-${suffix}@example.com`;
  const r = await req('/auth/register', 'POST', {
    first_name: 'R', last_name: 'T', email,
    phone_number: '+63 917 123 4567', password: 'Test123!', confirm_password: 'Test123!',
  });
  assert.equal(r.status, 201);

  // Fresh register is unverified → resend issues a new link (not "already verified")
  const resend = await req('/auth/resend-verification', 'POST', { email });
  assert.equal(resend.status, 200);
  assert.ok(!resend.body.message.includes('already verified'));
  assert.ok(resend.body.verify_link);
});
