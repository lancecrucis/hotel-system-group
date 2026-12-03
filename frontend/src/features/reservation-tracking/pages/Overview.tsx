import { Link, useNavigate, useParams } from 'react-router-dom';
import { useEffect, type ReactNode } from 'react';
import {
  LogIn,
  LogOut,
  BedDouble,
  UtensilsCrossed,
  Clock,
  Wallet,
  Plus,
  Sparkles,
  Check,
  Users,
  Ban,
  CalendarCheck,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { ReservationTable } from '../components/ReservationTable';
import { RoomsBoard } from '../components/RoomsBoard';
import { StaffQuickFilters } from '../components/StaffQuickFilters';
import {
  boardIdFromPath,
  boardPath,
  statusGroup,
  staffQuickFilters,
  type StaffQuickFilterId,
} from '../lib/actions';
import { dateLabel, money } from '../../../utils/format';
import { SECTION_LABEL, BTN_PRIMARY, BTN_GHOST, PANEL } from '../../../lib/ui';

/** Board is a route segment: /overview, /overview/active, /overview/completed, … */
function useBoardFilter(): StaffQuickFilterId {
  const { board } = useParams();
  return boardIdFromPath(board);
}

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

function StaffHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-5">
      <div>
        <p className={SECTION_LABEL}>Front desk</p>
        <h1 className="mb-2 mt-2 text-[34px] font-semibold leading-tight tracking-[-0.03em] text-navy max-[650px]:text-[29px]">
          {title}
        </h1>
        <p className="m-0 max-w-[560px] text-sm leading-relaxed text-muted">{description}</p>
      </div>
      {action}
    </header>
  );
}

