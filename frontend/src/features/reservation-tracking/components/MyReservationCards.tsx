import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  Clock3,
  UsersRound,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import type { Reservation } from '../../../types/models';
import { tableDisplayLabel } from '../../../types/models';
import { Badge, Empty, ErrorBox, Modal } from '../../../components/ui/common';
import { api, send } from '../../../services/client';
import { dateLabel, money } from '../../../utils/format';
import type { HistoryStageId } from './ReservationStatusHistory';
import { roomImage } from '../../hotel-reservations/pages/Rooms';
import { PaymentCountdown } from '../../hotel-reservations/components/PaymentCountdown';

const cancellationReasons = [
  'Guest changed travel plans',
  'Found another property',
  'Dates no longer work',
  'Booked by mistake',
  'Other',
] as const;

function displayTime(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  const period = hours >= 12 ? 'PM' : 'AM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${period}`;
}

function paymentSummary(reservation: Reservation) {
  const total = Number(reservation.total_amount);
  const gross = Number(reservation.paid_amount);
  const refunded = Number(reservation.refunded_amount);
  const net = gross - refunded;
  if (refunded > 0 && net <= 0) return { text: 'Refunded', tone: 'border-gold/40 bg-gold/10 text-navy' };
  if (refunded > 0) return { text: 'Partially refunded', tone: 'border-gold/40 bg-gold/10 text-navy' };
  if (total <= 0)
    return {
      text: reservation.reservation_type === 'hotel' ? 'Pay at property' : 'Pay at restaurant',
      tone: 'border-border bg-cream text-muted',
    };
  if (net >= total) return { text: 'Paid', tone: 'border-success/35 bg-success-bg text-success' };
  if (net > 0) return { text: 'Partially paid', tone: 'border-gold/40 bg-gold/10 text-navy' };
  // Payments are recorded only after Xendit verifies them; until then show the real state.
  if (reservation.online_payment_state === 'pending_verification')
    return { text: 'Pending verification', tone: 'border-gold/40 bg-gold/10 text-navy' };
  if (reservation.online_payment_state === 'awaiting_payment' && reservation.status === 'pending')
    return { text: 'Awaiting payment', tone: 'border-border bg-cream text-muted' };
  return { text: 'Unpaid', tone: 'border-border bg-cream text-muted' };
}

const emptyCopy: Record<HistoryStageId, { title: string; body: string }> = {
  all: {
    title: 'No reservations yet',
    body: 'Your hotel stays and restaurant bookings will appear here once you reserve.',
  },
  confirmed: {
    title: 'No confirmed reservations',
    body: 'Confirmed hotel stays and dining bookings will appear here.',
  },
  checked_in: {
    title: 'No checked-in stays',
    body: 'Hotel stays you are currently checked into will appear here.',
  },
  seated: {
    title: 'No seated reservations',
    body: 'Dining reservations where you are being seated will appear here.',
  },
  completed: {
    title: 'No completed visits yet',
    body: 'Finished stays and dining visits will collect here as your history.',
  },
  cancelled: {
    title: 'No cancelled reservations',
    body: 'Cancelled or expired bookings will appear in this stage.',
  },
};

