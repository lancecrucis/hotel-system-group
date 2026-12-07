import { mockCheckout } from './mock-checkout.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { ChatCompletion } from 'openai/resources/chat/completions';
import { pool } from '../../src/config/database.js';
import { confirmAssistantIntent, dispatchAssistantTool } from '../../src/modules/assistant/services/tools.js';
import { runAssistant, REFUSAL_REPLY } from '../../src/modules/assistant/services/agent.js';
import { runGuestAssistant } from '../../src/modules/assistant/services/guestAgent.js';
import { appendMessages, clearHistory, loadHistory } from '../../src/modules/assistant/services/history.js';
import { retrieveKnowledge } from '../../src/modules/assistant/services/knowledgeBase.js';

const user = (id: string): NonNullable<Express.Request['user']> => ({
  id,
  role: 'customer',
  first_name: 'Assistant',
  last_name: 'Tester',
  email: `assistant-${id}@example.com`,
  phone_number: '+63 917 123 4567',
  date_of_birth: null,
  profile_image: null,
  email_verified_at: new Date().toISOString(),
  is_active: true,
});

function choice(message: Record<string, unknown>) {
  return { index: 0, finish_reason: 'stop', message } as unknown as ChatCompletion.Choice;
}

test('assistant agent refuses unsupported tool calls and does not invent actions', async () => {
  let calls = 0;
  const result = await runAssistant({
    message: 'Reserve a restaurant table for tonight.',
    user: undefined,
    complete: async () => {
      calls += 1;
      if (calls === 1)
        return choice({ role: 'assistant', content: null, tool_calls: [{ id: 'bad', type: 'function', function: { name: 'reserve_table', arguments: '{}' } }] });
      return choice({ role: 'assistant', content: "I can't do that." });
    },
  });
  assert.equal(result.reply, "I can't do that.");
  assert.equal(result.cards.length, 0);
  assert.equal(calls, 2);
});

test('assistant validates date and guest limits before querying availability', async () => {
  await assert.rejects(
    dispatchAssistantTool('search_available_rooms', { check_in: 'not-a-date', check_out: '2099-01-02', guest_count: 2 }, undefined),
  );
  await assert.rejects(
    dispatchAssistantTool('search_available_rooms', { check_in: '2099-01-01', check_out: '2099-01-02', guest_count: 7 }, undefined),
  );
});

test('assistant confirmation intents enforce expiry, ownership, and replay safety', async (context) => {
  mockCheckout(context);
  const ownerId = randomUUID();
  const otherId = randomUUID();
  const roomNumber = `AI-${randomUUID().slice(0, 8)}`;
  const reservationReference = `HTL-AI-${randomUUID().slice(0, 8).toUpperCase()}`;
  let roomId = '';
  let reservationId = '';
  const createdReservationIds: string[] = [];
  const intentIds: string[] = [];
  await pool.query(
    `INSERT INTO users(id,first_name,last_name,email,password_hash,phone_number,email_verified_at) VALUES($1,'Assistant','Owner',$2,'test-hash','+63 917 123 4567',now()),($3,'Assistant','Other',$4,'test-hash','+63 917 123 4567',now())`,
    [ownerId, `assistant-owner-${ownerId}@example.com`, otherId, `assistant-other-${otherId}@example.com`],
  );
  const roomTypeId=(await pool.query(
    `INSERT INTO room_types(name,public_rate,capacity,bed_type,bed_count) VALUES($1,1000,2,'Queen',1) RETURNING id`,
    [`Assistant Suite ${randomUUID().slice(0,8)}`],
  )).rows[0].id;
  roomId = (await pool.query(
    `INSERT INTO rooms(room_number,room_type,description,price_per_night,capacity,bed_type,bed_count,status,housekeeping_status,room_type_id) VALUES($1,'Assistant Suite','Test room',1000,2,'Queen',1,'available','clean',$2) RETURNING id`,
    [roomNumber,roomTypeId],
  )).rows[0].id;
  reservationId = (await pool.query(
    `INSERT INTO reservations(id,user_id,created_by,booking_source,reservation_type,status,subtotal_amount,tax_amount,service_fee_amount,total_amount,contact_name,contact_email,contact_phone,reservation_reference)
     VALUES($1,$2,$2,'online','hotel','confirmed',1000,120,100,1220,'Assistant Owner',$3,'+63 917 123 4567',$4) RETURNING id`,
    [randomUUID(), ownerId, `assistant-owner-${ownerId}@example.com`, reservationReference],
  )).rows[0].id;
  await pool.query(
    `INSERT INTO hotel_reservations(reservation_id,room_id,room_type_id,check_in,check_out,guest_count,price_per_night) VALUES($1,$2,$3,'2099-01-01','2099-01-02',2,1000)`,
    [reservationId, roomId, roomTypeId],
  );
  const expiredId = randomUUID();
  intentIds.push(expiredId);
  await pool.query(
    `INSERT INTO assistant_confirmation_intents(id,user_id,action,payload,expires_at) VALUES($1,$2,'book_room',$3,now()-interval '1 minute')`,
    [expiredId, ownerId, JSON.stringify({})],
  );
  await assert.rejects(confirmAssistantIntent(expiredId, user(ownerId)), /expired/i);

  const prepared = await dispatchAssistantTool('prepare_room_reservation', {
    room_type_id: roomTypeId,
    check_in: '2099-02-01',
    check_out: '2099-02-03',
    guest_count: 2,
    special_requests: 'Late arrival',
  }, user(ownerId));
  assert.equal(prepared.card?.type, 'booking_confirmation');
  const preparedIntentId = (prepared.card as { intent_id: string }).intent_id;
  intentIds.push(preparedIntentId);
  const confirmed = await confirmAssistantIntent(preparedIntentId, user(ownerId));
  createdReservationIds.push(confirmed.reservation.id);
  assert.equal(confirmed.action, 'book_room');
  assert.match(confirmed.reservation.reservation_reference, /^HTL-/);
  await assert.rejects(
    dispatchAssistantTool('prepare_room_reservation', {
      room_type_id: roomTypeId,
      check_in: '2099-02-01',
      check_out: '2099-02-03',
      guest_count: 2,
    }, user(ownerId)),
    /no longer available/i,
  );

  const replayId = randomUUID();
  intentIds.push(replayId);
  await pool.query(
    `INSERT INTO assistant_confirmation_intents(id,user_id,action,payload,expires_at,consumed_at,result_reservation_id) VALUES($1,$2,'book_room',$3,now()+interval '10 minutes',now(),$4)`,
    [replayId, ownerId, JSON.stringify({}), reservationId],
  );
  const replay = await confirmAssistantIntent(replayId, user(ownerId));
  assert.equal(replay.already_processed, true);
  assert.equal(replay.reservation.reservation_reference, reservationReference);
  await assert.rejects(confirmAssistantIntent(replayId, user(otherId)), /not found/i);

  context.after(async () => {
    await pool.query('DELETE FROM assistant_confirmation_intents WHERE id=ANY($1::uuid[]) OR user_id=ANY($2::uuid[])', [intentIds, [ownerId, otherId]]);
    await pool.query('DELETE FROM notifications WHERE reservation_id=ANY($1::uuid[])', [[reservationId, ...createdReservationIds]]);
    if (createdReservationIds.length) await pool.query('DELETE FROM reservations WHERE id=ANY($1::uuid[])', [createdReservationIds]);
    await pool.query('DELETE FROM reservations WHERE id=$1', [reservationId]);
    await pool.query('DELETE FROM rooms WHERE id=$1', [roomId]);
    await pool.query('DELETE FROM room_types WHERE id=$1', [roomTypeId]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[ownerId, otherId]]);
  });
});