function StatCards({
  cards,
  today,
}: {
  cards: {
    name: string;
    value: string | number | undefined;
    icon: typeof LogIn;
    tone?: 'default' | 'active' | 'done' | 'alert';
  }[];
  today?: string;
}) {
  const toneClass = (tone?: string) => {
    if (tone === 'active') return 'bg-success-bg text-success';
    if (tone === 'done') return 'bg-success/10 text-success';
    if (tone === 'alert') return 'bg-danger/10 text-danger';
    return 'bg-cream text-gold';
  };
  return (
    <section aria-label="Summary">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Summary</p>
          <h2 className="mb-0 mt-2 text-xl font-semibold tracking-[-0.025em] text-navy">
            Today’s operations
          </h2>
        </div>
        {today && <span className="pb-1 text-sm text-muted">{dateLabel(today)}</span>}
      </div>
      <div className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-3 max-[900px]:grid-cols-2 max-[500px]:gap-2.5">
        {cards.map((c) => (
          <span
            key={c.name}
            className="flex min-h-[122px] w-full items-start justify-between gap-3 rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)] max-[500px]:min-h-[112px] max-[500px]:p-4"
          >
            <span className="min-w-0">
              <span className="block max-w-[150px] text-xs font-semibold leading-snug text-muted">
                {c.name}
              </span>
              <strong className="mt-3 block text-[30px] font-normal tracking-[-0.4px] text-navy max-[500px]:mt-2 max-[500px]:text-[25px]">
                {c.value ?? '—'}
              </strong>
            </span>
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${toneClass(c.tone)}`}
            >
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
          <p className={SECTION_LABEL}>{eyebrow}</p>
          <h2 className="mb-0 mt-2 text-xl font-semibold tracking-[-0.025em] text-navy">
            {title}
            <span className="ml-2 text-sm font-normal text-muted">({reservations.length})</span>
          </h2>
        </div>
        {link && (
          <Link className={`${BTN_GHOST} min-h-9 px-3 text-xs no-underline`} to={link}>
            View all
          </Link>
        )}
      </div>
      <div className={PANEL}>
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

function useStaffBookings() {
  const stats = useQuery<{ summary: Summary }>('/dashboard', 30000);
  const bookings = useQuery<{ reservations: Reservation[] }>('/reservations', 15000);
  const reload = () => {
    stats.reload();
    bookings.reload();
  };
  return { stats, bookings, reload };
}

function HotelToday({ filter }: { filter: StaffQuickFilterId }) {
  const { stats, bookings, reload } = useStaffBookings();
  const s = stats.data?.summary;
  const list = bookings.data?.reservations ?? [];
  const today = s?.today ?? '';

  const arrivals = list.filter(
    (r) => r.hotel?.check_in === today && ['pending', 'confirmed'].includes(r.status),
  );
  const departures = list.filter(
    (r) => r.hotel && r.hotel.check_out <= today && r.status === 'checked_in',
  );
  const ongoing = list.filter((r) => r.status === 'checked_in');
  const completed = list.filter(
    (r) => r.status === 'checked_out' && r.hotel?.check_out === today,
  );
  const cancelled = list.filter((r) =>
    ['cancelled', 'no_show', 'expired'].includes(r.status),
  );
  const upcoming = list.filter((r) => ['pending', 'confirmed'].includes(r.status));
  const active = list.filter((r) => statusGroup(r.status) === 'active');
  const cleaning = s?.needs_cleaning ?? 0;

  const counts: Partial<Record<StaffQuickFilterId, number>> = {
    all: list.length,
    active: active.length,
    upcoming: upcoming.length,
    done: completed.length,
    cancelled: cancelled.length,
    cleaning,
  };

  const cards = [
    { name: 'Active / in-house', value: bookings.data ? ongoing.length : undefined, icon: BedDouble, tone: 'active' as const },
    { name: 'Arrivals today', value: bookings.data ? arrivals.length : undefined, icon: LogIn, tone: 'default' as const },
    { name: 'Departures due', value: bookings.data ? departures.length : undefined, icon: LogOut, tone: 'default' as const },
    { name: 'Completed today', value: bookings.data ? completed.length : undefined, icon: Check, tone: 'done' as const },
    { name: 'Cancelled / no-show', value: bookings.data ? cancelled.length : undefined, icon: Ban, tone: 'alert' as const },
    { name: 'Need cleaning', value: s?.needs_cleaning, icon: Sparkles, tone: 'alert' as const },
    {
      name: 'Awaiting confirmation',
      value: bookings.data ? upcoming.filter((r) => r.status === 'pending').length : undefined,
      icon: Clock,
      tone: 'default' as const,
    },
    { name: 'Net receipts today', value: s ? money(s.receipts) : undefined, icon: Wallet, tone: 'default' as const },
  ];

  return (
    <div className="space-y-8">
      <StaffHeader
        title={staffQuickFilters.find((f) => f.id === filter)?.label ?? 'Today'}
        description="Hotel front desk management — each board is its own page."
        action={
          <Link className={`${BTN_PRIMARY} no-underline`} to="/walk-in">
            <Plus size={17} aria-hidden="true" />
            New walk-in booking
          </Link>
        }
      />
      <ErrorBox message={stats.error || bookings.error} />
      <StatCards cards={cards} today={s?.today} />
      <StaffQuickFilters value={filter} counts={counts} />
      {!stats.data || !bookings.data ? (
        bookings.loading ? (
          <Loading />
        ) : null
      ) : filter === 'all' ? (
        <>
          <DeskSection eyebrow="Active" title="Arrivals today" link="/reservations" reservations={arrivals} emptyTitle="No arrivals today" onDone={reload} />
          <DeskSection eyebrow="Active" title="Ongoing stays" reservations={ongoing} emptyTitle="No guests currently in-house" onDone={reload} />
          <DeskSection eyebrow="Active" title="Departures due" reservations={departures} emptyTitle="No departures due" onDone={reload} />
          <DeskSection eyebrow="Upcoming" title="Awaiting confirmation" reservations={upcoming.filter((r) => r.status === 'pending')} emptyTitle="Nothing awaiting confirmation" onDone={reload} />
          <DeskSection eyebrow="Completed" title="Completed today" reservations={completed} emptyTitle="No completed stays yet today" onDone={reload} />
          <DeskSection eyebrow="Cancelled" title="Cancelled & no-show" reservations={cancelled} emptyTitle="No cancelled reservations" onDone={reload} />
          <RoomsBoard onChanged={reload} />
        </>
      ) : filter === 'active' ? (
        <>
          <DeskSection eyebrow="Active" title="Arrivals today" link="/reservations" reservations={arrivals} emptyTitle="No arrivals today" onDone={reload} />
          <DeskSection eyebrow="Active" title="Ongoing stays" reservations={ongoing} emptyTitle="No guests currently in-house" onDone={reload} />
          <DeskSection eyebrow="Active" title="Departures due" reservations={departures} emptyTitle="No departures due" onDone={reload} />
        </>
      ) : filter === 'upcoming' ? (
        <DeskSection eyebrow="Upcoming" title="Awaiting confirmation" link="/reservations" reservations={upcoming.filter((r) => r.status === 'pending')} emptyTitle="Nothing awaiting confirmation" onDone={reload} />
      ) : filter === 'done' ? (
        <DeskSection eyebrow="Completed" title="Completed today" link="/reservations" reservations={completed} emptyTitle="No completed stays yet today" onDone={reload} />
      ) : filter === 'cancelled' ? (
        <DeskSection eyebrow="Cancelled" title="Cancelled & no-show" link="/reservations" reservations={cancelled} emptyTitle="No cancelled reservations" onDone={reload} />
      ) : (
        <RoomsBoard onChanged={reload} highlight />
      )}
    </div>
  );
}

function RestaurantToday({ filter }: { filter: StaffQuickFilterId }) {
  const { stats, bookings, reload } = useStaffBookings();
  const s = stats.data?.summary;
  const list = bookings.data?.reservations ?? [];
  const today = s?.today ?? '';

  const diningToday = list.filter((r) => r.restaurant?.reservation_date === today);
  const arriving = diningToday.filter((r) => ['pending', 'confirmed'].includes(r.status));
  const inService = diningToday.filter((r) => ['arrived', 'seated'].includes(r.status));
  const completed = diningToday.filter((r) => r.status === 'completed');
  const cancelled = list.filter((r) => ['cancelled', 'no_show', 'expired'].includes(r.status));
  const covers = arriving
    .concat(inService)
    .reduce((n, r) => n + (r.restaurant?.guest_count ?? 0), 0);

  const counts: Partial<Record<StaffQuickFilterId, number>> = {
    all: diningToday.length,
    active: inService.length,
    upcoming: arriving.length,
    done: completed.length,
    cancelled: cancelled.length,
    cleaning: 0,
  };

  const cards = [
    { name: 'Active / in service', value: bookings.data ? inService.length : undefined, icon: UtensilsCrossed, tone: 'active' as const },
    { name: 'Arriving today', value: bookings.data ? arriving.length : undefined, icon: LogIn, tone: 'default' as const },
    { name: 'Completed today', value: bookings.data ? completed.length : undefined, icon: Check, tone: 'done' as const },
    { name: 'Cancelled / no-show', value: bookings.data ? cancelled.length : undefined, icon: Ban, tone: 'alert' as const },
    { name: 'Covers today', value: bookings.data ? covers : undefined, icon: Users, tone: 'default' as const },
    {
      name: 'Awaiting confirmation',
      value: bookings.data ? arriving.filter((r) => r.status === 'pending').length : undefined,
      icon: Clock,
      tone: 'default' as const,
    },
    { name: 'Net receipts today', value: s ? money(s.receipts) : undefined, icon: Wallet, tone: 'default' as const },
  ];

  return (
    <div className="space-y-8">
      <StaffHeader
        title={staffQuickFilters.find((f) => f.id === filter)?.label ?? 'Today'}
        description="Restaurant desk management — each board is its own page."
        action={
          <Link className={`${BTN_PRIMARY} no-underline`} to="/walk-in">
            <Plus size={17} aria-hidden="true" />
            New walk-in booking
          </Link>
        }
      />
      <ErrorBox message={stats.error || bookings.error} />
      <StatCards cards={cards} today={s?.today} />
      <StaffQuickFilters value={filter} counts={counts} />
      {!stats.data || !bookings.data ? (
        bookings.loading ? (
          <Loading />
        ) : null
      ) : filter === 'all' ? (
        <>
          <DeskSection eyebrow="Active" title="Arriving today" link="/reservations" reservations={arriving} emptyTitle="No dining reservations arriving today" onDone={reload} />
          <DeskSection eyebrow="Active" title="In service now" reservations={inService} emptyTitle="No parties in service" onDone={reload} />
          <DeskSection eyebrow="Completed" title="Completed today" reservations={completed} emptyTitle="No completed visits yet" onDone={reload} />
          <DeskSection eyebrow="Cancelled" title="Cancelled & no-show" reservations={cancelled} emptyTitle="No cancelled dining reservations" onDone={reload} />
        </>
      ) : filter === 'active' ? (
        <>
          <DeskSection eyebrow="Active" title="Arriving today" link="/reservations" reservations={arriving} emptyTitle="No dining reservations arriving today" onDone={reload} />
          <DeskSection eyebrow="Active" title="In service now" reservations={inService} emptyTitle="No parties in service" onDone={reload} />
        </>
      ) : filter === 'upcoming' ? (
        <DeskSection eyebrow="Upcoming" title="Awaiting confirmation" link="/reservations" reservations={arriving.filter((r) => r.status === 'pending')} emptyTitle="Nothing awaiting confirmation" onDone={reload} />
      ) : filter === 'done' ? (
        <DeskSection eyebrow="Completed" title="Completed today" link="/reservations" reservations={completed} emptyTitle="No completed visits yet" onDone={reload} />
      ) : filter === 'cancelled' ? (
        <DeskSection eyebrow="Cancelled" title="Cancelled & no-show" link="/reservations" reservations={cancelled} emptyTitle="No cancelled dining reservations" onDone={reload} />
      ) : (
        <Empty title="Cleaning applies to hotel rooms only" />
      )}
    </div>
  );
}

function OperationsOverview({ filter }: { filter: StaffQuickFilterId }) {
  const { stats, bookings, reload } = useStaffBookings();
  const s = stats.data?.summary;
  const list = bookings.data?.reservations ?? [];

  const today = list.filter(
    (r) =>
      ['confirmed', 'checked_in', 'arrived', 'seated'].includes(r.status) &&
      (r.hotel
        ? r.hotel.check_in === s?.today ||
          (r.status === 'checked_in' && r.hotel.check_out <= (s?.today ?? ''))
        : r.restaurant?.reservation_date === s?.today),
  );
  const active = list.filter((r) => statusGroup(r.status) === 'active');
  const completed = list.filter((r) => statusGroup(r.status) === 'done');
  const cancelled = list.filter((r) => statusGroup(r.status) === 'cancelled');
  const upcoming = list.filter((r) => statusGroup(r.status) === 'upcoming');

  const counts: Partial<Record<StaffQuickFilterId, number>> = {
    all: list.length,
    active: active.length,
    upcoming: upcoming.length,
    done: completed.length,
    cancelled: cancelled.length,
    cleaning: s?.needs_cleaning ?? 0,
  };

  const rows =
    filter === 'all'
      ? today
      : filter === 'active'
        ? active
        : filter === 'upcoming'
          ? upcoming
          : filter === 'done'
            ? completed
            : filter === 'cancelled'
              ? cancelled
              : [];

  const cards = [
    { name: 'Active reservations', value: bookings.data ? active.length : undefined, icon: CalendarCheck, tone: 'active' as const },
    { name: 'Arrivals today', value: s?.arrivals, icon: LogIn, tone: 'default' as const },
    { name: 'Departures due', value: s?.departures, icon: LogOut, tone: 'default' as const },
    { name: 'Dining covers today', value: s?.diners, icon: UtensilsCrossed, tone: 'default' as const },
    { name: 'Completed', value: bookings.data ? completed.length : undefined, icon: Check, tone: 'done' as const },
    { name: 'Cancelled', value: bookings.data ? cancelled.length : undefined, icon: Ban, tone: 'alert' as const },
    { name: 'Need cleaning', value: s?.needs_cleaning, icon: Sparkles, tone: 'alert' as const },
    { name: 'Net receipts today', value: s ? money(s.receipts) : undefined, icon: Wallet, tone: 'default' as const },
  ];

  return (
    <div className="space-y-8">
      <StaffHeader
        title={staffQuickFilters.find((f) => f.id === filter)?.label ?? 'Operations'}
        description="Admin operations — each board is its own management page."
        action={
          <Link className={`${BTN_PRIMARY} no-underline`} to="/walk-in">
            <Plus size={17} aria-hidden="true" />
            New walk-in booking
          </Link>
        }
      />
      <ErrorBox message={stats.error || bookings.error} />
      <StatCards cards={cards} today={s?.today} />
      <StaffQuickFilters value={filter} counts={counts} />

      {filter === 'cleaning' ? (
        <RoomsBoard onChanged={reload} highlight />
      ) : (
        <section aria-labelledby="board-heading">
          <div className="mb-4">
            <p className={SECTION_LABEL}>Service desk</p>
            <h2 id="board-heading" className="mb-0 mt-2 text-xl font-semibold tracking-[-0.025em] text-navy">
              {filter === 'all' ? 'Today’s service' : staffQuickFilters.find((f) => f.id === filter)?.label}
            </h2>
          </div>
          <div className={PANEL}>
            {bookings.loading && !bookings.data ? (
              <Loading />
            ) : (
              <ReservationTable reservations={rows} onDone={reload} />
            )}
          </div>
        </section>
      )}
      {filter === 'all' && <RoomsBoard onChanged={reload} />}
    </div>
  );
}

export function Overview() {
  const { user } = useAuth();
  const filter = useBoardFilter();
  const navigate = useNavigate();
  useEffect(() => {
    if (user?.role === 'restaurant_staff' && filter === 'cleaning') {
      navigate(boardPath('all'), { replace: true });
    }
  }, [user, filter, navigate]);
  if (user?.role === 'hotel_staff') return <HotelToday filter={filter} />;
  if (user?.role === 'restaurant_staff') return <RestaurantToday filter={filter} />;
  return <OperationsOverview filter={filter} />;
}