export function MyReservationCards({
  reservations,
  stage = 'all',
  onCancelled,
}: {
  reservations: Reservation[];
  stage?: HistoryStageId;
  onCancelled?: () => void;
}) {
  const [cancelling, setCancelling] = useState<Reservation | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [refundNotice, setRefundNotice] = useState(false);

  async function submitCancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cancelling) return;
    setBusy(true);
    setCancelError('');
    try {
      const fields = new FormData(event.currentTarget);
      const selectedReason = String(fields.get('cancellation_reason') || reason).trim();
      const finalReason = selectedReason === 'Other' ? String(fields.get('other_reason') || '').trim() : selectedReason;
      await api(`/reservations/${cancelling.id}/status`, send('PATCH', { status: 'cancelled', reason: finalReason }));
      setCancelling(null);
      setReason('');
      setRefundNotice(true);
      onCancelled?.();
    } catch (error) {
      setCancelError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!reservations.length) {
    const copy = emptyCopy[stage];
    return (
      <div className="overflow-hidden rounded-2xl border border-border-soft bg-white shadow-sm">
        <Empty title={copy.title}>
          <p className="mx-auto mb-5 mt-2 max-w-[390px] text-sm leading-relaxed text-muted">{copy.body}</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-navy px-5 py-2.5 text-sm font-semibold text-white no-underline hover:bg-navy-deep"
              to="/rooms"
            >
              Browse rooms
            </Link>
            <Link
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-white px-5 py-2.5 text-sm font-semibold text-navy no-underline hover:bg-cream"
              to="/dining"
            >
              Reserve dining
            </Link>
          </div>
        </Empty>
      </div>
    );
  }

  return (
    <section aria-label="Your reservations">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-sm font-medium text-navy">
          {reservations.length} {reservations.length === 1 ? 'reservation' : 'reservations'}
        </p>
      </div>

      <div className="grid gap-5">
        {reservations.map((reservation) => {
          const hotel = reservation.reservation_type === 'hotel';
          const name = hotel
            ? `${reservation.hotel!.room_type}${reservation.hotel!.room_number ? ` · Room ${reservation.hotel!.room_number}` : ' · Physical room assigned before arrival'}`
            : reservation.restaurant!.table_name
              ? tableDisplayLabel({
                  table_number: reservation.restaurant!.table_number,
                  name: reservation.restaurant!.table_name,
                  location_category: reservation.restaurant!.location_category,
                })
              : 'Table to be assigned';
          const fallbackImage = hotel
            ? roomImage({ room_number: '', room_type: reservation.hotel!.room_type, bed_count: 1, image_url: '' })
            : '/images/landing/dining-1280.jpg';
          const image = hotel ? reservation.hotel?.image_url || fallbackImage : fallbackImage;
          const payment = paymentSummary(reservation);
          const cancellable = ['pending', 'confirmed'].includes(reservation.status);

          return (
            <article
              key={reservation.id}
              className="group overflow-hidden rounded-2xl border border-border-soft bg-white shadow-sm transition hover:border-border hover:shadow-[0_14px_36px_rgba(30,45,74,0.1)]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-border-soft px-5 py-3.5 max-[500px]:px-4">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-cream text-gold"
                    aria-hidden="true"
                  >
                    {hotel ? <BedDouble size={15} /> : <UtensilsCrossed size={15} />}
                  </span>
                  <span className="truncate text-sm font-semibold text-navy">
                    {hotel ? 'La Illustrada Hotel' : 'La Illustrada Restaurant'}
                  </span>
                </span>
                <Badge status={reservation.status} />
              </div>

              <div className="grid gap-4 p-5 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-5 max-[500px]:p-4">
                <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-surface sm:aspect-auto sm:min-h-[160px]">
                  <img
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    src={image}
                    alt={hotel ? name : 'Hotel restaurant dining room'}
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = fallbackImage;
                    }}
                  />
                </div>

                <div className="flex min-w-0 flex-col">
                  <div className="min-w-0">
                    <h2 className="m-0 truncate text-lg font-semibold leading-snug tracking-tight text-navy">
                      {name}
                    </h2>
                    <p className="mb-0 mt-1 font-mono text-xs font-medium tracking-wide text-muted">
                      {reservation.reservation_reference}
                    </p>
                  </div>

                  <dl className="mt-3.5 grid gap-x-5 gap-y-2.5 text-sm sm:grid-cols-2">
                    {hotel ? (
                      <>
                        <div className="flex items-start gap-2">
                          <CalendarDays size={15} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
                          <div className="min-w-0">
                            <dt className="text-[11px] uppercase tracking-wide text-muted">Check-in</dt>
                            <dd className="m-0 font-medium text-navy">{dateLabel(reservation.hotel!.check_in)}</dd>
                          </div>
                        </div>
                        <div className="flex items-start gap-2">
                          <CalendarDays size={15} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
                          <div className="min-w-0">
                            <dt className="text-[11px] uppercase tracking-wide text-muted">Check-out</dt>
                            <dd className="m-0 font-medium text-navy">{dateLabel(reservation.hotel!.check_out)}</dd>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start gap-2">
                          <CalendarDays size={15} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
                          <div className="min-w-0">
                            <dt className="text-[11px] uppercase tracking-wide text-muted">Date</dt>
                            <dd className="m-0 font-medium text-navy">
                              {dateLabel(reservation.restaurant!.reservation_date)}
                            </dd>
                          </div>
                        </div>
                        <div className="flex items-start gap-2">
                          <Clock3 size={15} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
                          <div className="min-w-0">
                            <dt className="text-[11px] uppercase tracking-wide text-muted">Time</dt>
                            <dd className="m-0 font-medium text-navy">
                              {displayTime(reservation.restaurant!.start_time)}–
                              {displayTime(reservation.restaurant!.end_time)}
                            </dd>
                          </div>
                        </div>
                      </>
                    )}
                    <div className="flex items-start gap-2">
                      <UsersRound size={15} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
                      <div className="min-w-0">
                        <dt className="text-[11px] uppercase tracking-wide text-muted">Guests</dt>
                        <dd className="m-0 font-medium text-navy">
                          {hotel ? reservation.hotel!.guest_count : reservation.restaurant!.guest_count}{' '}
                          {(hotel ? reservation.hotel!.guest_count : reservation.restaurant!.guest_count) === 1
                            ? 'guest'
                            : 'guests'}
                        </dd>
                      </div>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5 border-t border-border-soft bg-surface px-5 py-3.5 max-[500px]:px-4">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Total</span>
                <strong className="text-base font-semibold text-navy">{money(reservation.total_amount)}</strong>
                <span
                  className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-semibold ${payment.tone}`}
                >
                  {payment.text}
                </span>
              </div>

              {reservation.status === 'pending' && reservation.payment_deadline_at && (
                <div className="border-t border-border-soft px-5 py-3.5 max-[500px]:px-4">
                  <PaymentCountdown deadline={reservation.payment_deadline_at} graceUntil={reservation.payment_grace_until}
                    paymentLink={reservation.online_payment_link} onElapsed={onCancelled} compact />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-soft px-5 py-4 max-[500px]:px-4">
                {cancellable && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCancelling(reservation);
                      setReason('');
                      setCancelError('');
                    }}
                    className="cursor-pointer border-danger/40 text-danger hover:bg-danger-bg"
                  >
                    <XCircle size={15} aria-hidden="true" />
                    Cancel Reservation
                  </Button>
                )}
                <Button asChild size="sm" variant="secondary"><Link to={`/reservations/${reservation.id}`}>View details <ArrowRight size={15} aria-hidden="true" /></Link></Button>
              </div>
            </article>
          );
        })}
      </div>

      {cancelling && (
        <Modal
          title="Cancel reservation"
          onClose={() => {
            if (!busy) setCancelling(null);
          }}
        >
          <ErrorBox message={cancelError} />
          <form className="flex flex-col gap-4" onSubmit={submitCancel}>
            <p className="m-0 text-sm leading-relaxed text-muted">
              Cancel reservation {cancelling.reservation_reference}? This cannot be undone.
            </p>
            {cancelling.reservation_type === 'hotel' && <p className="m-0 rounded-lg border border-gold/30 bg-cream px-3 py-2.5 text-xs leading-relaxed text-navy">Cancel by {cancelling.hotel?.cancellation_cutoff ? new Date(cancelling.hotel.cancellation_cutoff).toLocaleString('en-PH',{timeZone:'Asia/Manila'})+' (Manila)' : 'the cutoff stated in your booking terms'} for a full return. Later cancellations and no-shows retain up to one night’s room rate. Track eligible returns in your reservation.</p>}
            <p className="m-0 rounded-lg border border-border-soft bg-surface px-3 py-2.5 text-xs leading-relaxed text-muted">Eligible refunds are reviewed by the staff and may take up to 24 hours to process. The return will use the original payment method.</p>
            <fieldset className="grid gap-2">
              <legend className="text-sm font-semibold text-navy">Cancellation reason</legend>
              {cancellationReasons.map((option) => <label key={option} className="!flex !flex-row items-center gap-3 rounded-lg border border-border-soft bg-surface px-3 py-2.5 text-sm font-normal text-navy"><input type="radio" name="cancellation_reason" value={option} required checked={reason === option} onChange={(event) => setReason(event.target.value)} />{option}</label>)}
              {reason === 'Other' && <label className="booking-field">Tell us more<textarea name="other_reason" required minLength={3} maxLength={1000} placeholder="Briefly explain the cancellation." /></label>}
            </fieldset>
            <div className="flex flex-wrap justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCancelling(null)}
                disabled={busy}
              >
                Keep reservation
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={busy}
              >
                {busy ? 'Cancelling…' : 'Cancel reservation'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {refundNotice && <Modal title="Cancellation received" onClose={() => setRefundNotice(false)}>
        <div className="space-y-4">
          <p className="m-0 text-sm leading-relaxed text-navy">Your reservation has been cancelled.</p>
          <div className="rounded-xl border border-gold/35 bg-gold/10 p-4 text-sm leading-relaxed text-navy">
            <strong className="block">Refund review</strong>
            <span className="mt-1 block">If your booking qualifies for a refund, staff will review it and process it within up to 24 hours. The funds will be returned through the original payment method.</span>
          </div>
          <Button type="button" className="w-full" onClick={() => setRefundNotice(false)}>I understand</Button>
        </div>
      </Modal>}
    </section>
  );
}
