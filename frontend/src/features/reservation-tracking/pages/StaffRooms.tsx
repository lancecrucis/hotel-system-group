import { Link } from 'react-router-dom';
import { LogIn, LogOut, Plus, BedDouble } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { ReservationTable } from '../components/ReservationTable';
import { RoomsBoard } from '../components/RoomsBoard';
import { SECTION_LABEL, BTN_PRIMARY, BTN_GHOST, PANEL } from '../../../lib/ui';
import { dateLabel } from '../../../utils/format';

/**
 * Hotel desk: occupancy + housekeeping + today's arrivals/departures.
 */
export function StaffRooms() {
  const bookings = useQuery<{ reservations: Reservation[] }>('/reservations', 20000);
  const dashboard = useQuery<{ summary: { today: string; arrivals: number; departures: number; in_house: number } }>(
    '/dashboard',
    30000,
  );
  const reload = () => {
    bookings.reload();
    dashboard.reload();
  };
  const today = dashboard.data?.summary.today ?? new Date().toISOString().slice(0, 10);
  const list = bookings.data?.reservations ?? [];
  const arrivals = list.filter(
    (r) => r.hotel?.check_in === today && ['pending', 'confirmed'].includes(r.status),
  );
  const departures = list.filter(
    (r) => r.hotel && r.hotel.check_out <= today && r.status === 'checked_in',
  );
  const inHouse = list.filter((r) => r.status === 'checked_in');

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Hotel</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">Hotel rooms</h1>
          <p className="m-0 max-w-[520px] text-sm text-muted">
            Occupancy, housekeeping, arrivals, and departures for the front desk.
            {dashboard.data ? ` · ${dateLabel(today)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={`${BTN_PRIMARY} no-underline`} to="/walk-in">
            <Plus size={16} /> Walk-in stay
          </Link>
          <Link className={`${BTN_GHOST} no-underline`} to="/reservations">
            Reservations
          </Link>
        </div>
      </header>

      <ErrorBox message={bookings.error || dashboard.error} />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { label: 'Arrivals', value: dashboard.data?.summary.arrivals, icon: LogIn },
          { label: 'Departures', value: dashboard.data?.summary.departures, icon: LogOut },
          { label: 'In-house', value: dashboard.data?.summary.in_house, icon: BedDouble },
          {
            label: 'On board',
            value: bookings.data ? inHouse.length : undefined,
            icon: BedDouble,
          },
        ].map((c) => (
          <span
            key={c.label}
            className="flex min-h-[100px] items-start justify-between gap-3 rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]"
          >
            <span>
              <span className="block text-xs font-semibold text-muted">{c.label}</span>
              <strong className="mt-2 block text-[28px] font-normal text-navy">{c.value ?? '—'}</strong>
            </span>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-cream text-gold">
              <c.icon size={18} />
            </span>
          </span>
        ))}
      </div>

      <section>
        <div className="mb-4">
          <p className={SECTION_LABEL}>Housekeeping</p>
          <h2 className="mb-0 mt-1.5 text-xl font-semibold text-navy">Room status</h2>
        </div>
        <RoomsBoard onChanged={reload} />
      </section>

      <section>
        <div className="mb-4">
          <p className={SECTION_LABEL}>Front desk</p>
          <h2 className="mb-0 mt-1.5 text-xl font-semibold text-navy">Today’s arrivals</h2>
        </div>
        <div className={PANEL}>
          {bookings.loading && !bookings.data ? (
            <Loading />
          ) : arrivals.length === 0 ? (
            <div className="px-6 py-6">
              <Empty title="No arrivals today" />
            </div>
          ) : (
            <ReservationTable reservations={arrivals} onDone={reload} />
          )}
        </div>
      </section>

      <section>
        <div className="mb-4">
          <p className={SECTION_LABEL}>Front desk</p>
          <h2 className="mb-0 mt-1.5 text-xl font-semibold text-navy">Departures due</h2>
        </div>
        <div className={PANEL}>
          {bookings.loading && !bookings.data ? (
            <Loading />
          ) : departures.length === 0 ? (
            <div className="px-6 py-6">
              <Empty title="No departures due" />
            </div>
          ) : (
            <ReservationTable reservations={departures} onDone={reload} />
          )}
        </div>
      </section>
    </div>
  );
}
