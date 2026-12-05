import { Button } from '@/components/ui/button';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, MapPin, Plus, Search, Users } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import type { DiningTable, LocationCategory, Reservation } from '../../../types/models';
import { LOCATION_LABELS, tableDisplayLabel } from '../../../types/models';
import { ErrorBox, Loading, Empty, Badge } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';
import { ReservationTable } from '../components/ReservationTable';
import { Tables } from '../../restaurant-reservations/pages/Tables';
import { dateLabel } from '../../../utils/format';

type Occupancy = 'free' | 'reserved' | 'occupied' | 'offline';

/**
 * Restaurant desk floor: live table occupancy for today + upcoming bookings.
 * Table inventory CRUD lives in the Tables section below (restaurant/admin).
 */
export function StaffTables() {
  const { user } = useAuth();
  const tablesQuery = useQuery<{ tables: DiningTable[] }>('/restaurant/tables', 20000);
  const bookings = useQuery<{ reservations: Reservation[] }>('/reservations', 15000);
  const dashboard = useQuery<{ summary: { today: string; diners: number } }>('/dashboard', 30000);
  const [search, setSearch] = useState('');
  const [showInventory, setShowInventory] = useState(false);

  const today = dashboard.data?.summary.today ?? new Date().toISOString().slice(0, 10);

  const tables = tablesQuery.data?.tables ?? [];
  const list = bookings.data?.reservations ?? [];

  const todayBookings = useMemo(
    () =>
      list.filter(
        (r) =>
          r.restaurant?.reservation_date === today &&
          ['pending', 'confirmed', 'arrived', 'seated', 'completed'].includes(r.status),
      ),
    [list, today],
  );

  const occupancyByTable = useMemo(() => {
    const nowTime = new Date().toTimeString().slice(0, 5);
    const map = new Map<string, Occupancy>();
    for (const t of tables) map.set(t.id, t.active ? 'free' : 'offline');
    for (const r of todayBookings) {
      const id = r.restaurant?.table_name;
      if (!id) continue;
      const table = tables.find((t) => t.name === id || t.table_number === id || tableDisplayLabel(t).includes(id));
      if (!table) continue;
      if (['arrived', 'seated'].includes(r.status)) map.set(table.id, 'occupied');
      else if (['confirmed', 'pending'].includes(r.status)) {
        const start = r.restaurant!.start_time.slice(0, 5);
        const end = r.restaurant!.end_time.slice(0, 5);
        if (nowTime >= start && nowTime < end) map.set(table.id, 'reserved');
        else if (map.get(table.id) !== 'occupied') map.set(table.id, 'reserved');
      }
    }
    return map;
  }, [tables, todayBookings]);

  const filtered = tables.filter((t) => {
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return [t.name, t.table_number, LOCATION_LABELS[t.location_category as LocationCategory]]
      .join(' ')
      .toLowerCase()
      .includes(needle);
  });

  const counts = {
    total: tables.filter((t) => t.active).length,
    free: tables.filter((t) => t.active && (occupancyByTable.get(t.id) ?? 'free') === 'free').length,
    reserved: tables.filter((t) => t.active && occupancyByTable.get(t.id) === 'reserved').length,
    occupied: tables.filter((t) => t.active && occupancyByTable.get(t.id) === 'occupied').length,
  };

  const tone: Record<Occupancy, string> = {
    free: 'border-success/35 bg-success-bg text-success',
    reserved: 'border-gold/40 bg-gold/10 text-navy',
    occupied: 'border-navy/30 bg-navy/10 text-navy',
    offline: 'border-border bg-cream text-muted',
  };
  const statusLabel: Record<Occupancy, string> = {
    free: 'Available',
    reserved: 'Reserved',
    occupied: 'Occupied',
    offline: 'Offline',
  };

  const upcoming = todayBookings
    .filter((r) => ['pending', 'confirmed', 'arrived', 'seated'].includes(r.status))
    .sort((a, b) => (a.restaurant!.start_time || '').localeCompare(b.restaurant!.start_time || ''));

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Restaurant</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
            Restaurant tables
          </h1>
          <p className="m-0 max-w-[520px] text-sm text-muted">
            Live floor occupancy, today’s bookings, and table inventory.
            {dashboard.data ? ` · ${dateLabel(today)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link to="/walk-in"><Plus size={16} />Walk-in table</Link></Button>
          {(user?.role === 'restaurant_staff' || user?.role === 'admin') && <Button
            type="button"
            variant="outline"
            onClick={() => setShowInventory((v) => !v)}
          >
            {showInventory ? 'Hide inventory' : 'Manage inventory'}
          </Button>}
        </div>
      </header>

      <ErrorBox message={tablesQuery.error || bookings.error || dashboard.error} />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { label: 'Active tables', value: counts.total },
          { label: 'Available', value: counts.free },
          { label: 'Reserved', value: counts.reserved },
          { label: 'Occupied', value: counts.occupied },
        ].map((c) => (
          <span
            key={c.label}
            className="rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]"
          >
            <span className="block text-xs font-semibold text-muted">{c.label}</span>
            <strong className="mt-2 block text-[28px] font-normal text-navy">{c.value}</strong>
          </span>
        ))}
      </div>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className={SECTION_LABEL}>Floor</p>
            <h2 className="mb-0 mt-1.5 text-xl font-semibold text-navy">Table status</h2>
          </div>
          <label className="flex min-h-10 w-full max-w-[260px] items-center gap-2 rounded-lg border border-border bg-white px-3">
            <Search size={15} className="text-muted" aria-hidden="true" />
            <input
              className="min-h-9 w-full border-0 bg-transparent text-sm text-navy outline-none"
              placeholder="Search tables"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search tables"
            />
          </label>
        </div>

        {tablesQuery.loading && !tablesQuery.data ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty title="No tables match" />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {filtered.map((table) => {
              const occ = occupancyByTable.get(table.id) ?? 'free';
              const booking = todayBookings.find(
                (r) =>
                  ['arrived', 'seated', 'confirmed', 'pending'].includes(r.status) &&
                  (r.restaurant?.table_name === table.name ||
                    r.restaurant?.table_name === table.table_number),
              );
              return (
                <article
                  key={table.id}
                  className="rounded-xl border border-border-soft bg-white p-4 shadow-[0_8px_20px_rgba(30,45,74,0.05)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="grid h-10 w-10 place-items-center rounded-lg bg-cream text-gold">
                      <LayoutGrid size={18} aria-hidden="true" />
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tone[occ]}`}
                    >
                      {statusLabel[occ]}
                    </span>
                  </div>
                  <h3 className="mb-1 mt-3 text-sm font-semibold text-navy">
                    {tableDisplayLabel(table) || table.name}
                  </h3>
                  <p className="m-0 flex items-center gap-1 text-xs text-muted">
                    <MapPin size={12} /> {LOCATION_LABELS[table.location_category as LocationCategory]}
                  </p>
                  <p className="mb-0 mt-1 flex items-center gap-1 text-xs text-muted">
                    <Users size={12} /> {table.capacity} seats
                  </p>
                  {booking && (
                    <p className="mt-2 border-t border-border-soft pt-2 text-[11px] text-navy">
                      <Link className="font-semibold text-gold underline-offset-2 hover:underline" to={`/reservations/${booking.id}`}>
                        {booking.reservation_reference}
                      </Link>
                      <span className="block text-muted">
                        {booking.contact_name} · {booking.restaurant!.start_time.slice(0, 5)}
                      </span>
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-4">
          <p className={SECTION_LABEL}>Bookings</p>
          <h2 className="mb-0 mt-1.5 text-xl font-semibold text-navy">Today’s reservations</h2>
        </div>
        <div className={PANEL}>
          {bookings.loading && !bookings.data ? (
            <Loading />
          ) : upcoming.length === 0 ? (
            <div className="px-6 py-6">
              <Empty title="No dining reservations today" />
            </div>
          ) : (
            <ReservationTable
              reservations={upcoming}
              onDone={() => {
                bookings.reload();
                dashboard.reload();
              }}
            />
          )}
        </div>
      </section>

      {showInventory && (
        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className={SECTION_LABEL}>Inventory</p>
              <h2 className="mb-0 mt-1.5 text-xl font-semibold text-navy">Table setup</h2>
            </div>
            <Badge status="active" />
          </div>
          <Tables />
        </section>
      )}
    </div>
  );
}
