import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { ReservationTable } from '../../reservation-tracking/components/ReservationTable';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';

/**
 * Read-only monitor of hotel + restaurant reservations (admin oversight).
 */
export function AdminMonitor() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [type, setType] = useState<'all' | 'hotel' | 'restaurant'>('all');
  const [status, setStatus] = useState('all');
  const query = useQuery<{ reservations: Reservation[]; total: number; page: number; page_size: number; summary: { total: number; pending: number; active: number; cancelled: number; hotel: number; dining: number } }>(
    `/reservations?${new URLSearchParams({ search, type, status, page: String(page), page_size: '10' })}`, 20000,
  );

  const list = query.data?.reservations ?? [];
  const pageCount = Math.ceil((query.data?.total ?? 0) / 10);
  const firstPageButton = Math.min(Math.max(1, page - 2), Math.max(1, pageCount - 4));

  const counts = useMemo(() => {
    const all = query.data?.summary;
    return {
      total: all?.total ?? 0,
      pending: all?.pending ?? 0,
      active: all?.active ?? 0,
      cancelled: all?.cancelled ?? 0,
      hotel: all?.hotel ?? 0,
      dining: all?.dining ?? 0,
    };
  }, [query.data]);

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>Monitor</p>
        <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
          Reservation monitor
        </h1>
        <p className="m-0 max-w-[560px] text-sm text-muted">Review hotel and restaurant reservations across both desks.</p>
      </header>

      <ErrorBox message={query.error} />

      <section className={`${PANEL} grid grid-cols-2 gap-px bg-border-soft sm:grid-cols-3 lg:grid-cols-6`} aria-label="Reservation summary">
        {[
          { label: 'Total', value: counts.total },
          { label: 'Pending', value: counts.pending },
          { label: 'Active', value: counts.active },
          { label: 'Cancelled', value: counts.cancelled },
          { label: 'Hotel', value: counts.hotel },
          { label: 'Dining', value: counts.dining },
        ].map((c) => (
          <div key={c.label} className="min-w-0 bg-white px-4 py-4">
            <span className="block text-xs font-medium text-muted">
              {c.label}
            </span>
            <strong className="mt-1 block text-2xl font-semibold tabular-nums text-navy">{c.value}</strong>
          </div>
        ))}
      </section>

      <section className={`${PANEL} grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(240px,1fr)_180px_180px]`} aria-label="Filter reservations">
        <label className="text-xs font-semibold text-navy">Search
          <span className="relative mt-1.5 block"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            className="min-h-11 w-full rounded-lg border border-border bg-white pl-10 pr-3 text-sm font-normal text-navy outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            placeholder="Reference, guest, or email"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            aria-label="Search reservations"
          /></span>
        </label>
        <label className="text-xs font-semibold text-navy">Booking type
        <select
          className="mt-1.5 min-h-11 w-full rounded-lg border border bg-white px-3 text-sm font-normal text-navy outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
          value={type}
          onChange={(e) => { setType(e.target.value as typeof type); setPage(1); }}
          aria-label="Booking type"
        >
          <option value="all">All types</option>
          <option value="hotel">Hotel</option>
          <option value="restaurant">Restaurant</option>
        </select></label>
        <label className="text-xs font-semibold text-navy">Status
        <select
          className="mt-1.5 min-h-11 w-full rounded-lg border border bg-white px-3 text-sm font-normal text-navy outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          aria-label="Status"
        >
          {['all', 'pending', 'confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed', 'cancelled', 'expired', 'no_show'].map(
            (s) => (
              <option key={s} value={s}>
                {s === 'all' ? 'All statuses' : s.replaceAll('_', ' ')}
              </option>
            ),
          )}
        </select></label>
      </section>

      <div className={PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-soft px-5 py-4">
          <div><h2 className="text-base font-semibold text-navy">Reservations</h2><p className="mt-0.5 text-xs text-muted">Open a record to view its history and details.</p></div>
          <span className="text-xs font-medium tabular-nums text-muted">{query.data?.total ?? 0} matching</span>
        </div>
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
      {query.data && query.data.total > query.data.page_size && (
        <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft px-5 py-4" aria-label="Reservation pages">
          <span className="text-xs text-muted">Showing {(page - 1) * query.data.page_size + 1}–{Math.min(page * query.data.page_size, query.data.total)} of {query.data.total}</span>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button>
            {Array.from({ length: Math.min(5, pageCount) }, (_, index) => firstPageButton + index).map((number) => <Button key={number} type="button" size="sm" variant={number === page ? 'default' : 'outline'} aria-label={`Page ${number}`} aria-current={number === page ? 'page' : undefined} onClick={() => setPage(number)}>{number}</Button>)}
            <Button type="button" size="sm" variant="outline" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>Next</Button>
          </div>
        </nav>
      )}
      </div>

    </div>
  );
}
