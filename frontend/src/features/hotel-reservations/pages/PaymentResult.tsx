import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock3, Loader2, RotateCw } from 'lucide-react';
import { ErrorBox, Loading } from '../../../components/ui/common';
import { useQuery } from '../../../hooks/useQuery';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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

export function PaymentResult() {
  const [params] = useSearchParams();
  const reference = (params.get('reference') ?? '').trim();
  const query = useQuery<PaymentResultData>(
    reference ? `/payments/sessions/${encodeURIComponent(reference)}` : '/payments/sessions/missing',
    // Poll only while the payment is unresolved, then stop.
    4000,
  );
  const payment = query.data?.payment;
  const reservation = query.data?.reservation;

  if (!reference)
    return (
      <div className="mx-auto max-w-[640px] px-4 py-14">
        <ErrorBox message="Missing reservation reference." />
        <Link className="btn-primary" to="/rooms">
          Back to rooms
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-[640px] px-4 py-12">
      <div className="overflow-hidden rounded-2xl border border-border bg-white shadow-[0_18px_50px_rgba(30,45,74,.10)]">
        <div className="border-b border-border bg-surface px-6 py-5">
          <p className="section-label m-0">Payment status</p>
          <h1 className="m-0 mt-1 font-sans text-2xl font-semibold text-navy">
            {payment?.status === 'paid'
              ? 'Payment confirmed'
              : payment?.status === 'pending'
                ? 'Confirming your payment'
                : payment?.status === 'expired' || payment?.status === 'failed'
                  ? 'Payment not completed'
                  : 'Reservation payment'}
          </h1>
          {reservation && (
            <p className="m-0 mt-1 text-sm text-muted">
              {reservation.room_type} · Room {reservation.room_number} ·{' '}
              <span className="font-semibold text-navy">{reservation.reference}</span>
            </p>
          )}
        </div>

        <div className="px-6 py-6">
          {query.loading && !query.data ? (
            <Loading />
          ) : (
            <>
              <ErrorBox message={query.error} />

              {payment?.status === 'paid' && (
                <div className="flex flex-col items-center gap-3 text-center" role="status">
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-success text-white">
                    <CheckCircle2 size={28} />
                  </span>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    We received <strong className="text-navy">{money(payment.amount)}</strong>
                    {payment.channel ? ` via ${payment.channel.toUpperCase()}` : ''}. Your reservation is confirmed — a
                    confirmation was sent to your email and notifications.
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
                        <dt className="text-muted">Amount paid</dt>
                        <dd className="m-0 font-semibold text-navy">{money(payment.amount)}</dd>
                      </div>
                    </dl>
                  )}
                  <div className="mt-1 flex flex-wrap justify-center gap-3">
                    <Link className="btn-navy" to={`/reservations/${reservation?.id ?? ''}`}>
                      View my reservation
                    </Link>
                    <Link className="btn-ghost" to="/rooms">
                      Back to rooms
                    </Link>
                  </div>
                </div>
              )}

              {payment?.status === 'pending' && (
                <div className="flex flex-col items-center gap-3 text-center" role="status">
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-gold/15 text-gold">
                    {query.loading ? <Loader2 size={26} className="animate-spin" /> : <Clock3 size={26} />}
                  </span>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    {query.loading
                      ? 'Checking your payment with Xendit…'
                      : 'We haven’t received a payment confirmation yet. If you completed payment, this page will update shortly.'}
                  </p>
                  <p className="m-0 text-xs text-muted">
                    Reservation <span className="font-semibold text-navy">{reservation?.reference}</span> ·{' '}
                    {money(payment.amount)} · held while payment is pending
                  </p>
                  <div className="mt-1 flex flex-wrap justify-center gap-3">
                    <Button variant="outline" onClick={() => query.reload()}>
                      <RotateCw size={15} /> Check again
                    </Button>
                    {payment.payment_link_url && (
                      <a className="btn-primary" href={payment.payment_link_url}>
                        Complete payment
                      </a>
                    )}
                    <Link className="btn-ghost" to="/rooms">
                      Back to rooms
                    </Link>
                  </div>
                  <p className="m-0 text-[11px] text-muted">Status refreshes automatically every few seconds.</p>
                </div>
              )}

              {(payment?.status === 'expired' || payment?.status === 'failed') && (
                <div className="flex flex-col items-center gap-3 text-center" role="status">
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-danger-bg text-danger">
                    <AlertTriangle size={26} />
                  </span>
                  <p className="m-0 text-sm leading-relaxed text-muted">
                    The payment window closed before payment was completed, so the reservation was released.{' '}
                    <strong className="text-navy">No charge was made.</strong>
                  </p>
                  {reservation && (
                    <Badge variant="outline">
                      {reservation.room_type} · {dateLabel(reservation.check_in)} – {dateLabel(reservation.check_out)}
                    </Badge>
                  )}
                  <div className="mt-1 flex flex-wrap justify-center gap-3">
                    <Link className="btn-primary" to="/rooms">
                      Book another stay
                    </Link>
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
