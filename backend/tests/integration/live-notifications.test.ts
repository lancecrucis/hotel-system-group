import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { tokenHash } from '../../src/middleware/auth.js';
import { startLiveNotifications } from '../../src/modules/reservation-tracking/services/live-notifications.js';

function waitFor<T>(event: Promise<T>, ms = 2000): Promise<T> {
  return Promise.race([event, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Timed out waiting for socket event')), ms))]);
}
const socketEvent = (socket: Socket, name: string) => new Promise<unknown[]>(resolve => socket.once(name, (...args: unknown[]) => resolve(args)));

test('live notices require a valid session and reach only their owner', async (context) => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const stop = startLiveNotifications(server);
  const suffix = randomUUID().slice(0, 8);
  const users: string[] = [];
  const sockets: Socket[] = [];
  context.after(async () => {
    sockets.forEach(socket => socket.disconnect());
    stop();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.query('DELETE FROM notifications WHERE user_id=ANY($1::uuid[])', [users]);
    await pool.query('DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])', [users]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [users]);
  });

  for (const name of ['first', 'second']) {
    const result = await pool.query(
      `INSERT INTO users(first_name,last_name,email,password_hash,phone_number)
       VALUES($1,'Test',$2,'unused','+639171234567') RETURNING id`,
      [name, `${name}-${suffix}@example.com`],
    );
    users.push(result.rows[0].id);
  }
  const token = randomBytes(32).toString('hex');
  const otherToken = randomBytes(32).toString('hex');
  await pool.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), users[0]]);
  await pool.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')", [tokenHash(otherToken), users[1]]);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const connect = (cookie?: string) => io(url, {
    transports: ['websocket'], reconnection: false,
    extraHeaders: { Origin: env.CLIENT_ORIGIN, ...(cookie ? { Cookie: `session=${cookie}` } : {}) },
  });
  const unauthorized = connect();
  sockets.push(unauthorized);
  const [authError] = await waitFor(socketEvent(unauthorized, 'connect_error'));
  assert.match((authError as Error).message, /unauthorized/i);

  const valid = connect(token);
  sockets.push(valid);
  await waitFor(socketEvent(valid, 'connect'));
  const other = connect(otherToken);
  sockets.push(other);
  await waitFor(socketEvent(other, 'connect'));
  let leaked = false;
  other.on('notification:new', () => { leaked = true; });
  await new Promise(resolve => setTimeout(resolve, 150));
  const noticePromise = waitFor(socketEvent(valid, 'notification:new'));
  const inserted = await pool.query(
    "INSERT INTO notifications(user_id,title,message) VALUES($1,'Booking confirmed','Test booking') RETURNING id",
    [users[0]],
  );
  const [notice] = await noticePromise;
  assert.equal((notice as { id: string }).id, inserted.rows[0].id);
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(leaked, false);

  await pool.query('DELETE FROM auth_sessions WHERE token_hash=$1', [tokenHash(token)]);
  const disconnected = waitFor(socketEvent(valid, 'disconnect'));
  await pool.query("INSERT INTO notifications(user_id,title,message) VALUES($1,'Payment received','Test payment')", [users[0]]);
  await disconnected;
});
