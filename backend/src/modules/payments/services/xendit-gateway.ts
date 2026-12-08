import type { PaymentGateway } from './payment-gateway.js';
import type { CreateSessionInput, PaymentSession } from './payment-gateway.js';
import { XenditSessionClient } from './xendit.js';

/** Converts the project's gateway contract to the provider-specific client API. */
export class XenditPaymentGateway implements PaymentGateway {
  constructor(private readonly client: XenditSessionClient = new XenditSessionClient()) {}

  createSession(input: CreateSessionInput): Promise<PaymentSession> {
    return this.client.createHostedSession(input);
  }
}

export const xenditGateway: PaymentGateway = new XenditPaymentGateway();
