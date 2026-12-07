import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock3, Loader2, RotateCw, X } from 'lucide-react';
import { ErrorBox, Loading } from '../../../components/ui/common';
import { useQuery } from '../../../hooks/useQuery';
import { Button } from '@/components/ui/button';
import { dateLabel, money } from '../../../utils/format';

type PaymentResultData = {
  payment: {
    status: 'pending' | 'paid' | 'failed' | 'expired';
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

/**
 * Landing page after Xendit checkout: a confirmation popup over the site that
 * reconciles the session with Xendit (auto-books on success) and links to the reservation.
 */
export function PaymentResult() {
  const [params] = useSearchParams();
  const reference = (params.get('reference') ?? '').trim();
  const query = useQuery<PaymentResultData>(
    reference ? `/payments/sessions/${encodeURIComponent(reference)}` : '/payments/sessions/missing',
    4000,
  );
  const payment = query.data?.payment;
  const reservation = query.data?.reservation;
  const returned = payment?.status === 'paid' && ['expired','cancelled','no_show'].includes(reservation?.status ?? '');
  const paid = payment?.status === 'paid' && !returned;
  const pending = payment?.status === 'pending' && reservation?.status==='pending';
  const failed = !returned && !paid && !pending && Boolean(payment);

  return (
    <div className="mx-auto flex justify-center py-6">
      <div
        role="region"
        aria-label="Payment status"
        className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-border bg-white shadow-[0_30px_90px_rgba(18,26,44,.45)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border bg-surface px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold m-0">Reservation payment</p>
            <h1 className="m-0 mt-1 font-sans text-xl font-semibold text-navy">
              {returned ? 'Payment received after release' : paid ? 'Booking confirmed' : pending ? 'Confirming your payment' : failed ? 'Payment not completed' : 'Reservation payment'}
            </h1>
            {reservation && (
              <p className="m-0 mt-1 text-sm text-muted">
                {reservation.room_type}{reservation.room_number ? ' · Room '+reservation.room_number : ''} ·{' '}
                <span className="font-semibold text-navy">{reservation.reference}</span>
              </p>
            )}
          </div>
          <Button asChild size="iconSm" variant="ghost" className="shrink-0">
            <Link to="/rooms" aria-label="Close"><X size={18} /></Link>
          </Button>
        </div>

        <div className="px-6 py-6">
          {!reference ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <ErrorBox message="Missing reservation reference." />
              <Button asChild><Link to="/rooms">Back to rooms</Link></Button>
            </div>
          ) : query.loading && !query.data ? (
            <Loading />
          ) : (
            <>
              <ErrorBox message={query.error} />

              {paid && (
                <div className="flex flex-col items-center gap-3 text-center" role="status">
                  <span className="grid h-16 w-16 place-items-center rounded-full bg-success text-white">
                    <CheckCircle2 size={32} />
                  </span>
                  <h2 className="m-0 font-sans text-2xl font-semibold text-navy">Your room is booked!</h2>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    We received <strong className="text-navy">{money(payment.amount)}</strong>
                    {payment.channel ? ` via ${payment.channel.toUpperCase()}` : ''} and your reservation is confirmed.
                    A confirmation was sent to your email.
                  </p>
                  {reservation && (
                    <dl className="m-0 w-full rounded-xl border border-border bg-surface p-4 text-left text-xs">
                      <div className="flex justify-between gap-3 py-1">
                        <dt className="text-muted">Stay</dt>
                        <dd className="m-0 text-right font-semibold text-navy">
                          {dateLabel(reservation.check_in)} – {dateLabel(reservation.check_out)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3 py-1">
                        <dt className="text-muted">Guests</dt>
                        <dd className="m-0 font-semibold text-navy">{reservation.guest_count}</dd>
                      </div>
                      <div className="flex justify-between gap-3 py-1">
                        <dt className="text-muted">Booking reference</dt>
                        <dd className="m-0 font-semibold text-navy">{reservation.reference}</dd>
                      </div>
                      <div className="flex justify-between gap-3 py-1">
                        <dt className="text-muted">Amount paid</dt>
                        <dd className="m-0 font-semibold text-navy">{money(payment.amount)}</dd>
                      </div>
                      <div className="flex justify-between gap-3 py-1">
                        <dt className="text-muted">Remaining at property</dt>
                        <dd className="m-0 font-semibold text-navy">{money(Math.max(0, Number(reservation.total_amount) - Number(payment.amount)))}</dd>
                      </div>
                    </dl>
                  )}
                  <div className="mt-1 flex w-full flex-col gap-2.5">
                    <Button asChild variant="secondary" className="w-full"><Link to={`/reservations/${reservation?.id ?? ''}`}>View my reservation</Link></Button>
                    <Button asChild variant="outline" className="w-full"><Link to="/rooms">Back to rooms</Link></Button>
                  </div>
                </div>
              )}

               {returned && <p role="status">Your stay is {reservation?.status}. <Link className="underline" to={'/reservations/'+reservation?.id}>Track the deposit return</Link></p>}
              {pending && (
                <div className="flex flex-col items-center gap-3 text-center" role="status">
                  <span className="grid h-16 w-16 place-items-center rounded-full bg-gold/15 text-gold">
                    {query.loading ? <Loader2 size={30} className="animate-spin" /> : <Clock3 size={30} />}
                  </span>
                  <h2 className="m-0 font-sans text-xl font-semibold text-navy">Finishing your booking…</h2>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    {query.loading
                      ? 'Checking your payment with Xendit…'
                      : 'We haven’t received a payment confirmation yet. If you completed payment, this page will update automatically.'}
                  </p>
                  <p className="m-0 text-xs text-muted">
                    {money(payment.amount)} · reference <span className="font-semibold text-navy">{reservation?.reference}</span>
                  </p>
                  <div className="mt-1 flex w-full flex-col gap-2.5">
                    {payment.payment_link_url && (
                      <Button asChild className="w-full"><a href={payment.payment_link_url}>Complete payment</a></Button>
                    )}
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
