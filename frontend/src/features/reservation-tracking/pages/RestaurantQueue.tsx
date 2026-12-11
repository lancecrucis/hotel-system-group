import { Button } from '@/components/ui/button';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Loading, Empty, Badge } from '../../../components/ui/common';
import { dateLabel, day, money } from '../../../utils/format';
import { QuickStatusAction } from '../components/QuickStatusAction';

const queues = {
  arrivals: { title: 'Expected guests', status: 'confirmed', help: 'Confirm when the party reaches the restaurant.' },
  seating: { title: 'Ready to seat', status: 'arrived', help: 'Assign a table, then mark the party seated.' },
  checkout: { title: 'Checkout & payment', status: 'seated', help: 'Prepare the dining check, record payment, then complete the visit.' },
  completed: { title: 'Completed visits', status: 'completed', help: 'Dining visits finished and paid.' },
} as const;

/** Asia/Manila wall clock (no DST) as "YYYY-MM-DDTHH:MM", comparable with booking times. */
const manilaClock = (offsetMs = 0) => new Date(Date.now() + 8 * 3_600_000 + offsetMs).toISOString().slice(0, 16);

const windows = { today: 'Today', 'next-hour': 'Next hour' } as const;

export function RestaurantQueue() {
  const { user } = useAuth();
  const { queue } = useParams<{ queue: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const selected = queues[queue as keyof typeof queues];
  // Expected guests can be narrowed to today or the next hour (admin dashboard links).
  const when = queue === 'arrivals' && (searchParams.get('when') === 'today' || searchParams.get('when') === 'next-hour')
    ? searchParams.get('when') as keyof typeof windows : null;
  const query = useQuery<{ reservations: Reservation[]; total: number }>(
    `/reservations?type=restaurant&status=${selected?.status ?? 'confirmed'}&page_size=100${when ? `&date=${day()}` : ''}`, 20000,
  );
  if (user?.role !== 'restaurant_staff' && user?.role !== 'admin') return <ErrorBox message="Restaurant desk access required." />;
  if (!selected) return <ErrorBox message="Restaurant queue not found." />;
  const from = manilaClock();
  const until = manilaClock(3_600_000);
  const reservations = (query.data?.reservations ?? []).filter((reservation) => {
    if (when !== 'next-hour' || !reservation.restaurant) return true;
    const start = `${reservation.restaurant.reservation_date}T${reservation.restaurant.start_time.slice(0, 5)}`;
    return start >= from && start <= until;
  });
  const heading = when === 'today' ? `${selected.title} today` : when === 'next-hour' ? 'Arriving in the next hour' : selected.title;

  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="m-0 text-[28px] font-semibold tracking-tight text-navy">{heading}</h1><p className="mb-0 mt-1 text-sm text-muted">{selected.help}</p></div>
      <Button asChild size="sm" variant="outline"><Link to="/staff/tables">View tables</Link></Button>
    </header>
    {queue === 'arrivals' && <div className="flex flex-wrap gap-2" role="group" aria-label="Arrival window">
      {([null, 'today', 'next-hour'] as const).map((option) => <Button key={option ?? 'all'} type="button" size="sm" variant={when === option ? 'default' : 'outline'} aria-pressed={when === option}
        onClick={() => setSearchParams(option ? { when: option } : {})}>{option ? windows[option] : 'All upcoming'}</Button>)}
    </div>}
    <ErrorBox message={query.error} />
    {query.loading && !query.data ? <Loading /> : reservations.length === 0 ? <Empty title={`No ${heading.toLowerCase()} right now`} /> :
      <div className="overflow-hidden rounded-xl border border-border-soft bg-white">
        <div className="divide-y divide-border-soft">
          {reservations.map(reservation => {
            const paid = Number(reservation.paid_amount) - Number(reservation.refunded_amount);
            const due = Math.max(0, Number(reservation.total_amount) - paid);
            return <article key={reservation.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><Link to={`/reservations/${reservation.id}`} className="text-sm font-semibold text-navy underline-offset-2 hover:underline">{reservation.reservation_reference}</Link><Badge status={reservation.status} /></div>
                <p className="mb-0 mt-1 text-sm text-navy">{reservation.contact_name} · {reservation.restaurant?.guest_count} guests</p>
                <p className="mb-0 mt-0.5 text-xs text-muted">{reservation.restaurant ? `${dateLabel(reservation.restaurant.reservation_date)} · ${reservation.restaurant.start_time.slice(0,5)}` : ''}{reservation.restaurant?.table_name ? ` · ${reservation.restaurant.table_name}` : ''}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {queue === 'arrivals' && <QuickStatusAction reservation={reservation} onDone={query.reload} buttonLabel="Mark arrived" />}
                {queue === 'seating' && (reservation.restaurant?.table_name ? <QuickStatusAction reservation={reservation} onDone={query.reload} buttonLabel="Seat guests" /> : <Button asChild size="sm"><Link to={`/reservations/${reservation.id}`}>Assign table</Link></Button>)}
                {queue === 'checkout' && <><span className="mr-1 text-xs font-medium text-muted">{reservation.dining_check_status === 'paid' && due === 0 ? 'Ready to complete' : reservation.dining_check_status ? `${money(due)} due` : 'Dining check needed'}</span><Button asChild size="sm" variant="outline"><Link to={`/reservations/${reservation.id}#payment-summary`}>{reservation.dining_check_status === 'paid' ? 'Review check' : 'Open payment'}</Link></Button>{reservation.dining_check_status === 'paid' && due === 0 && <QuickStatusAction reservation={reservation} onDone={query.reload} buttonLabel="Complete visit" />}</>}
                {queue === 'completed' && <Button asChild size="sm" variant="outline"><Link to={`/reservations/${reservation.id}`}>View</Link></Button>}
              </div>
            </article>;
          })}
        </div>
      </div>}
    {query.data && when !== 'next-hour' && query.data.total > reservations.length && <p className="text-xs text-muted">Showing the first {reservations.length} visits. Use All reservations to search older records.</p>}
  </div>;
}
