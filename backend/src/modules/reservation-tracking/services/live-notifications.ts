import type { Server as HttpServer } from 'node:http';
import type { Server as HttpsServer } from 'node:https';
import { Server } from 'socket.io';
import type { PoolClient } from 'pg';
import { pool } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import { tokenHash } from '../../../middleware/auth.js';

const sessionFromCookie = (cookie = '') => cookie.match(/(?:^|;\s*)session=([a-f0-9]{64})(?:;|$)/)?.[1];

export function startLiveNotifications(server: HttpServer | HttpsServer) {
  const io = new Server(server, { cors: { origin: env.CLIENT_ORIGIN, credentials: true } });
  io.use(async (socket, next) => {
    try {
      if (socket.handshake.headers.origin !== env.CLIENT_ORIGIN) return next(new Error('Unauthorized'));
      const session = sessionFromCookie(socket.handshake.headers.cookie);
      if (!session) return next(new Error('Unauthorized'));
      const hash = tokenHash(session);
      const result = await pool.query(
        `SELECT u.id FROM auth_sessions s JOIN users u ON u.id=s.user_id
         WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true`, [hash],
      );
      if (!result.rows[0]) return next(new Error('Unauthorized'));
      socket.data.userId = result.rows[0].id;
      socket.data.sessionHash = hash;
      next();
    } catch (error) { next(error as Error); }
  });

  let listener: PoolClient | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  async function listen() {
    if (closed) return;
    try {
      const client = await pool.connect();
      listener = client;
      client.on('notification', (event) => {
        if (event.channel !== 'reservation_notifications' || !event.payload) return;
        void publish(event.payload).catch(error => console.error('Notification delivery failed:', error));
      });
      client.on('error', () => {
        if (listener !== client) return;
        listener = undefined;
        client.release(true);
        if (!closed) retry = setTimeout(() => void listen(), 5000);
      });
      await client.query('LISTEN reservation_notifications');
    } catch (error) {
      listener?.release(true);
      listener = undefined;
      if (!closed) retry = setTimeout(() => void listen(), 5000);
      console.error('Notification listener unavailable:', error);
    }
  }

  async function publish(id: string) {
    const notice = (await pool.query('SELECT * FROM notifications WHERE id=$1', [id])).rows[0];
    if (!notice) return;
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.userId !== notice.user_id) continue;
      const valid = await pool.query(
        'SELECT 1 FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true',
        [socket.data.sessionHash],
      );
      if (!valid.rowCount) { socket.disconnect(true); continue; }
      socket.emit('notification:new', notice);
    }
  }

  void listen();
  return () => {
    closed = true;
    if (retry) clearTimeout(retry);
    if (listener) {
      const client = listener;
      listener = undefined;
      void client.query('UNLISTEN reservation_notifications').finally(() => client.release());
    }
    io.close();
  };
}
