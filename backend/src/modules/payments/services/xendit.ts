import { env } from '../../../config/env.js';
import { HttpError } from '../../../shared/utils/http.js';
import type { CreateSessionInput } from './payment-gateway.js';

const API_BASE = 'https://api.xendit.co';

export type XenditSessionStatus = 'ACTIVE' | 'COMPLETED' | 'EXPIRED' | 'CANCELED';

export type XenditSession = {
  payment_session_id: string;
  reference_id?: string;
  status: XenditSessionStatus;
  payment_link_url?: string | null;
  payment_id?: string | null;
  amount?: number;
  currency?: string;
};

export function xenditConfigured() {
  return Boolean(env.XENDIT_SECRET_KEY);
}

/** Channels shown on the Xendit-hosted page. Empty = every channel activated on the account. */
function configuredChannels() {
  return (env.XENDIT_PAYMENT_CHANNELS ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
}

async function xenditFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!xenditConfigured())
    throw new HttpError(503, 'Online payment is not configured. Add XENDIT_SECRET_KEY to backend/.env.');
  const response = await fetch(`${API_BASE}${path}`, {
    signal: AbortSignal.timeout(10_000),
    ...init,
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.XENDIT_SECRET_KEY}:`).toString('base64')}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  const body = (await response.json().catch(() => null)) as
    | { message?: string; error_code?: string; errors?: { message?: string }[] }
    | null;
  if (!response.ok) {
    if (body?.error_code === 'INVALID_URL')
      throw new HttpError(
        502,
        'Xendit rejected the return URL. Set APP_BASE_URL in backend/.env to an HTTPS address (for local testing, an HTTPS tunnel such as ngrok).',
      );
    const detail = body?.errors?.[0]?.message || body?.message || `Xendit request failed (${response.status}).`;
    throw new HttpError(502, `Payment provider error: ${detail}`);
  }
  return body as T;
}

function splitName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { given_names: parts[0] ?? 'Guest', surname: parts[0] ?? 'Guest' };
  return { given_names: parts.slice(0, -1).join(' '), surname: parts.at(-1)! };
}

function customerPayload(input: CreateSessionInput['customer'], bookingReference: string) {
  const phone = input.phone.replace(/[\s()-]/g, '');
  const names = splitName(input.name);
  // Must be unique per booking — reusing a guest's name collides across reservations.
  const referenceId = bookingReference.replace(/[^a-zA-Z0-9]/g, '').slice(0, 60) || 'GUESTBOOKING';
  return {
    reference_id: referenceId,
    type: 'INDIVIDUAL' as const,
    // The hosted checkout caps customer fields, so drop anything out of range instead of failing.
    ...(input.email && input.email.length <= 50 ? { email: input.email } : {}),
    ...( /^\+\d{10,15}$/.test(phone) ? { mobile_number: phone } : {}),
    individual_detail: names,
  };
}

export async function createXenditSession(input: CreateSessionInput): Promise<XenditSession> {
  const payload: Record<string, unknown> = {
    reference_id: input.reference,
    session_type: 'PAY',
    mode: 'PAYMENT_LINK',
    amount: input.amount,
    currency: 'PHP',
    country: 'PH',
    capture_method: 'AUTOMATIC',
    locale: 'en',
    description: input.description.slice(0, 1000),
    customer: customerPayload(input.customer, input.reference),
  };
  // Xendit only accepts HTTPS return URLs; without them the guest returns via the
  // site's pending-booking "Complete payment" link instead of an automatic redirect.
  if (input.returnUrl.startsWith('https://')) {
    payload.success_return_url = input.returnUrl;
    payload.cancel_return_url = input.returnUrl;
  }
  const channels = configuredChannels();
  if (channels.length) payload.allowed_payment_channels = channels;
  if (input.expiresAt) payload.expires_at = input.expiresAt.toISOString();
  return xenditFetch<XenditSession>('/sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getXenditSession(paymentSessionId: string): Promise<XenditSession> {
  return xenditFetch<XenditSession>(`/sessions/${encodeURIComponent(paymentSessionId)}`);
}

/** Provider-specific API used by the payment gateway adapter. */
export class XenditSessionClient {
  createHostedSession(input: CreateSessionInput): Promise<XenditSession> {
    return createXenditSession(input);
  }
}

/* ---------- Payments API v3: dynamic QR Ph (staff checkout balance) ---------- */

const PAYMENTS_API_VERSION = { 'api-version': '2024-11-11' };

/**
 * Payments API call with a clear error for the desk: network failures and timeouts become
 * readable 504s instead of a generic 500, and an empty reply is never treated as success.
 */
async function paymentsApiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let body: T;
  try {
    body = await xenditFetch<T>(path, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const cause = (error as { cause?: { code?: string } }).cause?.code;
    const reason = (error as Error)?.name === 'TimeoutError' ? 'the request timed out' : cause ?? (error as Error)?.message ?? 'network error';
    console.error('Xendit Payments API request failed:', path, error);
    throw new HttpError(504, `Could not reach Xendit (${reason}). Check the server's internet connection and try again.`);
  }
  if (!body || typeof body !== 'object') throw new HttpError(502, 'Xendit returned an empty response. Try again.');
  return body;
}

