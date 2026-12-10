import { useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock3, Loader2, RotateCw } from 'lucide-react';
import { ErrorBox, Loading } from '../../../components/ui/common';
import { useQuery } from '../../../hooks/useQuery';
import { Button } from '@/components/ui/button';
import { dateLabel, money } from '../../../utils/format';
import { downloadPdf } from '../../../services/client';
import { PaymentCountdown } from '../components/PaymentCountdown';

type PaymentResultData = {
  payment: {
    status: 'pending' | 'paid' | 'failed' | 'expired' | 'needs_review';
    state: 'paid' | 'pending_verification' | 'awaiting_payment' | 'expired' | 'failed';
    payment_reference: string | null;
    payment_deadline_at: string | null;
    grace_until: string | null;
    server_time: string;
    amount: string;
    currency: string;
    channel: string;
    payment_link_url: string;
  };
  reservation: {
    id: string;
    reference: string;
    status: string;
    check_in: string;
    check_out: string;
    guest_count: number;
    room_type: string;
    room_number: string;
    total_amount: string;
  };
};

/** Landing page after checkout; reconciles the payment session and reservation. */
export function PaymentResult() {
  const [params] = useSearchParams();
  const reference = (params.get('reference') ?? '').trim();
  // Keep polling only while the outcome is open. The server decides every state from
  // Xendit's verified status; this page never infers success from having been redirected.
  const lastGood = useRef<PaymentResultData | null>(null);
  const settled = ['paid', 'expired', 'failed'].includes(lastGood.current?.payment.state ?? '');
  const query = useQuery<PaymentResultData>(
    reference ? `/payments/sessions/${encodeURIComponent(reference)}` : '/payments/sessions/missing',
    settled ? 0 : 4000,
  );
  // A failed refresh (network blip, back navigation) keeps the last verified status
  // instead of falling back to "not paid".
  if (query.data) lastGood.current = query.data;
  const data = query.data ?? lastGood.current;
  const payment = data?.payment;
  const reservation = data?.reservation;
  const returned = payment?.state === 'paid' && ['expired','cancelled','no_show'].includes(reservation?.status ?? '');
  const paid = payment?.state === 'paid' && !returned;
  const verifying = payment?.state === 'pending_verification';
  const pending = payment?.state === 'awaiting_payment';
  const failed = payment?.state === 'expired' || payment?.state === 'failed';

  return (
    <div className="mx-auto flex max-w-5xl justify-center px-4 py-8 sm:py-12">
      <div
        role="region"
        aria-label="Payment status"
        className="w-full max-w-[600px] overflow-hidden rounded-2xl border border-border-soft bg-white shadow-[0_10px_28px_rgba(30,45,74,0.06)]"
      >
        <div className="border-b border-border-soft px-5 py-5 sm:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold m-0">Reservation payment</p>
            <h1 className="m-0 mt-2 font-sans text-[28px] font-semibold tracking-tight text-navy">
              {returned ? 'Payment received after release' : paid ? 'Booking confirmed' : verifying ? 'Pending verification' : pending ? 'Waiting for your payment' : failed ? 'Payment not completed' : 'Reservation payment'}
            </h1>
            {reservation && (
              <p className="m-0 mt-1 text-sm text-muted">
                {reservation.room_type}{reservation.room_number ? ' · Room '+reservation.room_number : ''} ·{' '}
                <span className="font-semibold text-navy">{reservation.reference}</span>
              </p>
            )}
          </div>
        </div>

        <div className="px-5 py-6 sm:px-8 sm:py-8">
          {!reference ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <ErrorBox message="Missing reservation reference." />
              <Button asChild><Link to="/rooms">Back to rooms</Link></Button>
            </div>
          ) : query.loading && !data ? (
            <Loading />
          ) : (
            <>
              <ErrorBox message={data ? '' : query.error} />
              {data && query.error && <p className="m-0 mb-4 text-xs text-muted" role="status">Couldn’t refresh just now. Showing the last confirmed status.</p>}

              {paid && (
                <div className="space-y-5" role="status">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-success-bg text-success">
                    <CheckCircle2 size={26} aria-hidden="true" />
                  </span>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    We received <strong className="text-navy">{money(payment.amount)}</strong>
                    {payment.channel ? ` via ${payment.channel.toUpperCase()}` : ''} and your reservation is confirmed.
                    You can view the confirmation under My reservations.
                  </p>
                  {reservation && (
                    <dl className="m-0 w-full divide-y divide-border-soft rounded-xl border border-border-soft bg-surface px-4 py-1 text-sm">
                      <div className="flex justify-between gap-3 py-3">
                        <dt className="text-muted">Stay</dt>
                        <dd className="m-0 text-right font-semibold text-navy">
                          {dateLabel(reservation.check_in)} – {dateLabel(reservation.check_out)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3 py-3">
                        <dt className="text-muted">Guests</dt>
                        <dd className="m-0 font-semibold text-navy">{reservation.guest_count}</dd>
                      </div>
                      <div className="flex justify-between gap-3 py-3">
                        <dt className="text-muted">Booking reference</dt>
                        <dd className="m-0 font-semibold text-navy">{reservation.reference}</dd>
                      </div>
                      {payment.payment_reference && (
                        <div className="flex justify-between gap-3 py-3">
                          <dt className="text-muted">Payment reference</dt>
                          <dd className="m-0 break-all text-right font-semibold text-navy">{payment.payment_reference}</dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-3 py-3">
                        <dt className="text-muted">Amount paid</dt>
                        <dd className="m-0 font-semibold text-navy">{money(payment.amount)}</dd>
                      </div>
                      <div className="flex justify-between gap-3 py-3">
                        <dt className="text-muted">Remaining at property</dt>
                        <dd className="m-0 font-semibold text-navy">{money(Math.max(0, Number(reservation.total_amount) - Number(payment.amount)))}</dd>
                      </div>
                    </dl>
                  )}
                  <div className="flex flex-wrap gap-3 border-t border-border-soft pt-5">
                    <Button asChild><Link to={`/reservations/${reservation?.id ?? ''}`}>View my reservation</Link></Button>
                    {reservation && <Button variant="outline" onClick={() => void downloadPdf(`/reservations/${reservation.id}/confirmation.pdf`, `confirmation-${reservation.reference}.pdf`)}>Download confirmation</Button>}
                    <Button asChild variant="outline"><Link to="/rooms">Back to rooms</Link></Button>
                  </div>
                </div>
              )}

               {returned && <p role="status">Your stay is {reservation?.status}. <Link className="underline" to={'/reservations/'+reservation?.id}>Track the deposit return</Link></p>}
              {verifying && (
                <div className="flex flex-col items-center gap-3 text-center" role="status">
                  <span className="grid h-16 w-16 place-items-center rounded-full bg-gold/15 text-gold">
                    {query.loading ? <Loader2 size={30} className="animate-spin" /> : <Clock3 size={30} />}
                  </span>
                  <h2 className="m-0 font-sans text-xl font-semibold text-navy">We’re verifying your payment with Xendit</h2>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    Your room stays held while we confirm. If you completed payment, <strong className="text-navy">please don’t pay again</strong>; this page updates automatically, usually within a few minutes.
                  </p>
                  <p className="m-0 text-xs text-muted">
                    {money(payment.amount)} · reference <span className="font-semibold text-navy">{reservation?.reference}</span>
                  </p>
                  {payment.payment_deadline_at && reservation?.status === 'pending' && (
                    <div className="w-full text-left">
                      <PaymentCountdown deadline={payment.payment_deadline_at} graceUntil={payment.grace_until} serverTime={payment.server_time}
                        paymentLink={payment.payment_link_url} onElapsed={() => query.reload()} />
                    </div>
                  )}
                  <div className="mt-1 flex w-full flex-col gap-2.5">
                    <Button variant="outline" onClick={() => query.reload()}>
                      <RotateCw size={15} /> Check again
                    </Button>
                    <Button asChild variant="ghost" className="w-full"><Link to="/reservations">Go to my reservations</Link></Button>
                  </div>
                </div>
              )}

              {pending && (
                <div className="flex flex-col items-center gap-3 text-center" role="status">
                  <span className="grid h-16 w-16 place-items-center rounded-full bg-gold/15 text-gold">
                    {query.loading ? <Loader2 size={30} className="animate-spin" /> : <Clock3 size={30} />}
                  </span>
                  <h2 className="m-0 font-sans text-xl font-semibold text-navy">Payment not received yet</h2>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    Xendit hasn’t confirmed a payment for this booking. Complete payment to confirm your stay; this page updates automatically.
                  </p>
                  <p className="m-0 text-xs text-muted">
                    {money(payment.amount)} · reference <span className="font-semibold text-navy">{reservation?.reference}</span>
                  </p>
                  {payment.payment_deadline_at && (
                    <div className="w-full text-left">
                      <PaymentCountdown deadline={payment.payment_deadline_at} graceUntil={payment.grace_until} serverTime={payment.server_time}
                        paymentLink={payment.payment_link_url} onElapsed={() => query.reload()} />
                    </div>
                  )}
                  <div className="mt-1 flex w-full flex-col gap-2.5">
                    <Button variant="outline" onClick={() => query.reload()}>
                      <RotateCw size={15} /> Check payment status
                    </Button>
                    <Button asChild variant="outline" className="w-full"><Link to="/rooms">Back to rooms</Link></Button>
                  </div>
                  <p className="m-0 text-[11px] text-muted">Status refreshes automatically every few seconds.</p>
                </div>
              )}

              {failed && (
                <div className="flex flex-col items-center gap-3 text-center" role="status">
                  <span className="grid h-16 w-16 place-items-center rounded-full bg-danger-bg text-danger">
                    <AlertTriangle size={30} />
                  </span>
                  <h2 className="m-0 font-sans text-xl font-semibold text-navy">Payment not completed</h2>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    The payment window closed before payment was completed, so the dates were released.{' '}
                    If your payment method shows a charge, contact reception with your booking reference.
                  </p>
                  <div className="mt-1 flex w-full flex-col gap-2.5">
                    <Button asChild className="w-full"><Link to="/rooms">Book another stay</Link></Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
