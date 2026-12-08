import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  createReservationStatusSubject,
  ReservationStatusSubject,
  type ReservationStatusObserver,
} from '../../src/modules/reservation-tracking/services/status-observer.js';

test('status change writes history, guest notice, and email outbox in order', async () => {
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      return { rows: sql.startsWith('SELECT email') ? [{ email: 'guest@example.test' }] : [] };
    },
  } as unknown as Pick<PoolClient, 'query'>;

  await createReservationStatusSubject().publish(client, {
    reservation: { id: 'reservation-1', user_id: 'guest-1', status: 'pending', reservation_reference: 'REF-1' },
    status: 'confirmed',
    reason: 'Deposit received.',
    notifyGuest: true,
  });

  assert.deepEqual(statements.map((sql) => sql.match(/(?:INSERT INTO|SELECT)\s+(\w+)/)?.[1]), [
    'reservation_status_history', 'notifications', 'email', 'email_outbox',
  ]);
});

test('detached observers do not receive later events', async () => {
  const subject = new ReservationStatusSubject();
  let updates = 0;
  const observer: ReservationStatusObserver = { update: async () => { updates += 1; } };
  subject.attach(observer);
  subject.detach(observer);
  await subject.publish({} as PoolClient, {
    reservation: { id: 'reservation-1', user_id: null, status: 'pending', reservation_reference: 'REF-1' },
    status: 'confirmed', reason: 'Deposit received.', notifyGuest: false,
  });
  assert.equal(updates, 0);
});