export type XenditPaymentRequestStatus =
  | 'ACCEPTING_PAYMENTS'
  | 'REQUIRES_ACTION'
  | 'AUTHORIZED'
  | 'CANCELED'
  | 'EXPIRED'
  | 'SUCCEEDED'
  | 'FAILED';

export type XenditPaymentRequest = {
  payment_request_id: string;
  reference_id?: string;
  status: XenditPaymentRequestStatus;
  request_amount?: number;
  currency?: string;
  channel_code?: string;
  latest_payment_id?: string | null;
  failure_code?: string | null;
  channel_properties?: { expires_at?: string } | null;
  actions?: { type?: string; descriptor?: string; value?: string }[];
};

/** True for Xendit test-mode keys; only then may the desk simulate a QR payment. */
export function xenditTestMode() {
  return Boolean(env.XENDIT_SECRET_KEY?.startsWith('xnd_development_'));
}

/** The QR Ph string to render, from the payment request's PRESENT_TO_CUSTOMER action. */
export function qrStringOf(request: XenditPaymentRequest) {
  return request.actions?.find((action) => action.descriptor === 'QR_STRING')?.value ?? '';
}

export async function createQrPhPaymentRequest(input: {
  reference: string;
  amount: number;
  description: string;
  metadata: Record<string, string>;
}): Promise<XenditPaymentRequest> {
  return paymentsApiFetch<XenditPaymentRequest>('/v3/payment_requests', {
    method: 'POST',
    // Same reference on a retried call = same payment request at Xendit, never a second QR.
    headers: { ...PAYMENTS_API_VERSION, 'idempotency-key': input.reference },
    body: JSON.stringify({
      reference_id: input.reference,
      type: 'PAY',
      country: 'PH',
      currency: 'PHP',
      request_amount: input.amount,
      capture_method: 'AUTOMATIC',
      channel_code: 'QRPH',
      // QR Ph does not support a custom expiry; the desk enforces its own and cancels the old QR.
      channel_properties: {},
      description: input.description.slice(0, 1000),
      metadata: input.metadata,
    }),
  });
}

export async function getPaymentRequest(paymentRequestId: string): Promise<XenditPaymentRequest> {
  return paymentsApiFetch<XenditPaymentRequest>(`/v3/payment_requests/${encodeURIComponent(paymentRequestId)}`, {
    headers: PAYMENTS_API_VERSION,
  });
}

export async function cancelPaymentRequest(paymentRequestId: string): Promise<XenditPaymentRequest> {
  return paymentsApiFetch<XenditPaymentRequest>(`/v3/payment_requests/${encodeURIComponent(paymentRequestId)}/cancel`, {
    method: 'POST',
    headers: PAYMENTS_API_VERSION,
  });
}

/** Test mode only: Xendit then sends the normal payment webhook, which is verified as usual. */
export async function simulatePaymentRequest(paymentRequestId: string, amount: number) {
  return paymentsApiFetch<{ status: string; message?: string }>(
    `/v3/payment_requests/${encodeURIComponent(paymentRequestId)}/simulate`,
    { method: 'POST', headers: PAYMENTS_API_VERSION, body: JSON.stringify({ amount }) },
  );
}
