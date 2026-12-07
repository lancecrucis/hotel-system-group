export type CreateSessionInput = {
  reference: string;
  amount: number;
  description: string;
  customer: { name: string; email: string; phone: string };
  returnUrl: string;
  expiresAt?: Date;
};

export type PaymentSession = {
  payment_session_id: string;
  payment_link_url?: string | null;
};

/** Narrow contract needed by the checkout workflow. */
export interface PaymentGateway {
  createSession(input: CreateSessionInput): Promise<PaymentSession>;
}
