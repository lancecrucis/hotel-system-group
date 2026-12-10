/**
 * Compares every online payment session with Xendit and reports disagreements.
 *
 *   npm run payments:reconcile                 report only (default, changes nothing)
 *   npm run payments:reconcile -- --apply      apply the safe fixes listed below
 *   npm run payments:reconcile -- --days=90    limit to sessions created in the last 90 days
 *
 * Safe fixes with --apply:
 *  - Xendit COMPLETED with matching amount/currency/reference, but not recorded here:
 *    recorded through the normal verified path (a booking whose hold was already
 *    released gets a refund ticket, as for any late payment).
 *  - Recorded as paid here but NOT completed at Xendit, or paid with a made-up
 *    "ps-..." reference: flagged for staff review (history entry + team notification).
 *    Historical payments are never deleted or reversed automatically.
 */
import { pool } from '../src/config/database.js';
import { getXenditSession, xenditConfigured } from '../src/modules/payments/services/xendit.js';
import { verifyAndApplyXenditSession } from '../src/modules/payments/services/verification.js';
import { notifyReservationTeam } from '../src/modules/reservation-tracking/repositories/reservations.js';

const apply = process.argv.includes('--apply');
const days = Number(process.argv.find((arg) => arg.startsWith('--days='))?.split('=')[1] ?? 3650);

type Row = {
  reservation_id: string;
  reservation_reference: string;
  reservation_type: string;
  reservation_status: string;
  payment_session_id: string | null;
  payment_id: string | null;
  amount: string;
  currency: string;
  status: string;
  online_payments: string[] | null;
};

async function flag(row: Row, problem: string) {
  const already = await pool.query(
    "SELECT 1 FROM reservation_status_history WHERE reservation_id=$1 AND new_status='payment_review_required' AND reason=$2",
    [row.reservation_id, `Reconciliation: ${problem}`],
  );
  if (already.rowCount) return;
  await pool.query(
    'INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason) VALUES($1,$2,$3,$4)',
    [row.reservation_id, row.reservation_status, 'payment_review_required', `Reconciliation: ${problem}`],
  );
  await notifyReservationTeam(pool, { id: row.reservation_id, reservation_reference: row.reservation_reference, reservation_type: row.reservation_type }, 'Online payment needs review', problem);
}

async function main() {
  if (!xenditConfigured()) throw new Error('Set XENDIT_SECRET_KEY in backend/.env to reconcile with Xendit.');
  const rows = (await pool.query(
    `SELECT ps.reservation_id,r.reservation_reference,r.reservation_type,r.status AS reservation_status,
            ps.payment_session_id,ps.payment_id,ps.amount,ps.currency,ps.status,
            (SELECT array_agg(p.transaction_reference) FROM payments p WHERE p.reservation_id=r.id
               AND p.payment_method IN ('gcash','maya','qr_ph','card','online')) AS online_payments
       FROM payment_sessions ps JOIN reservations r ON r.id=ps.reservation_id
      WHERE ps.created_at > now() - ($1::int * interval '1 day')
      ORDER BY ps.created_at`,
    [days],
  )).rows as Row[];

  const report: Array<{ booking: string; local: string; xendit: string; finding: string; action: string }> = [];
  for (const row of rows) {
    const fake = (row.online_payments ?? []).filter((ref) => ref.startsWith('ps-'));
    let remoteStatus = 'unknown';
    let remote: Awaited<ReturnType<typeof getXenditSession>> | null = null;
    try {
      if (row.payment_session_id) {
        remote = await getXenditSession(row.payment_session_id);
        remoteStatus = remote.status;
      } else remoteStatus = 'no session id';
    } catch (error) {
      remoteStatus = `error: ${(error as Error).message}`;
    }
    const amountMatches = remote?.amount !== undefined && Math.round(Number(remote.amount) * 100) === Math.round(Number(row.amount) * 100)
      && (remote.currency ?? '').toUpperCase() === row.currency.toUpperCase();

    let finding = 'ok';
    let action = 'none';
    if (row.status === 'paid' && remoteStatus !== 'COMPLETED' && !remoteStatus.startsWith('error')) {
      finding = 'PAID HERE, NOT COMPLETED AT XENDIT';
      if (apply) { await flag(row, `recorded as paid but Xendit reports ${remoteStatus}.`); action = 'flagged for review'; }
    } else if (row.status === 'paid' && remote && !amountMatches) {
      finding = 'PAID HERE, AMOUNT/CURRENCY DIFFERS FROM XENDIT';
      if (apply) { await flag(row, `Xendit amount ${remote.amount} ${remote.currency} differs from ${row.amount} ${row.currency}.`); action = 'flagged for review'; }
    } else if (fake.length) {
      finding = `MADE-UP PAYMENT REFERENCE (${fake.join(', ')})`;
      if (apply) { await flag(row, `payment reference ${fake.join(', ')} was not issued by Xendit.`); action = 'flagged for review'; }
    } else if (row.status !== 'paid' && remoteStatus === 'COMPLETED') {
      finding = 'COMPLETED AT XENDIT, NOT RECORDED HERE';
      if (apply) {
        action = await verifyAndApplyXenditSession({ paymentSessionId: row.payment_session_id }).catch((error) => `failed: ${(error as Error).message}`);
      }
    } else if (row.status === 'pending' && ['EXPIRED', 'CANCELED'].includes(remoteStatus)) {
      finding = 'EXPIRED AT XENDIT, STILL OPEN HERE';
      if (apply) action = await verifyAndApplyXenditSession({ paymentSessionId: row.payment_session_id }).catch((error) => `failed: ${(error as Error).message}`);
    }
    if (finding !== 'ok' || remoteStatus.startsWith('error'))
      report.push({ booking: row.reservation_reference, local: row.status, xendit: remoteStatus, finding, action });
  }
  console.log(`Checked ${rows.length} online payment session(s) ${apply ? 'with --apply' : '(report only; add --apply to fix)'}.`);
  if (report.length) console.table(report);
  else console.log('Every session matches Xendit.');
}

try {
  await main();
} finally {
  await pool.end();
}
