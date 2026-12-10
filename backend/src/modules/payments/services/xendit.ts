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
