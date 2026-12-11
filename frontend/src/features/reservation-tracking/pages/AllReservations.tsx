import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Filter, Search } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { Empty, ErrorBox, Loading } from '../../../components/ui/common';
import { ReservationLedger } from '../components/ReservationLedger';
import { PANEL, SECTION_LABEL } from '../../../lib/ui';

type DeskType = 'all' | 'hotel' | 'restaurant';
type StatusGroup = 'all' | 'pending' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled';

type Filters = {
  type: DeskType;
  group: StatusGroup;
  payment: string;
  from: string;
  to: string;
  guest: string;
  reference: string;
  place: string;
  sort: 'default' | 'arrival';
};

/** Status groups map onto the existing reservation statuses (same values the desks use). */
const groups: Array<{ value: StatusGroup; title: string; statuses: string; hint: string }> = [
  { value: 'all', title: 'All', statuses: '', hint: '' },
  { value: 'pending', title: 'Pending', statuses: 'pending', hint: 'Awaiting payment or confirmation' },
  { value: 'confirmed', title: 'Confirmed', statuses: 'confirmed', hint: 'Booked, guest not here yet' },
  { value: 'in_progress', title: 'Checked in / seated', statuses: 'checked_in,arrived,seated', hint: 'In-house hotel guests and diners at the restaurant' },
  { value: 'completed', title: 'Completed', statuses: 'checked_out,completed', hint: 'Checked out or visit completed' },
  { value: 'cancelled', title: 'Cancelled', statuses: 'cancelled,no_show,expired', hint: 'Cancelled, no-show, or expired hold' },
];

const paymentOptions: Array<[string, string]> = [
  ['all', 'Any payment status'],
  ['unpaid', 'Unpaid'],
  ['partial', 'Partially paid'],
  ['paid', 'Paid in full'],
  ['refunded', 'Refunded'],
];

const PAGE_SIZE = 50;
const fieldClass =
  'min-h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-navy placeholder:text-muted focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15';

const blankFor = (type: DeskType): Filters => ({
  type, group: 'all', payment: 'all', from: '', to: '', guest: '', reference: '', place: '', sort: 'default',
});

function buildQuery(filters: Filters, page: number) {
  const params = new URLSearchParams({ type: filters.type, page: String(page), page_size: String(PAGE_SIZE) });
  const group = groups.find((item) => item.value === filters.group);
  if (group?.statuses) params.set('status', group.statuses);
  if (filters.payment !== 'all') params.set('payment', filters.payment);
  if (filters.from) params.set('date_from', filters.from);
  if (filters.to) params.set('date_to', filters.to);
  if (filters.guest.trim()) params.set('guest', filters.guest.trim());
  if (filters.reference.trim()) params.set('reference', filters.reference.trim());
  if (filters.place.trim()) params.set('room', filters.place.trim());
  if (filters.sort !== 'default') params.set('sort_status', filters.sort);
  return params.toString();
}

const activeCount = (filters: Filters, lockedType: boolean) =>
  (!lockedType && filters.type !== 'all' ? 1 : 0) +
  (filters.group !== 'all' ? 1 : 0) +
  (filters.payment !== 'all' ? 1 : 0) +
  (filters.from ? 1 : 0) +
  (filters.to ? 1 : 0) +
  (filters.guest.trim() ? 1 : 0) +
  (filters.reference.trim() ? 1 : 0) +
  (filters.place.trim() ? 1 : 0);

/**
 * Reservation ledger for both desks. Hotel and restaurant staff see only their own desk (the
 * server enforces it); admins choose Hotel, Restaurant, or both.
 */
