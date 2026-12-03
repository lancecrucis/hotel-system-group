import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../../config/env.js';
import { requireUser } from '../../../middleware/auth.js';
import { route, HttpError } from '../../../shared/utils/http.js';
import { getXenditSession, xenditConfigured } from '../services/xendit.js';
import {
  getPaymentStatusForReference,
  markPaymentSessionPaid,
  markPaymentSessionUnpaid,
} from '../services/fulfillment.js';

export const paymentsRouter = Router();

const webhookSchema = z.object({
  event: z.string(),
  data: z
    .object({
      reference_id: z.string().optional(),
      payment_session_id: z.string().optional(),
      payment_id: z.string().optional().nullable(),
      channel: z.string().optional().nullable(),
    })
    .passthrough(),
});

// Xendit verifies every callback with the x-callback-token from Dashboard → Settings → Developers → Callbacks.
paymentsRouter.post(
  '/webhook',
  route(async (req, res) => {
    const expected = env.XENDIT_CALLBACK_TOKEN;
    if (!expected)
      throw new HttpError(
        501,
        'XENDIT_CALLBACK_TOKEN is not configured in backend/.env, so webhooks are rejected.',
      );
    if (req.headers['x-callback-token'] !== expected)
      throw new HttpError(401, 'Invalid webhook token.');

    const payload = webhookSchema.parse(req.body);
    const reference = payload.data.reference_id;
    if (reference) {
      if (payload.event === 'payment_session.completed')
        await markPaymentSessionPaid(reference, {
          paymentId: payload.data.payment_id,
          channel: payload.data.channel,
        });
      else if (payload.event === 'payment_session.expired')
        await markPaymentSessionUnpaid(
          reference,
          'The payment session expired before payment was completed.',
        );
      else if (payload.event === 'payment.capture')
        await markPaymentSessionPaid(reference, {
          paymentId: payload.data.payment_id,
          channel: payload.data.channel,
        });
    }
    res.json({ received: true });
  }),
);

function publicStatus(row: Awaited<ReturnType<typeof getPaymentStatusForReference>>) {
  return {
    payment: {
      status: row.status,
      amount: row.amount,
      currency: row.currency,
      channel: row.channel,
      payment_link_url: row.payment_link_url,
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

// Status shown on the payment result page. Reconciles straight with Xendit when the
// webhook has not arrived yet (local development cannot receive Xendit callbacks).
paymentsRouter.get(
  '/sessions/:reference',
  requireUser,
  route(async (req, res) => {
    const reference = String(req.params.reference ?? '').trim();
    let row = await getPaymentStatusForReference(reference);
    if (!row || (req.user!.role === 'customer' && row.user_id !== req.user!.id))
      throw new HttpError(404, 'No online payment found for that reservation reference.');

    if (row.status === 'pending' && row.payment_session_id && xenditConfigured()) {
      try {
        const session = await getXenditSession(row.payment_session_id);
        if (session.status === 'COMPLETED') {
          await markPaymentSessionPaid(reference, {
            paymentId: session.payment_id,
            channel: row.channel,
          });
          row = await getPaymentStatusForReference(reference);
        } else if (session.status === 'EXPIRED' || session.status === 'CANCELED') {
          await markPaymentSessionUnpaid(
            reference,
            'The payment session expired before payment was completed.',
          );
          row = await getPaymentStatusForReference(reference);
        }
      } catch {
        // Provider unreachable: fall back to the last status we know about.
      }
    }
    res.json(publicStatus(row));
  }),
);
