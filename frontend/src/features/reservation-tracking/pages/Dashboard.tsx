import { Link } from 'react-router-dom';
import {
  Ban,
  BedDouble,
  CalendarCheck,
  Check,
  Clock,
  LogIn,
  LogOut,
  Plus,
  Sparkles,
  UtensilsCrossed,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { ReservationTable } from '../components/ReservationTable';
import { RoomsBoard } from '../components/RoomsBoard';
import { SECTION_LABEL, BTN_PRIMARY, BTN_GHOST, PANEL } from '../../../lib/ui';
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

interface ActivityRow {
  id: string;
  action: string;
  entity_type: string;
  description: string;
  created_at: string;
  first_name: string;
  last_name: string;
}

function Stat({
  label,
  value,
  icon: Icon,
  tone = 'default',
}: {
  label: string;
  value: string | number | undefined;
  icon: typeof LogIn;
  tone?: 'default' | 'active' | 'done' | 'alert';
}) {
  const toneClass =
    tone === 'active'
      ? 'bg-success-bg text-success'
      : tone === 'done'
        ? 'bg-success/10 text-success'
        : tone === 'alert'
          ? 'bg-danger/10 text-danger'
          : 'bg-cream text-gold';
  return (
    <span className="flex min-h-[110px] w-full items-start justify-between gap-3 rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]">
      <span className="min-w-0">
        <span className="block text-xs font-semibold leading-snug text-muted">{label}</span>
        <strong className="mt-3 block text-[28px] font-normal tracking-tight text-navy">
          {value ?? '—'}
        </strong>
      </span>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${toneClass}`}>
        <Icon size={19} aria-hidden="true" />
      </span>
    </span>
  );
}

function Section({
  eyebrow,
  title,
  action,
  children,
}: {
  eyebrow: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={SECTION_LABEL}>{eyebrow}</p>
          <h2 className="mb-0 mt-1.5 text-xl font-semibold tracking-tight text-navy">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Dashboard() {
  const { user } = useAuth();
  const role = user?.role ?? 'customer';
  const isHotel = role === 'hotel_staff' || role === 'admin';
  const isRestaurant = role === 'restaurant_staff' || role === 'admin';

  const stats = useQuery<{ summary: Summary }>('/dashboard', 30000);
  const bookings = useQuery<{ reservations: Reservation[] }>('/reservations', 20000);
  const activity = useQuery<{ activity: ActivityRow[] }>('/activity', 30000);
  const reload = () => {
    stats.reload();
    bookings.reload();
    activity.reload();
  };

  const s = stats.data?.summary;
  const list = bookings.data?.reservations ?? [];
  const today = s?.today ?? '';

  const arrivals = list.filter(
    (r) => r.hotel?.check_in === today && ['pending', 'confirmed'].includes(r.status),
  );
  const departures = list.filter(
    (r) => r.hotel && r.hotel.check_out <= today && r.status === 'checked_in',
  );
  const pending = list.filter((r) => r.status === 'pending');
  const diningToday = list.filter(
    (r) => r.restaurant?.reservation_date === today && ['pending', 'confirmed', 'arrived', 'seated'].includes(r.status),
  );

  const recent = (activity.data?.activity ?? []).slice(0, 8);

  const cards: Array<{ name: string; value: string | number | undefined; icon: typeof LogIn; tone?: 'default' | 'active' | 'done' | 'alert' }> = [];
  if (isHotel) {
    cards.push(
      { name: 'Arrivals today', value: bookings.data ? arrivals.length : undefined, icon: LogIn },
      { name: 'Departures due', value: bookings.data ? departures.length : undefined, icon: LogOut },
      { name: 'In-house rooms', value: s?.in_house, icon: BedDouble, tone: 'active' },
      { name: 'Need cleaning', value: s?.needs_cleaning, icon: Sparkles, tone: 'alert' },
    );
  }
  if (isRestaurant) {
    cards.push(
      {
        name: 'Dining today',
        value: bookings.data ? diningToday.length : undefined,
        icon: UtensilsCrossed,
        tone: 'active',
      },
      { name: 'Covers today', value: s?.diners, icon: Users },
    );
  }
  cards.push(
    { name: 'Pending attention', value: bookings.data ? pending.length : undefined, icon: Clock, tone: 'alert' },
    { name: 'Net receipts', value: s ? money(s.receipts) : undefined, icon: Wallet },
  );

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Operations</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold leading-tight tracking-tight text-navy max-[650px]:text-[26px]">
            Staff dashboard
          </h1>
          <p className="m-0 max-w-[520px] text-sm text-muted">
            Daily hotel and restaurant operations — arrivals, tables, pending work, and recent activity.
            {s?.today ? ` · ${dateLabel(s.today)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={`${BTN_PRIMARY} no-underline`} to="/walk-in">
            <Plus size={16} aria-hidden="true" />
            New walk-in
          </Link>
          <Link className={`${BTN_GHOST} no-underline`} to="/reservations">
            All reservations
          </Link>
        </div>
      </header>

      <ErrorBox message={stats.error || bookings.error || activity.error} />

      <section aria-label="Summary">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {cards.map((c) => (
            <Stat key={c.name} label={c.name} value={c.value} icon={c.icon} tone={c.tone} />
          ))}
        </div>
      </section>

      <div className="grid gap-8 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-8">
          {isHotel && (
            <Section
              eyebrow="Hotel"
              title="Arrivals & departures"
              action={
                <Link className={`${BTN_GHOST} min-h-9 px-3 text-xs no-underline`} to="/staff/rooms">
                  Rooms board
                </Link>
              }
            >
              <div className={PANEL}>
                {bookings.loading && !bookings.data ? (
                  <Loading />
                ) : (
                  <ReservationTable
                    reservations={[...arrivals, ...departures].slice(0, 8)}
                    onDone={reload}
                  />
                )}
              </div>
            </Section>
          )}

          {isRestaurant && (
            <Section
              eyebrow="Restaurant"
              title="Today’s dining"
              action={
                <Link className={`${BTN_GHOST} min-h-9 px-3 text-xs no-underline`} to="/staff/tables">
                  Tables floor
                </Link>
              }
            >
              <div className={PANEL}>
                {bookings.loading && !bookings.data ? (
                  <Loading />
                ) : (
                  <ReservationTable reservations={diningToday.slice(0, 8)} onDone={reload} />
                )}
              </div>
            </Section>
          )}

          <Section
            eyebrow="Attention"
            title="Pending reservations"
            action={
              <Link className={`${BTN_GHOST} min-h-9 px-3 text-xs no-underline`} to="/reservations">
                Open desk
              </Link>
            }
          >
            <div className={PANEL}>
              {bookings.loading && !bookings.data ? (
                <Loading />
              ) : pending.length === 0 ? (
                <div className="px-6 py-6">
                  <Empty title="Nothing waiting for confirmation" />
                </div>
              ) : (
                <ReservationTable reservations={pending.slice(0, 8)} onDone={reload} />
              )}
            </div>
          </Section>

          {isHotel && (
            <Section eyebrow="Housekeeping" title="Rooms board">
              <RoomsBoard onChanged={reload} />
            </Section>
          )}
        </div>

        <div className="space-y-8">
          <Section
            eyebrow="Audit"
            title="Recent activity"
            action={
              <Link className={`${BTN_GHOST} min-h-9 px-3 text-xs no-underline`} to="/staff/activity">
                Full history
              </Link>
            }
          >
            <div className={PANEL}>
              {activity.loading && !activity.data ? (
                <div className="px-5 py-6">
                  <Loading />
                </div>
              ) : recent.length === 0 ? (
                <div className="px-5 py-6">
                  <Empty title="No recent staff activity" />
                </div>
              ) : (
                <ul className="m-0 list-none divide-y divide-border-soft p-0">
                  {recent.map((row) => (
                    <li key={row.id} className="px-5 py-3.5">
                      <p className="m-0 text-sm font-medium text-navy">{row.description}</p>
                      <p className="mt-1 text-xs text-muted">
                        {row.first_name} {row.last_name} ·{' '}
                        {new Date(row.created_at).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>

          <Section eyebrow="Quick" title="Shortcuts">
            <div className="grid gap-2">
              <Link className={`${BTN_GHOST} justify-start no-underline`} to="/walk-in">
                <Plus size={15} /> Process walk-in booking
              </Link>
              <Link className={`${BTN_GHOST} justify-start no-underline`} to="/staff/transactions">
                <Wallet size={15} /> Review payments
              </Link>
              <Link className={`${BTN_GHOST} justify-start no-underline`} to="/staff/customers">
                <Users size={15} /> Customer list
              </Link>
              {isHotel && (
                <Link className={`${BTN_GHOST} justify-start no-underline`} to="/staff/rooms">
                  <CalendarCheck size={15} /> Check-in / check-out
                </Link>
              )}
              {!isHotel && (
                <Link className={`${BTN_GHOST} justify-start no-underline`} to="/staff/tables">
                  <Check size={15} /> Table occupancy
                </Link>
              )}
              {pending[0] && (
                <Link
                  className={`${BTN_GHOST} justify-start no-underline`}
                  to={`/reservations/${pending[0].id}`}
                >
                  <Ban size={15} /> Open next pending · {pending[0].reservation_reference}
                </Link>
              )}
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
