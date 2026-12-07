import type { PaymentGateway } from './payment-gateway.js';
import { createXenditSession } from './xendit.js';

export const xenditGateway: PaymentGateway = {
  createSession: createXenditSession,
};
