import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Clock3, Star, UsersRound } from 'lucide-react';
import type { Reservation } from '../../../types/models';
import { Badge, Empty } from '../../../components/ui/common';
import { dateLabel, money } from '../../../utils/format';
import type { HistoryStageId } from './ReservationStatusHistory';

function displayTime(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  const period = hours >= 12 ? 'PM' : 'AM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${period}`;
}

const emptyCopy: Record<HistoryStageId, { title: string; body: string }> = {
  all: {
    title: 'No reservations yet',
    body: 'Your hotel stays and restaurant bookings will appear here once you reserve.',
  },
  pending: {
    title: 'Nothing pending',
    body: 'Reservations awaiting confirmation or payment will show up here.',
  },
  confirmed: {
    title: 'No confirmed reservations',
    body: 'Confirmed hotel stays and dining bookings will appear here.',
  },
  upcoming: {
    title: 'No upcoming reservations',
    body: 'Booked and in-progress reservations will show here until they finish.',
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
}: {
  reservations: Reservation[];
  stage?: HistoryStageId;
}) {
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

  const showRateHint = stage === 'completed' || stage === 'all';

  return (
    <section aria-label="Your reservations">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-sm font-medium text-navy">
          {reservations.length} {reservations.length === 1 ? 'reservation' : 'reservations'}
        </p>
        {showRateHint && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] font-semibold text-navy">
            <Star size={12} className="fill-gold text-gold" />
            Open a completed stay to rate it
          </span>
        )}
      </div>

      <div className="grid gap-5">
        {reservations.map((reservation) => {
          const hotel = reservation.reservation_type === 'hotel';
          const title = hotel ? reservation.hotel?.room_type ?? 'Hotel stay' : 'Restaurant reservation';
          const image = hotel
            ? reservation.hotel?.image_url || '/images/landing/hero-800.webp'
            : '/images/dining-table.jpg';
          const fallbackImage = hotel ? '/images/landing/hero-800.webp' : '/images/dining-table.jpg';
          const schedule = hotel
            ? `${dateLabel(reservation.hotel!.check_in)} – ${dateLabel(reservation.hotel!.check_out)}`
            : dateLabel(reservation.restaurant!.reservation_date);
          const isDone = ['completed', 'checked_out'].includes(reservation.status);

          return (
            <article
              key={reservation.id}
              className="group grid overflow-hidden rounded-2xl border border-border-soft bg-white shadow-sm transition hover:border-border hover:shadow-[0_14px_36px_rgba(30,45,74,0.1)] sm:grid-cols-[220px_minmax(0,1fr)]"
            >
              <div className="relative min-h-[180px] overflow-hidden bg-surface sm:min-h-[210px]">
                <img
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  src={image}
                  alt={hotel ? `${title}, room ${reservation.hotel!.room_number}` : 'Hotel restaurant dining room'}
                  onError={(event) => {
                    event.currentTarget.onerror = null;
                    event.currentTarget.src = fallbackImage;
                  }}
                />
                <span className="absolute left-3 top-3 rounded-full border border-white/60 bg-white/95 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-navy shadow-sm">
                  {hotel ? 'Hotel' : 'Dining'}
                </span>
                {isDone && (
                  <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-navy px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
                    <Star size={11} className="fill-gold text-gold" />
                    History
                  </span>
                )}
              </div>

              <div className="flex min-w-0 flex-col p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-medium tracking-wide text-muted">
                    {reservation.reservation_reference}
                  </span>
                  <Badge status={reservation.status} />
                </div>

                <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="m-0 text-xl font-semibold leading-snug tracking-tight text-navy">{title}</h2>
                    <p className="mb-0 mt-1 text-sm text-muted">
                      {hotel
                        ? `Room ${reservation.hotel!.room_number}`
                        : `For ${reservation.restaurant!.guest_count} ${reservation.restaurant!.guest_count === 1 ? 'guest' : 'guests'}`}
                    </p>
                  </div>
                  {hotel && (
                    <strong className="shrink-0 text-lg font-semibold text-navy">{money(reservation.total_amount)}</strong>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-border-soft pt-4 text-sm text-muted">
                  <span className="inline-flex items-center gap-2">
                    <CalendarDays size={15} className="shrink-0 text-gold" aria-hidden="true" />
                    <span>
                      <span className="mr-1.5 text-[11px] uppercase tracking-wide text-muted">{hotel ? 'Stay' : 'Date'}</span>
                      {schedule}
                    </span>
                  </span>
                  {hotel ? (
                    <span className="inline-flex items-center gap-2">
                      <UsersRound size={15} className="shrink-0 text-gold" aria-hidden="true" />
                      {reservation.hotel!.guest_count} {reservation.hotel!.guest_count === 1 ? 'guest' : 'guests'}
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-2">
                        <Clock3 size={15} className="shrink-0 text-gold" aria-hidden="true" />
                        {displayTime(reservation.restaurant!.start_time)}–{displayTime(reservation.restaurant!.end_time)}
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <UsersRound size={15} className="shrink-0 text-gold" aria-hidden="true" />
                        {reservation.restaurant!.guest_count} {reservation.restaurant!.guest_count === 1 ? 'guest' : 'guests'}
                      </span>
                    </>
                  )}
                </div>

                <div className="mt-auto flex items-center justify-end gap-3 pt-5">
                  {isDone && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-gold">
                      <Star size={13} className="fill-gold" /> Rate stay
                    </span>
                  )}
                  <Link
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-navy no-underline transition-colors hover:border-navy/40 hover:bg-cream"
                    to={`/reservations/${reservation.id}`}
                  >
                    View details <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
