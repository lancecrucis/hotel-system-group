import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { ReservationTable } from '../../reservation-tracking/components/ReservationTable';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';
import { dateLabel } from '../../../utils/format';

/**
 * Read-only monitor of hotel + restaurant reservations (admin oversight).
 */
export function AdminMonitor() {
  const query = useQuery<{ reservations: Reservation[] }>('/reservations', 20000);
  const [search, setSearch] = useState('');
  const [type, setType] = useState<'all' | 'hotel' | 'restaurant'>('all');
  const [status, setStatus] = useState('all');

  const list = useMemo(() => {
    let rows = query.data?.reservations ?? [];
    if (type !== 'all') rows = rows.filter((r) => r.reservation_type === type);
    if (status !== 'all') rows = rows.filter((r) => r.status === status);
    const needle = search.trim().toLowerCase();
    if (needle)
      rows = rows.filter((r) =>
        [r.reservation_reference, r.contact_name, r.contact_email].join(' ').toLowerCase().includes(needle),
      );
    return rows.slice(0, 100);
  }, [query.data, type, status, search]);

  const counts = useMemo(() => {
    const all = query.data?.reservations ?? [];
    return {
      total: all.length,
      pending: all.filter((r) => r.status === 'pending').length,
      active: all.filter((r) =>
        ['confirmed', 'checked_in', 'arrived', 'seated'].includes(r.status),
      ).length,
      cancelled: all.filter((r) => ['cancelled', 'expired', 'no_show'].includes(r.status)).length,
      hotel: all.filter((r) => r.reservation_type === 'hotel').length,
      dining: all.filter((r) => r.reservation_type === 'restaurant').length,
    };
  }, [query.data]);

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>Monitor</p>
        <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
          Reservation monitor
        </h1>
        <p className="m-0 max-w-[560px] text-sm text-muted">
          Live view of hotel and restaurant bookings across both desks. Open a record for full
          history — day-to-day actions stay with staff operations.
        </p>
      </header>

      <ErrorBox message={query.error} />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {[
          { label: 'Total', value: counts.total },
          { label: 'Pending', value: counts.pending },
          { label: 'Active', value: counts.active },
          { label: 'Cancelled', value: counts.cancelled },
          { label: 'Hotel', value: counts.hotel },
          { label: 'Dining', value: counts.dining },
        ].map((c) => (
          <span
            key={c.label}
            className="rounded-xl border border-border-soft bg-white px-4 py-3 shadow-sm"
          >
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted">
              {c.label}
            </span>
            <strong className="mt-1 block text-xl font-semibold text-navy">{c.value}</strong>
          </span>
        ))}
      </section>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border-soft bg-white p-4 shadow-sm">
        <label className="flex min-h-10 flex-1 items-center gap-2 rounded-lg border border-border bg-white px-3 min-w-[200px]">
          <Search size={15} className="text-muted" aria-hidden="true" />
          <input
            className="min-h-8 w-full border-0 bg-transparent text-sm text-navy outline-none"
            placeholder="Reference, guest, or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search reservations"
          />
        </label>
        <select
          className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm text-navy outline-none focus:border-gold"
          value={type}
          onChange={(e) => setType(e.target.value as typeof type)}
          aria-label="Booking type"
        >
          <option value="all">All types</option>
          <option value="hotel">Hotel</option>
          <option value="restaurant">Restaurant</option>
        </select>
        <select
          className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm text-navy outline-none focus:border-gold"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Status"
        >
          {['all', 'pending', 'confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed', 'cancelled', 'expired', 'no_show'].map(
            (s) => (
              <option key={s} value={s}>
                {s === 'all' ? 'All statuses' : s.replaceAll('_', ' ')}
              </option>
            ),
          )}
        </select>
        <span className="ml-auto text-xs text-muted">
          Showing {list.length} · updated {dateLabel(new Date().toISOString().slice(0, 10))}
        </span>
      </div>

      <div className={PANEL}>
        {query.loading && !query.data ? (
          <div className="px-6 py-8">
            <Loading />
          </div>
        ) : list.length === 0 ? (
          <div className="px-6 py-8">
            <Empty title="No reservations match" />
          </div>
        ) : (
          <ReservationTable reservations={list} />
        )}
      </div>

      <p className="text-xs text-muted">
        Need to change a booking?{' '}
        <Link className="font-semibold text-gold underline-offset-2 hover:underline" to="/overview">
          Open staff operations
        </Link>{' '}
        or open a reservation for permitted actions.
      </p>
    </div>
  );
}