export function AllReservations() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const role = user?.role ?? 'customer';
  const deskType: DeskType | null = role === 'hotel_staff' ? 'hotel' : role === 'restaurant_staff' ? 'restaurant' : null;
  const urlType = searchParams.get('type');
  const initialType: DeskType = deskType ?? (urlType === 'hotel' || urlType === 'restaurant' ? urlType : 'all');

  const [draft, setDraft] = useState<Filters>(() => blankFor(initialType));
  const [filters, setFilters] = useState<Filters>(() => blankFor(initialType));
  const [page, setPage] = useState(1);

  // Sidebar links (?type=hotel / ?type=restaurant) switch the ledger while it is open.
  useEffect(() => {
    if (deskType) return;
    setDraft((current) => (current.type === initialType ? current : { ...current, type: initialType }));
    setFilters((current) => (current.type === initialType ? current : { ...current, type: initialType }));
    setPage(1);
  }, [initialType, deskType]);

  const query = useQuery<{ reservations: Reservation[]; total: number; page: number; page_size: number }>(
    `/reservations?${buildQuery(filters, page)}`,
    30000,
  );

  const rows = query.data?.reservations ?? [];
  const total = query.data?.total ?? 0;
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const locked = deskType !== null;

  const apply = (next: Filters) => {
    setDraft(next);
    setFilters(next);
    setPage(1);
    if (!locked) setSearchParams(next.type === 'all' ? {} : { type: next.type }, { replace: true });
  };

  const eyebrow = filters.type === 'hotel' ? 'Hotel front desk' : filters.type === 'restaurant' ? 'Restaurant desk' : 'Hotel and restaurant';
  const title = filters.type === 'restaurant' ? 'Restaurant reservations' : filters.type === 'hotel' ? 'Hotel reservations' : 'All reservations';
  const count = activeCount(filters, locked);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>{eyebrow}</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold leading-tight tracking-tight text-navy max-[650px]:text-[26px]">{title}</h1>
          <p className="m-0 max-w-[600px] text-sm text-muted">
            Every booking with its desk, room or table, arrival, party size, payment, and where it stands right now.
          </p>
        </div>
        <Button asChild size="sm" className="shrink-0">
          <Link to="/walk-in">{filters.type === 'restaurant' ? 'New reservation' : 'New walk-in'}</Link>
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
          {count > 0 && <span className="text-xs text-muted">{count} applied · {total} matching</span>}
        </div>

        {!locked && (
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Reservation type">
            {(['all', 'hotel', 'restaurant'] as const).map((type) => (
              <Button key={type} type="button" size="sm" variant={filters.type === type ? 'default' : 'outline'} aria-pressed={filters.type === type}
                onClick={() => apply({ ...draft, type })}>
                {type === 'all' ? 'Hotel and restaurant' : type === 'hotel' ? 'Hotel' : 'Restaurant'}
              </Button>
            ))}
          </div>
        )}

        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Reservation status">
          {groups.map((group) => (
            <Button key={group.value} type="button" size="sm" title={group.hint || undefined}
              variant={filters.group === group.value ? 'default' : 'outline'} aria-pressed={filters.group === group.value}
              onClick={() => apply({ ...draft, group: group.value })}>
              {group.title}
            </Button>
          ))}
        </div>

        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Arrival from
            <input className={`mt-1 ${fieldClass}`} type="date" value={draft.from} max={draft.to || undefined}
              onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Arrival to
            <input className={`mt-1 ${fieldClass}`} type="date" value={draft.to} min={draft.from || undefined}
              onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Payment status
            <select className={`mt-1 ${fieldClass}`} value={draft.payment} onChange={(event) => setDraft({ ...draft, payment: event.target.value })}>
              {paymentOptions.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Sort by
            <select className={`mt-1 ${fieldClass}`} value={draft.sort} onChange={(event) => setDraft({ ...draft, sort: event.target.value as Filters['sort'] })}>
              <option value="default">Newest booking first</option>
              <option value="arrival">Arrival date</option>
            </select>
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Guest
            <input className={`mt-1 ${fieldClass}`} placeholder="Name, email, or phone" value={draft.guest}
              onChange={(event) => setDraft({ ...draft, guest: event.target.value })} />
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            Reservation reference
            <input className={`mt-1 ${fieldClass}`} placeholder="e.g. H-1006" value={draft.reference}
              onChange={(event) => setDraft({ ...draft, reference: event.target.value })} />
          </label>
          <label className="gap-1.5 text-xs font-semibold text-muted">
            {draft.type === 'hotel' ? 'Room' : draft.type === 'restaurant' ? 'Table' : 'Room or table'}
            <input className={`mt-1 ${fieldClass}`} placeholder={draft.type === 'hotel' ? 'Room number' : draft.type === 'restaurant' ? 'Table name or number' : 'Room number or table'}
              value={draft.place} onChange={(event) => setDraft({ ...draft, place: event.target.value })} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit">
              <Search size={16} aria-hidden="true" />
              Apply
            </Button>
            <Button type="button" variant="outline" disabled={activeCount(draft, locked) === 0} onClick={() => apply(blankFor(locked ? draft.type : 'all'))}>
              Clear
            </Button>
          </div>
        </div>
      </form>

      <ErrorBox message={query.error} />

      <div className={PANEL}>
        {query.loading && !query.data ? (
          <div className="px-6 py-8"><Loading /></div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-8">
            <Empty title={count ? 'No reservations match these filters' : 'No reservations yet'}>
              {count > 0 && (
                <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => apply(blankFor(locked ? filters.type : 'all'))}>
                  Clear filters
                </Button>
              )}
            </Empty>
          </div>
        ) : (
          <ReservationLedger reservations={rows} showType={filters.type === 'all'} onDone={() => query.reload()} />
        )}
      </div>

      {total > PAGE_SIZE && (
        <nav className="flex items-center justify-between gap-3 py-1" aria-label="Reservation pages">
          <span className="text-xs text-muted">Showing {from}–{to} of {total}</span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button>
            <Button type="button" variant="outline" size="sm" disabled={page * PAGE_SIZE >= total} onClick={() => setPage((current) => current + 1)}>Next</Button>
          </div>
        </nav>
      )}
    </div>
  );
}
