import { timingSafeEqual } from 'node:crypto';
import { pool } from '../../../config/database.js';
import { getXenditSession, xenditConfigured, type XenditSession } from './xendit.js';
import {
  grantPaymentGrace,
  markPaymentSessionNeedsReview,
  markPaymentSessionPaid,
  markPaymentSessionUnpaid,
} from './fulfillment.js';

/** Longest a room stays held past the deadline while Xendit cannot confirm the outcome. */
const UNCERTAIN_HOLD_CAP_MINUTES = 60;

/** Constant-time check of Xendit's x-callback-token header. */
export function validCallbackToken(received: unknown, expected: string) {
  if (typeof received !== 'string') return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

type LocalSession = {
  id: string;
  payment_session_id: string | null;
  amount: string;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'needs_review';
  reservation_reference: string;
  payment_deadline_at: Date | null;
  grace_until: Date | null;
};

export type VerificationOutcome =
  | 'paid'
  | 'already_paid'
  | 'expired'
  | 'still_open'
  | 'grace'
  | 'needs_review'
  | 'unknown_session';

async function findLocalSession(lookup: { paymentSessionId?: string | null; reference?: string | null }) {
  // Prefer the provider's session id; fall back to our booking reference.
  const result = await pool.query(
    `SELECT ps.id,ps.payment_session_id,ps.amount,ps.currency,ps.status,ps.payment_deadline_at,ps.grace_until,r.reservation_reference
       FROM payment_sessions ps JOIN reservations r ON r.id=ps.reservation_id
      WHERE ($1::text IS NOT NULL AND ps.payment_session_id=$1)
         OR ($1::text IS NULL AND $2::text IS NOT NULL AND r.reservation_reference=$2)
      LIMIT 1`,
    [lookup.paymentSessionId ?? null, lookup.reference ?? null],
  );
  return result.rows[0] as LocalSession | undefined;
}

/** Checks that Xendit's completed session is exactly the payment we asked for. */
function mismatch(local: LocalSession, remote: XenditSession): string | null {
  if (remote.payment_session_id && remote.payment_session_id !== local.payment_session_id)
    return 'Xendit returned a different payment session.';
  if (remote.reference_id !== undefined && remote.reference_id !== local.reservation_reference)
    return `Xendit reference ${remote.reference_id ?? '(none)'} does not match booking ${local.reservation_reference}.`;
  if (remote.amount === undefined || Math.round(Number(remote.amount) * 100) !== Math.round(Number(local.amount) * 100))
    return `Xendit amount ${remote.amount ?? '(none)'} does not match the expected ${Number(local.amount).toFixed(2)}.`;
  if ((remote.currency ?? '').toUpperCase() !== local.currency.toUpperCase())
    return `Xendit currency ${remote.currency ?? '(none)'} does not match ${local.currency}.`;
  return null;
}

/**
 * The only way an online payment becomes Paid: ask Xendit for the session's real status,
 * verify amount, currency, reference and payment id, then apply it. Webhook payload
 * fields are never trusted for status; a webhook only tells us which session to check.
 * Throws if Xendit cannot be reached, so webhook deliveries are retried.
 */
export async function verifyAndApplyXenditSession(lookup: {
  paymentSessionId?: string | null;
  reference?: string | null;
  /** payment_id from an authenticated webhook; used only if Xendit confirms completion. */
  webhookPaymentId?: string | null;
  channel?: string | null;
}): Promise<VerificationOutcome> {
  const local = await findLocalSession(lookup);
  if (!local || !local.payment_session_id) return 'unknown_session';
  if (local.status === 'paid') return 'already_paid';

  let remote: XenditSession;
  try {
    remote = await getXenditSession(local.payment_session_id);
  } catch (error) {
    await pool.query('UPDATE payment_sessions SET last_checked_at=now(),last_verification_error=$2 WHERE id=$1', [
      local.id, String((error as Error).message).slice(0, 500),
    ]);
    throw error;
  }
  await pool.query("UPDATE payment_sessions SET last_checked_at=now(),last_verification_error='' WHERE id=$1", [local.id]);

  if (remote.status === 'COMPLETED') {
    const problem = mismatch(local, remote);
    const paymentId = remote.payment_id || lookup.webhookPaymentId || null;
    if (problem || !paymentId) {
      await markPaymentSessionNeedsReview(local.reservation_reference, problem ?? 'Xendit reported completion without a payment id.');
      return 'needs_review';
    }
    const result = await markPaymentSessionPaid(local.reservation_reference, { paymentId, channel: lookup.channel ?? null });
    return 'alreadyPaid' in result && result.alreadyPaid ? 'already_paid' : 'paid';
  }
  if (remote.status === 'EXPIRED' || remote.status === 'CANCELED') {
    // A verified in-flight payment keeps its one-time grace: wait for Xendit's final answer.
    if (remote.status === 'EXPIRED' && local.grace_until && new Date(local.grace_until).getTime() > Date.now()) {
      await keepHoldWhileUncertain(local);
      return 'grace';
    }
    await markPaymentSessionUnpaid(
      local.reservation_reference,
      remote.status === 'CANCELED' ? 'The payment was cancelled before it was completed.' : 'The payment session expired before payment was completed.',
    );
    return 'expired';
  }
  // ACTIVE: not paid yet (abandoned, failed attempt, or still in progress). Close to or after the
  // deadline, nonpayment is not confirmed yet, so keep the room reserved in short steps; Xendit's
  // EXPIRED answer then releases it immediately (above). This leaves no gap at the deadline.
  if (local.payment_deadline_at && new Date(local.payment_deadline_at).getTime() <= Date.now() + 2 * 60_000) {
    if (Date.now() < new Date(local.payment_deadline_at).getTime() + UNCERTAIN_HOLD_CAP_MINUTES * 60_000) await keepHoldWhileUncertain(local);
    else await releaseAtCap(local.reservation_reference);
  }
  return 'still_open';
}

/**
 * Outcome uncertain after the deadline (Xendit still settling or unreachable): keep the room
 * reserved in short steps, never beyond the cap, so a hold can't last indefinitely.
 */
async function keepHoldWhileUncertain(local: Pick<LocalSession, 'reservation_reference' | 'payment_deadline_at'>) {
  if (!local.payment_deadline_at) return;
  await pool.query(
    `UPDATE reservations SET hold_expires_at=least(now()+interval '2 minutes',$2::timestamptz+($3::int*interval '1 minute')),updated_at=now()
      WHERE reservation_reference=$1 AND status='pending' AND hold_expires_at < now()+interval '2 minutes'
        AND now() < $2::timestamptz+($3::int*interval '1 minute')`,
    [local.reservation_reference, local.payment_deadline_at, UNCERTAIN_HOLD_CAP_MINUTES],
  );
}

/** Hold cap reached without Xendit confirming either way: release, but keep checking for a late success. */
async function releaseAtCap(reference: string) {
  await markPaymentSessionUnpaid(reference,
    'We could not confirm a payment before the hold limit, so the dates were released. If you were charged, the payment will be confirmed or refunded automatically.');
  await pool.query(`UPDATE payment_sessions ps SET last_verification_error='unverified: released at hold cap'
    FROM reservations r WHERE r.id=ps.reservation_id AND r.reservation_reference=$1 AND ps.status='expired'`, [reference]);
}

/**
 * Authenticated Xendit webhook for a payment attempt on this session. Used only as evidence
 * for the one-time grace: the attempt must have started before the payment deadline.
 */
export async function recordPaymentAttempt(
  lookup: { paymentSessionId?: string | null; reference?: string | null },
  event: string,
  attemptedAt: Date,
) {
  const local = await findLocalSession(lookup);
  if (!local || local.status !== 'pending') return false;
  return (await grantPaymentGrace(local.reservation_reference, `Xendit ${event}`, attemptedAt)).granted;
}

/**
 * Background reconciler: settles online payments whose webhook never arrived (local
 * development, outages, customers who never returned to the site). Runs every minute.
 * Holds are checked before they expire, so a captured payment is never released as unpaid.
 */
export async function reconcileOnlinePayments(limit = 20) {
  if (!xenditConfigured()) return 0;
  const due = await pool.query(
    `SELECT ps.payment_session_id,ps.status,ps.payment_deadline_at,r.reservation_reference
       FROM payment_sessions ps JOIN reservations r ON r.id=ps.reservation_id
      WHERE ps.payment_session_id IS NOT NULL AND ps.created_at > now()-interval '24 hours'
        AND (ps.last_checked_at IS NULL OR ps.last_checked_at < now()-interval '25 seconds')
        AND (
          (ps.status='pending' AND (ps.customer_returned_at IS NOT NULL OR r.status<>'pending' OR r.hold_expires_at IS NULL
             OR r.hold_expires_at < now()+interval '5 minutes' OR ps.payment_deadline_at <= now()))
          -- Released without Xendit's answer (cap reached): keep checking for a late success.
          OR (ps.status='expired' AND ps.last_verification_error LIKE 'unverified:%'))
      ORDER BY ps.payment_deadline_at NULLS FIRST
      LIMIT $1`,
    [limit],
  );
  let processed = 0;
  for (const row of due.rows) {
    try {
      await verifyAndApplyXenditSession({ paymentSessionId: row.payment_session_id });
    } catch {
      if (row.status !== 'pending') continue;
      // Xendit unreachable: keep the room reserved (Pending verification) up to the cap,
      // then release it. A payment that turns out successful later is still confirmed if the
      // dates are free, or refunded (see markPaymentSessionPaid).
      const deadline = row.payment_deadline_at ? new Date(row.payment_deadline_at) : null;
      if (deadline && Date.now() < deadline.getTime() + UNCERTAIN_HOLD_CAP_MINUTES * 60_000)
        await keepHoldWhileUncertain({ reservation_reference: row.reservation_reference, payment_deadline_at: deadline });
      else await releaseAtCap(row.reservation_reference);
    }
    processed += 1;
  }
  return processed;
}

/** Customer returned from Xendit (or refreshed / navigated back): record it and verify. */
export async function checkReturnedPayment(reference: string) {
  const local = await findLocalSession({ reference });
  if (!local) return;
  await pool.query('UPDATE payment_sessions SET customer_returned_at=coalesce(customer_returned_at,now()) WHERE id=$1', [local.id]);
  if (local.status !== 'pending' || !xenditConfigured()) return;
  const recent = await pool.query(
    "SELECT 1 FROM payment_sessions WHERE id=$1 AND last_checked_at > now()-interval '3 seconds'",
    [local.id],
  );
  if (recent.rowCount) return; // Throttle provider calls from page polling.
  try {
    await verifyAndApplyXenditSession({ paymentSessionId: local.payment_session_id });
  } catch {
    // Unreachable: the page shows Pending verification; the reconciler retries.
  }
}
