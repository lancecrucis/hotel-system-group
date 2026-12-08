import assert from 'node:assert/strict';
import test from 'node:test';
import { XenditPaymentGateway } from '../../src/modules/payments/services/xendit-gateway.js';
import type { XenditSessionClient } from '../../src/modules/payments/services/xendit.js';

test('adapter translates the gateway call to the Xendit client', async () => {
  const input = {
    reference: 'REF-1', amount: 100, description: 'Deposit',
    customer: { name: 'Guest', email: 'guest@example.test', phone: '+639001234567' },
    returnUrl: 'https://example.test/payment/result',
  };
  let received: typeof input | undefined;
  const client = {
    createHostedSession: async (value: typeof input) => {
      received = value;
      return { payment_session_id: 'ps-1', status: 'ACTIVE' as const, payment_link_url: 'https://pay.example.test/1' };
    },
  } satisfies XenditSessionClient;

  const session = await new XenditPaymentGateway(client).createSession(input);
  assert.equal(received, input);
  assert.equal(session.payment_session_id, 'ps-1');
  assert.equal(session.payment_link_url, 'https://pay.example.test/1');
});
