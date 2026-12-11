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
        `SELECT u.id,u.role FROM auth_sessions s JOIN users u ON u.id=s.user_id
         WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true`, [hash],
      );
      if (!result.rows[0]) return next(new Error('Unauthorized'));
      socket.data.userId = result.rows[0].id;
      socket.data.role = result.rows[0].role;
      socket.data.sessionHash = hash;
      next();
    } catch (error) { next(error as Error); }
  });
  // Staff sockets share a room for sidebar badge refreshes. Customers never join it.
  io.on('connection', (socket) => {
    if (socket.data.role && socket.data.role !== 'customer') void socket.join('staff');
  });

  // Coalesce bursts (e.g. a batch of expired holds) into one refresh signal.
  let countsTimer: ReturnType<typeof setTimeout> | undefined;
  function staffCountsChanged() {
    if (countsTimer) return;
    countsTimer = setTimeout(() => {
      countsTimer = undefined;
      io.to('staff').emit('staff:counts-changed');
    }, 300);
  }

  // Room availability is public, so every signed-in socket gets the refresh signal.
  let availabilityTimer: ReturnType<typeof setTimeout> | undefined;
  function hotelAvailabilityChanged() {
    if (availabilityTimer) return;
    availabilityTimer = setTimeout(() => {
      availabilityTimer = undefined;
      io.emit('hotel:availability-changed');
    }, 300);
  }

  // Only the reservation id is forwarded; clients read the verified status from the API.
  function checkoutQrChanged(payload?: string) {
    try {
      const { reservation_id: reservationId } = JSON.parse(payload ?? '{}') as { reservation_id?: string };
      if (reservationId) io.to('staff').emit('checkout-qr:updated', { reservation_id: reservationId });
    } catch { /* malformed payload: ignore */ }
  }

  let listener: PoolClient | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  async function listen() {
    if (closed) return;
    try {
      const client = await pool.connect();
      listener = client;
      client.on('notification', (event) => {
        if (event.channel === 'staff_nav_counts') return staffCountsChanged();
        if (event.channel === 'hotel_availability') return hotelAvailabilityChanged();
        // Checkout QR Ph status changed: staff checkout modals re-fetch the QR state.
        if (event.channel === 'checkout_qr') return checkoutQrChanged(event.payload);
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
      await client.query('LISTEN staff_nav_counts');
      await client.query('LISTEN hotel_availability');
      await client.query('LISTEN checkout_qr');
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
    if (countsTimer) clearTimeout(countsTimer);
    if (availabilityTimer) clearTimeout(availabilityTimer);
    if (listener) {
      const client = listener;
      listener = undefined;
      void client.query('UNLISTEN *').finally(() => client.release());
    }
    io.close();
  };
}
