import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Filter, Search } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { Empty, ErrorBox, Loading } from '../../../components/ui/common';
import { ReservationTable } from '../components/ReservationTable';
import { PANEL, SECTION_LABEL } from '../../../lib/ui';
import { label } from '../../../utils/format';

type Filters = {
  guest: string;
  reference: string;
  date: string;
  room: string;
  status: string;
  payment: string;
};

const blank: Filters = { guest: '', reference: '', date: '', room: '', status: 'all', payment: 'all' };
const PAGE_SIZE = 50;

const statusOptions = ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired', 'no_show'];
const paymentOptions: Array<[string, string]> = [
  ['all', 'Any payment status'],
  ['unpaid', 'Unpaid'],
  ['partial', 'Partially paid'],
  ['paid', 'Paid in full'],
  ['refunded', 'Refunded'],
];

const fieldClass =
  'min-h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-navy placeholder:text-muted focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15';

function buildQuery(filters: Filters, page: number) {
  const params = new URLSearchParams({ type: 'hotel', page: String(page), page_size: String(PAGE_SIZE) });
  if (filters.guest.trim()) params.set('guest', filters.guest.trim());
  if (filters.reference.trim()) params.set('reference', filters.reference.trim());
  if (filters.date) params.set('date', filters.date);
  if (filters.room.trim()) params.set('room', filters.room.trim());
  if (filters.status !== 'all') params.set('status', filters.status);
  if (filters.payment !== 'all') params.set('payment', filters.payment);
  return params.toString();
}

const activeCount = (filters: Filters) =>
  (filters.guest.trim() ? 1 : 0) +
  (filters.reference.trim() ? 1 : 0) +
  (filters.date ? 1 : 0) +
  (filters.room.trim() ? 1 : 0) +
  (filters.status !== 'all' ? 1 : 0) +
  (filters.payment !== 'all' ? 1 : 0);

/**
 * Front-desk ledger of every hotel reservation — pending holds, confirmed future
 * arrivals, in-house guests and closed stays — with filters the desk asks for.
 */
export function AllReservations() {
  const { user } = useAuth();
  const [draft, setDraft] = useState<Filters>(blank);
  const [filters, setFilters] = useState<Filters>(blank);
  const [page, setPage] = useState(1);

  const query = useQuery<{ reservations: Reservation[]; total: number; page: number; page_size: number }>(
    `/reservations?${buildQuery(filters, page)}`,
    30000,
  );

  if (user?.role === 'restaurant_staff')
    return (
      <Empty title="Access required">
        <Link to="/reservations">Open restaurant reservations</Link>
      </Empty>
    );

  const rows = query.data?.reservations ?? [];
  const total = query.data?.total ?? 0;
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  const apply = (next: Filters) => {
    setDraft(next);
    setFilters(next);
    setPage(1);
    query.reload();
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Front desk</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold leading-tight tracking-tight text-navy max-[650px]:text-[26px]">
            All reservations
          </h1>
          <p className="m-0 max-w-[560px] text-sm text-muted">
            Every hotel stay on the books — pending holds, confirmed future arrivals, in-house guests, and past stays.
          </p>
        </div>
        <Button asChild size="sm" className="shrink-0">
          <Link to="/walk-in">New walk-in</Link>
        </Button>
      </header>

      <form
        className="rounded-2xl border border-border-soft bg-white p-4 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2 px-1">
          <Filter size={14} className="text-gold" aria-hidden="true" />
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-gold">Filters</span>
          {activeCount(filters) > 0 && (
            <span className="text-xs text-muted">
              {activeCount(filters)} applied{total ? ` · ${total} matching` : ''}
            </span>
          )}
        </div>
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Guest
            <input
              className={`mt-1 ${fieldClass}`}
              placeholder="Name, email, or phone"
              value={draft.guest}
              onChange={(event) => setDraft({ ...draft, guest: event.target.value })}
            />
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Reservation reference
            <input
              className={`mt-1 ${fieldClass}`}
              placeholder="e.g. H-1006"
              value={draft.reference}
              onChange={(event) => setDraft({ ...draft, reference: event.target.value })}
            />
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Arrival date
            <input
              className={`mt-1 ${fieldClass}`}
              type="date"
              value={draft.date}
              onChange={(event) => setDraft({ ...draft, date: event.target.value })}
            />
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Room
            <input
              className={`mt-1 ${fieldClass}`}
              placeholder="Room number"
              value={draft.room}
              onChange={(event) => setDraft({ ...draft, room: event.target.value })}
            />
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Status
            <select
              className={`mt-1 ${fieldClass}`}
              value={draft.status}
              onChange={(event) => setDraft({ ...draft, status: event.target.value })}
            >
              <option value="all">All statuses</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {label(status)}
                </option>
              ))}
            </select>
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Payment status
            <select
              className={`mt-1 ${fieldClass}`}
              value={draft.payment}
              onChange={(event) => setDraft({ ...draft, payment: event.target.value })}
            >
              {paymentOptions.map(([value, title]) => (
                <option key={value} value={value}>
                  {title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button type="submit">
            <Search size={16} aria-hidden="true" />
            Apply
          </Button>
          <Button type="button" variant="outline" disabled={activeCount(draft) === 0} onClick={() => apply(blank)}>
            Clear filters
          </Button>
        </div>
      </form>

      <ErrorBox message={query.error} />

      <div className={PANEL}>
        {query.loading && !query.data ? (
          <div className="px-6 py-8">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-8">
            <Empty title={activeCount(filters) ? 'No reservations match these filters' : 'No hotel reservations yet'}>
              {activeCount(filters) > 0 && (
                <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => apply(blank)}>
                  Clear filters
                </Button>
              )}
            </Empty>
          </div>
        ) : (
          <ReservationTable reservations={rows} showPayment onDone={() => query.reload()} />
        )}
      </div>

      {total > PAGE_SIZE && (
        <nav className="flex items-center justify-between gap-3 py-1" aria-label="Reservation pages">
          <span className="text-xs text-muted">
            Showing {from}–{to} of {total}
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
              Previous
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={page * PAGE_SIZE >= total} onClick={() => setPage((current) => current + 1)}>
              Next
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}
