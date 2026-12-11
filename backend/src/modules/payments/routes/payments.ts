import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../../config/env.js';
import { requireStaff, requireUser } from '../../../middleware/auth.js';
import { route, uuid, HttpError } from '../../../shared/utils/http.js';
import { cancelCheckoutQr, getCheckoutQrState, handleCheckoutQrWebhook, simulateCheckoutQr, startCheckoutQr } from '../services/checkout-qr.js';
import { getPaymentStatusForReference } from '../services/fulfillment.js';
import { checkReturnedPayment, recordPaymentAttempt, validCallbackToken, verifyAndApplyXenditSession } from '../services/verification.js';

export const paymentsRouter = Router();

const webhookSchema = z.object({
  event: z.string(),
  created: z.string().optional(),
  data: z
    .object({
      reference_id: z.string().optional(),
      payment_session_id: z.string().optional(),
      payment_id: z.string().optional().nullable(),
      channel: z.string().optional().nullable(),
    })
    .passthrough(),
});

// Events that can change a payment session's outcome. Others (for example payment.failure:
// the guest may retry within the same session) are acknowledged without changes.
const SETTLING_EVENTS = new Set(['payment_session.completed', 'payment_session.expired', 'payment.capture']);
// Any other payment event (authorization, pending, requires action...) means the guest started
// paying. It is the only evidence accepted for the one-time grace; failures and expiry are not.
const NOT_AN_ATTEMPT = new Set(['payment_session.expired', 'payment.failure']);

// Xendit authenticates every callback with the x-callback-token from Dashboard → Settings → Webhooks.
// The payload only says which session to look at: its status, amount and currency are
// re-read from Xendit's API before anything is marked paid (see verification.ts).
paymentsRouter.post(
  '/webhook',
  route(async (req, res) => {
    const expected = env.XENDIT_CALLBACK_TOKEN;
    if (!expected)
      throw new HttpError(
        501,
        'XENDIT_CALLBACK_TOKEN is not configured in backend/.env, so webhooks are rejected.',
      );
    if (!validCallbackToken(req.headers['x-callback-token'], expected))
      throw new HttpError(401, 'Invalid webhook token.');

    const payload = webhookSchema.parse(req.body);
    // Staff checkout QR Ph (Payments API payment requests). Not ours → booking-deposit flow below.
    let qrOutcome;
    try {
      qrOutcome = await handleCheckoutQrWebhook(payload.event, payload.data);
    } catch {
      throw new HttpError(503, 'Payment verification is temporarily unavailable.');
    }
    if (qrOutcome !== null) {
      res.json({ received: true, outcome: qrOutcome });
      return;
    }
    const lookup = { paymentSessionId: payload.data.payment_session_id ?? null, reference: payload.data.reference_id ?? null };
    if (!NOT_AN_ATTEMPT.has(payload.event)) {
      // When the attempt happened: Xendit's event time, or receipt time if absent/implausible.
      const created = payload.created ? new Date(payload.created) : null;
      const attemptedAt = created && !Number.isNaN(created.getTime()) && created.getTime() <= Date.now() + 60_000 ? created : new Date();
      await recordPaymentAttempt(lookup, payload.event, attemptedAt);
    }
    if (!SETTLING_EVENTS.has(payload.event)) {
      res.json({ received: true, outcome: 'ignored' });
      return;
    }
    let outcome;
    try {
      outcome = await verifyAndApplyXenditSession({
        ...lookup,
        webhookPaymentId: payload.data.payment_id ?? null,
        channel: payload.data.channel ?? null,
      });
    } catch {
      // Could not verify with Xendit right now: a non-2xx makes Xendit retry the delivery.
      throw new HttpError(503, 'Payment verification is temporarily unavailable.');
    }
    res.json({ received: true, outcome });
  }),
);

function publicStatus(row: Awaited<ReturnType<typeof getPaymentStatusForReference>>) {
  return {
    payment: {
      status: row.status,
      state: row.payment_state,
      amount: row.amount,
      currency: row.currency,
      channel: row.channel,
      // A reference is shown only for a verified payment.
      payment_reference: row.status === 'paid' ? row.payment_id : null,
      // Continue Payment only until the fixed deadline; the timer never restarts.
      payment_link_url: row.status === 'pending' && row.reservation_status === 'pending'
        && row.payment_deadline_at && new Date(row.payment_deadline_at).getTime() > Date.now() ? row.payment_link_url : '',
      payment_deadline_at: row.payment_deadline_at,
      grace_until: row.grace_until,
      server_time: new Date().toISOString(),
    },
    reservation: {
      id: row.reservation_uuid,
      reference: row.reservation_reference,
      status: row.reservation_status,
      check_in: row.check_in,
      check_out: row.check_out,
      guest_count: row.guest_count,
      room_type: row.room_type,
      room_number: row.room_number,
      total_amount: row.total_amount,
    },
  };
}

// Status for the payment result page (also on refresh and browser back). Reaching this page
// never marks anything paid: it records the return and re-checks the session with Xendit.
paymentsRouter.get(
  '/sessions/:reference',
  requireUser,
  route(async (req, res) => {
    const reference = String(req.params.reference ?? '').trim();
    let row = await getPaymentStatusForReference(reference);
    if (!row || (req.user!.role === 'customer' && row.user_id !== req.user!.id))
      throw new HttpError(404, 'No online payment found for that reservation reference.');
    if (row.status === 'pending' || !row.customer_returned_at) {
      await checkReturnedPayment(reference);
      row = await getPaymentStatusForReference(reference);
    }
    res.set('Cache-Control', 'no-store');
    res.json(publicStatus(row));
  }),
);

// ---------- Staff checkout: Xendit dynamic QR Ph for the outstanding balance ----------
// The secret key never leaves the server; the desk only receives the QR string to render.
const reservationParam = (value: unknown) => uuid.parse(String(value ?? ''));

paymentsRouter.get(
  '/checkout-qr/:reservationId',
  requireStaff,
  route(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await getCheckoutQrState(reservationParam(req.params.reservationId), req.user));
  }),
);

paymentsRouter.post(
  '/checkout-qr/:reservationId',
  requireStaff,
  route(async (req, res) => {
    res.json(await startCheckoutQr(reservationParam(req.params.reservationId), req.user));
  }),
);

paymentsRouter.post(
  '/checkout-qr/:reservationId/cancel',
  requireStaff,
  route(async (req, res) => {
    res.json(await cancelCheckoutQr(reservationParam(req.params.reservationId), req.user));
  }),
);

paymentsRouter.post(
  '/checkout-qr/:reservationId/simulate',
  requireStaff,
  route(async (req, res) => {
    res.json(await simulateCheckoutQr(reservationParam(req.params.reservationId), req.user));
  }),
);
