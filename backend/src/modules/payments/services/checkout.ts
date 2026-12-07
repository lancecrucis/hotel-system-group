import { env } from '../../../config/env.js';
import { pool } from '../../../config/database.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { HttpError } from '../../../shared/utils/http.js';
import { recordStatus } from '../../reservation-tracking/repositories/reservations.js';
import type { PaymentGateway } from './payment-gateway.js';
import { createPaymentSessionRecord } from './fulfillment.js';

export type CheckoutContact = { name: string; email: string; phone: string };

/**
 * Creates the Xendit session for a reservation that was just created as `pending`
 * and returns the hosted checkout link. If the provider call fails, the pending
 * hold is cancelled so the room is not blocked without a payment path.
 */
export async function createOnlineCheckout(
  reservation: { id: string; reservation_reference: string; total_amount: string | number; deposit_amount?: string | number },
  contact: CheckoutContact,
  gateway: PaymentGateway,
) {
  const base = (env.APP_BASE_URL ?? env.CLIENT_ORIGIN).replace(/\/+$/, '');
  try {
    const session = await gateway.createSession({
      reference: reservation.reservation_reference,
      amount: Number(reservation.deposit_amount ?? reservation.total_amount),
      description: `Reservation ${reservation.reservation_reference} — La Illustrada Hotel`,
      // Session dies before the booking hold (35 min) so payment can never complete
      // for dates that were already released to another guest.
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      customer: contact,
      returnUrl: `${base}/payment/result?reference=${encodeURIComponent(reservation.reservation_reference)}`,
    });
    if (!session.payment_session_id || !session.payment_link_url)
      throw new HttpError(502, 'Payment provider did not return a checkout link. Try again.');
    await createPaymentSessionRecord(pool, {
      reservationId: reservation.id,
      amount: Number(reservation.deposit_amount ?? reservation.total_amount),
      paymentSessionId: session.payment_session_id,
      paymentLinkUrl: session.payment_link_url,
    });
    return {
      status: 'pending' as const,
      payment_session_id: session.payment_session_id,
      payment_link_url: session.payment_link_url,
    };
  } catch (error) {
    await transaction(async (c) => {
      const current = (await c.query('SELECT * FROM reservations WHERE id=$1 FOR UPDATE', [reservation.id])).rows[0];
      if (current?.status === 'pending') {
        await c.query(
          `UPDATE reservations SET status='cancelled', hold_expires_at=NULL, cancelled_at=now(),
            cancellation_reason='Online payment could not be started.', updated_at=now() WHERE id=$1`,
          [reservation.id],
        );
        await recordStatus(c, current, 'cancelled', 'Online payment could not be started. Please try again.');
      }
    });
    throw error;
  }
}