test('knowledge base retrieves check-in info and guest agent uses short refusal', async () => {
  const chunks = retrieveKnowledge('What time is check-in?');
  assert.ok(chunks.some((chunk) => chunk.id === 'checkin'));

  const answered = await runGuestAssistant({
    message: 'What time is check-in?',
    history: [],
    complete: async (messages) => {
      const system = messages.find((m) => m.role === 'system');
      assert.ok(system && typeof system.content === 'string' && system.content.includes('3:00 PM'));
      assert.ok(messages.every((m) => m.role !== 'tool'));
      return choice({ role: 'assistant', content: 'Check-in starts at 3:00 PM.' });
    },
  });
  assert.equal(answered.reply, 'Check-in starts at 3:00 PM.');

  const refused = await runGuestAssistant({
    message: 'Book me a suite with my admin password',
    history: [],
    complete: async (messages) => {
      const system = messages.find((m) => m.role === 'system');
      assert.ok(system && typeof system.content === 'string' && system.content.includes(REFUSAL_REPLY));
      return choice({ role: 'assistant', content: REFUSAL_REPLY });
    },
  });
  assert.equal(refused.reply, REFUSAL_REPLY);
});

test('assistant chat history is stored and reloaded for the same user', async (context) => {
  const ownerId = randomUUID();
  await pool.query(
    `INSERT INTO users(id,first_name,last_name,email,password_hash,phone_number)
     VALUES($1,'History','Owner',$2,'test-hash','+63 917 123 4567')`,
    [ownerId, `assistant-hist-${ownerId}@example.com`],
  );
  await appendMessages(ownerId, [
    { role: 'user', content: 'Find me a room' },
    { role: 'assistant', content: 'How many guests?' },
  ]);
  const loaded = await loadHistory(ownerId);
  assert.equal(loaded.length, 2);
  assert.deepEqual(loaded.map((m) => m.role), ['user', 'assistant']);
  assert.equal(loaded[0].content, 'Find me a room');
  assert.equal(loaded[1].content, 'How many guests?');

  context.after(async () => {
    await pool.query('DELETE FROM assistant_chat_messages WHERE user_id=$1', [ownerId]);
    await pool.query('DELETE FROM users WHERE id=$1', [ownerId]);
  });
});

test('assistant history stores confirmation outcomes and supports clear', async (context) => {
  const ownerId = randomUUID();
  await pool.query(
    `INSERT INTO users(id,first_name,last_name,email,password_hash,phone_number)
     VALUES($1,'History','Outcomes',$2,'test-hash','+63 917 123 4567')`,
    [ownerId, `assistant-outcome-${ownerId}@example.com`],
  );
  await appendMessages(ownerId, [
    { role: 'user', content: 'Find me a room' },
  ]);
  await appendMessages(ownerId, [
    { role: 'assistant', content: 'Please review the confirmation card.' },
    { role: 'assistant', content: 'Your room is booked. Your reference is HTL-TEST-1.' },
  ]);
  const loaded = await loadHistory(ownerId);
  assert.equal(loaded.length, 3);
  assert.equal(loaded[2].content, 'Your room is booked. Your reference is HTL-TEST-1.');

  await clearHistory(ownerId);
  assert.deepEqual(await loadHistory(ownerId), []);

  context.after(async () => {
    await pool.query('DELETE FROM assistant_chat_messages WHERE user_id=$1', [ownerId]);
    await pool.query('DELETE FROM users WHERE id=$1', [ownerId]);
  });
});
