import { Link } from 'react-router-dom';
import { LogIn, LogOut, BedDouble, UtensilsCrossed, Clock, Wallet, Plus, Sparkles, Check, Users } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { PageHeader, ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { ReservationTable } from '../components/ReservationTable';
import { StaffIdentity } from '../components/StaffIdentity';
import { RoomsBoard } from '../components/RoomsBoard';
import { dateLabel, money } from '../../../utils/format';
interface Summary {
  pending: number;
  arrivals: number;
  departures: number;
  in_house: number;
  diners: number;
  receipts: string;
  needs_cleaning: number;
  today: string;
}
function StatCards({ cards, today }: { cards: { name: string; value: string | number | undefined; icon: typeof LogIn }[]; today?: string }) {
  return (
    <section aria-label="Today's summary">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-sm font-medium text-[#5a6578]">Today’s operations</p>
          <h2 className="m-0 !font-sans text-xl !font-semibold tracking-[-.025em] text-[#1e2d4a]">Summary</h2>
        </div>
        {today && <span className="pb-1 text-sm text-[#5a6578]">{dateLabel(today)}</span>}
      </div>
      <div className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-3 max-[900px]:grid-cols-2 max-[500px]:gap-2.5">
        {cards.map((c) => (
          <span key={c.name} className="flex min-h-[122px] w-full items-start justify-between gap-3 rounded-xl border border-[#e4dfd7] bg-[#faf9f7] p-5 shadow-[0_8px_24px_rgba(84,34,14,.055)] max-[500px]:min-h-[112px] max-[500px]:p-4">
            <span className="min-w-0">
              <span className="block max-w-[150px] text-xs font-semibold leading-snug text-[#5a6578]">{c.name}</span>
              <strong className="mt-3 block font-sans text-[30px] font-normal tracking-[-.4px] text-[#1e2d4a] max-[500px]:mt-2 max-[500px]:text-[25px]">{c.value ?? '—'}</strong>
            </span>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f4f1ec] text-[#b08d57]">
              <c.icon size={20} aria-hidden="true" />
            </span>
          </span>
        ))}
      </div>
    </section>
  );
}
function DeskSection({
  eyebrow,
  title,
  link,
  reservations,
  emptyTitle,
  onDone,
}: {
  eyebrow: string;
  title: string;
  link?: string;
  reservations: Reservation[];
  emptyTitle: string;
  onDone: () => void;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-4 flex items-end justify-between gap-4 max-[500px]:items-start max-[500px]:flex-col">
        <div>
          <p className="mb-1 text-sm font-medium text-[#5a6578]">{eyebrow}</p>
          <h2 className="m-0 !font-sans text-xl !font-semibold tracking-[-.025em] text-[#1e2d4a]">
            {title}
            <span className="ml-2 text-sm font-normal text-[#5a6578]">({reservations.length})</span>
          </h2>
        </div>
        {link && (
          <Link className="pb-1 text-sm font-semibold text-[#8b3b24] underline decoration-[#c1844c] underline-offset-4 hover:text-[#1e2d4a]" to={link}>
            View all reservations
          </Link>
        )}
      </div>
      <div className="overflow-hidden rounded-xl border border-[#d4c4b0] bg-[#faf9f7] shadow-[0_10px_28px_rgba(84,34,14,.06)]">
        {reservations.length ? (
          <ReservationTable reservations={reservations} onDone={onDone} />
        ) : (
          <div className="px-6 py-8">
            <Empty title={emptyTitle} />
          </div>
        )}
      </div>
    </section>
  );
}
/** Hotel desk Today: arrivals, departures, and in-house stays with one-tap actions. */
function HotelToday() {
  const { user } = useAuth();
  const stats = useQuery<{ summary: Summary }>('/dashboard', 30000),
    bookings = useQuery<{ reservations: Reservation[] }>('/reservations', 15000),
    s = stats.data?.summary;
  const reload = () => {
    stats.reload();
    bookings.reload();
  };
  const list = bookings.data?.reservations ?? [];
  const today = s?.today ?? '';
  const arrivals = list.filter((r) => r.hotel?.check_in === today && ['pending', 'confirmed'].includes(r.status));
  const departures = list.filter((r) => r.hotel && r.hotel.check_out <= today && r.status === 'checked_in');
  const inHouse = list.filter((r) => r.status === 'checked_in');
  const cards = [
    { name: 'Arrivals today', value: bookings.data ? arrivals.length : undefined, icon: LogIn },
    { name: 'Departures due', value: bookings.data ? departures.length : undefined, icon: LogOut },
    { name: 'Guests in-house', value: bookings.data ? inHouse.length : undefined, icon: BedDouble },
    { name: 'Rooms needing cleaning', value: s?.needs_cleaning, icon: Sparkles },
    { name: 'Awaiting confirmation', value: bookings.data ? list.filter((r) => r.status === 'pending').length : undefined, icon: Clock },
    { name: 'Net receipts today', value: s ? money(s.receipts) : undefined, icon: Wallet },
  ];
  return (
    <div className="space-y-9">
      <PageHeader
        title="Today"
        action={
          <Link className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-navy bg-navy px-5 py-2.5 text-sm font-semibold text-[#ffffff] no-underline transition-colors hover:bg-[#1e2d4a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57]" to="/walk-in">
            <Plus size={17} aria-hidden="true" />
            New walk-in booking
          </Link>
        }
      />
      {user && <StaffIdentity user={user} />}
      <ErrorBox message={stats.error || bookings.error} />
      <StatCards cards={cards} today={s?.today} />
      {(!stats.data || !bookings.data) && bookings.loading ? (
        <Loading />
      ) : (
        <>
          <DeskSection
            eyebrow="Front desk"
            title="Arrivals today"
            link="/reservations"
            reservations={arrivals}
            emptyTitle="No arrivals today"
            onDone={reload}
          />
          <DeskSection
            eyebrow="Front desk"
            title="Departures due"
            reservations={departures}
            emptyTitle="No departures due"
            onDone={reload}
          />
          <DeskSection
            eyebrow="Occupancy"
            title="Guests in-house"
            reservations={inHouse}
            emptyTitle="No guests in-house"
            onDone={reload}
          />
          <RoomsBoard onChanged={reload} />
        </>
      )}
    </div>
  );
}
/** Restaurant desk Today: dining reservations by service stage with one-tap actions. */
function RestaurantToday() {
  const { user } = useAuth();
  const stats = useQuery<{ summary: Summary }>('/dashboard', 15000),
    bookings = useQuery<{ reservations: Reservation[] }>('/reservations', 15000),
    s = stats.data?.summary;
  const reload = () => {
    stats.reload();
    bookings.reload();
  };
  const list = bookings.data?.reservations ?? [];
  const today = s?.today ?? '';
  const diningToday = list.filter((r) => r.restaurant?.reservation_date === today);
  const arriving = diningToday.filter((r) => ['pending', 'confirmed'].includes(r.status));
  const inService = diningToday.filter((r) => ['arrived', 'seated'].includes(r.status));
  const completed = diningToday.filter((r) => r.status === 'completed');
  const covers = arriving
    .concat(inService)
    .reduce((n, r) => n + (r.restaurant?.guest_count ?? 0), 0);
  const cards = [
    { name: 'Arriving today', value: bookings.data ? arriving.length : undefined, icon: LogIn },
    { name: 'In service', value: bookings.data ? inService.length : undefined, icon: UtensilsCrossed },
    { name: 'Completed today', value: bookings.data ? completed.length : undefined, icon: Check },
    { name: 'Covers today', value: bookings.data ? covers : undefined, icon: Users },
    { name: 'Awaiting confirmation', value: bookings.data ? list.filter((r) => r.status === 'pending').length : undefined, icon: Clock },
    { name: 'Net receipts today', value: s ? money(s.receipts) : undefined, icon: Wallet },
  ];
  return (
    <div className="space-y-9">
      <PageHeader
        title="Today"
        action={
          <Link className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-navy bg-navy px-5 py-2.5 text-sm font-semibold text-[#ffffff] no-underline transition-colors hover:bg-[#1e2d4a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57]" to="/walk-in">
            <Plus size={17} aria-hidden="true" />
            New walk-in booking
          </Link>
        }
      />
      {user && <StaffIdentity user={user} />}
      <ErrorBox message={stats.error || bookings.error} />
      <StatCards cards={cards} today={s?.today} />
      {(!stats.data || !bookings.data) && bookings.loading ? (
        <Loading />
      ) : (
        <>
          <DeskSection
            eyebrow="Reservations desk"
            title="Arriving today"
            link="/reservations"
            reservations={arriving}
            emptyTitle="No dining reservations arriving today"
            onDone={reload}
          />
          <DeskSection
            eyebrow="Service floor"
            title="In service"
            reservations={inService}
            emptyTitle="No parties in service"
            onDone={reload}
          />
          <DeskSection
            eyebrow="Service floor"
            title="Completed today"
            reservations={completed}
            emptyTitle="No completed visits yet"
            onDone={reload}
          />
        </>
      )}
    </div>
  );
}
/** Combined operations view for admins; the restaurant desk gets its own Today view. */
function OperationsOverview() {
  const { user } = useAuth();
  const stats = useQuery<{ summary: Summary }>('/dashboard', 30000),
    bookings = useQuery<{ reservations: Reservation[] }>('/reservations', 30000),
    s = stats.data?.summary;
  const reload = () => {
    stats.reload();
    bookings.reload();
  };
  const cards = [
    { name: 'Arrivals today', value: s?.arrivals, icon: LogIn },
    { name: 'Departures due', value: s?.departures, icon: LogOut },
    { name: 'Guests in-house', value: s?.in_house, icon: BedDouble },
    { name: 'Dining covers today', value: s?.diners, icon: UtensilsCrossed },
    { name: 'Rooms needing cleaning', value: s?.needs_cleaning, icon: Sparkles },
    { name: 'Awaiting confirmation', value: s?.pending, icon: Clock },
    { name: 'Net receipts today', value: s ? money(s.receipts) : undefined, icon: Wallet },
  ];
  const today =
    bookings.data?.reservations.filter(
      (r) =>
        ['confirmed', 'checked_in', 'arrived', 'seated'].includes(r.status) &&
        (r.hotel
          ? r.hotel.check_in === s?.today ||
            (r.status === 'checked_in' && r.hotel.check_out <= (s?.today ?? ''))
          : r.restaurant?.reservation_date === s?.today),
    ) ?? [];
  return (
    <div className="space-y-9">
      <PageHeader
        title="Operations dashboard"
        action={
          <Link className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-navy bg-navy px-5 py-2.5 text-sm font-semibold text-[#ffffff] no-underline transition-colors hover:bg-[#1e2d4a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57]" to="/walk-in">
            <Plus size={17} aria-hidden="true" />
            New walk-in booking
          </Link>
        }
      />
      {user && <StaffIdentity user={user} />}
      <ErrorBox message={stats.error || bookings.error} />
      <StatCards cards={cards} today={s?.today} />
      <section aria-labelledby="today-service-heading">
        <div className="mb-4 flex items-end justify-between gap-4 max-[500px]:items-start max-[500px]:flex-col">
          <div>
            <p className="mb-1 text-sm font-medium text-[#5a6578]">Service desk</p>
            <h2 id="today-service-heading" className="m-0 !font-sans text-xl !font-semibold tracking-[-.025em] text-[#1e2d4a]">Today’s service</h2>
          </div>
          <Link className="pb-1 text-sm font-semibold text-[#8b3b24] underline decoration-[#c1844c] underline-offset-4 hover:text-[#1e2d4a]" to="/reservations">View all reservations</Link>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#d4c4b0] bg-[#faf9f7] shadow-[0_10px_28px_rgba(84,34,14,.06)]">
          {bookings.loading && !bookings.data ? <Loading /> : <ReservationTable reservations={today} onDone={reload} />}
        </div>
      </section>
      <section aria-labelledby="recent-bookings-heading">
        <div className="mb-4">
          <p className="mb-1 text-sm font-medium text-[#5a6578]">Latest activity</p>
          <h2 id="recent-bookings-heading" className="m-0 !font-sans text-xl !font-semibold tracking-[-.025em] text-[#1e2d4a]">Recent reservations</h2>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#d4c4b0] bg-[#faf9f7] shadow-[0_10px_28px_rgba(84,34,14,.06)]">
          <ReservationTable reservations={bookings.data?.reservations.slice(0, 6) ?? []} onDone={reload} />
        </div>
      </section>
      <RoomsBoard onChanged={reload} />
    </div>
  );
}
export function Overview() {
  const { user } = useAuth();
  if (user?.role === 'hotel_staff') return <HotelToday />;
  if (user?.role === 'restaurant_staff') return <RestaurantToday />;
  return <OperationsOverview />;
}
