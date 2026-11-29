import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Loading } from '../../../components/ui/common';
import { ReservationTable } from '../components/ReservationTable';
import { MyReservationCards } from '../components/MyReservationCards';
import {
  ReservationStatusHistory,
  filterByStage,
  type HistoryStageId,
} from '../components/ReservationStatusHistory';
import { label } from '../../../utils/format';
import { ChatWidget } from '../../landing/components/ChatWidget';

export function Reservations() {
  const { user } = useAuth();
  const isCustomer = user?.role === 'customer';
  const initial = { search: '', type: 'all', status: 'all' };
  const [filters, setFilters] = useState(initial);
  const [search, setSearch] = useState(initial);
  const [stage, setStage] = useState<HistoryStageId>('all');
  const query = useQuery<{ reservations: Reservation[] }>(`/reservations?${new URLSearchParams(search)}`, 30000);

  const visible = useMemo(() => {
    const list = query.data?.reservations ?? [];
    if (!isCustomer) return list;
    return filterByStage(list, stage);
  }, [query.data, isCustomer, stage]);

  return (
    <>
      <div className="space-y-6">
        <header className="flex items-end justify-between gap-6 max-[650px]:items-start max-[650px]:flex-col">
          <div>
            <p className="mb-2 text-sm font-medium text-muted">
              {isCustomer ? 'Your stays and dining' : 'Reservations desk'}
            </p>
            <h1 className="m-0 text-[34px] font-semibold leading-tight tracking-tight text-navy max-[650px]:text-[29px]">
              {isCustomer ? 'My reservations' : 'Reservations'}
            </h1>
            <p className="mb-0 mt-2 max-w-[540px] text-sm leading-relaxed text-muted">
              {isCustomer
                ? 'Tap a stage to filter your booking history.'
                : 'Search and manage hotel stays and dining reservations.'}
            </p>
          </div>
          <Link
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-navy px-5 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-navy-deep max-[650px]:w-full"
            to={isCustomer ? '/rooms' : '/walk-in'}
          >
            <Plus size={17} aria-hidden="true" />
            {isCustomer ? 'New booking' : 'New walk-in'}
          </Link>
        </header>

        {isCustomer && query.data && (
          <ReservationStatusHistory
            reservations={query.data.reservations}
            active={stage}
            onChange={setStage}
          />
        )}

        {!isCustomer && (
          <form
            className="grid grid-cols-[minmax(220px,1.4fr)_minmax(150px,.75fr)_minmax(160px,.8fr)_auto] items-end gap-3 rounded-xl border border-border-soft bg-surface p-4 max-[900px]:grid-cols-2 max-[500px]:grid-cols-1"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch({ ...filters });
              query.reload();
            }}
          >
            <label className="gap-1.5 text-xs font-semibold text-muted">
              Search reservations
              <span className="relative mt-1 block">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
                <input
                  className="rounded-lg border border-border bg-white pl-10 pr-3 text-sm focus:border-navy focus:ring-2 focus:ring-navy/15"
                  aria-label="Search by reference or guest name"
                  placeholder="Reference or guest name"
                  value={filters.search}
                  onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                />
              </span>
            </label>
            <label className="gap-1.5 text-xs font-semibold text-muted">
              Type
              <select
                className="mt-1 rounded-lg border border-border bg-white text-sm focus:border-navy focus:ring-2 focus:ring-navy/15"
                value={filters.type}
                onChange={(e) => setFilters({ ...filters, type: e.target.value })}
              >
                <option value="all">All reservations</option>
                <option value="hotel">Hotel</option>
                <option value="restaurant">Restaurant</option>
              </select>
            </label>
            <label className="gap-1.5 text-xs font-semibold text-muted">
              Status
              <select
                className="mt-1 rounded-lg border border-border bg-white text-sm focus:border-navy focus:ring-2 focus:ring-navy/15"
                value={filters.status}
                onChange={(e) => setFilters({ ...filters, status: e.target.value })}
              >
                <option value="all">All statuses</option>
                {['pending', 'confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed', 'cancelled', 'expired', 'no_show'].map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
            </label>
            <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-navy bg-navy px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-deep max-[900px]:col-span-2 max-[500px]:col-span-1">
              <Search size={16} aria-hidden="true" />
              Apply filters
            </button>
          </form>
        )}

        {isCustomer && (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch({ ...filters });
              query.reload();
            }}
          >
            <label className="min-w-[220px] flex-1 gap-1.5 text-xs font-semibold text-muted">
              Search
              <span className="relative mt-1 block">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
                <input
                  className="rounded-lg border border-border bg-white pl-10 pr-3 text-sm focus:border-navy focus:ring-2 focus:ring-navy/15"
                  placeholder="Reference or guest name"
                  value={filters.search}
                  onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                />
              </span>
            </label>
            <label className="text-xs font-semibold text-muted">
              Type
              <select
                className="mt-1 block min-h-11 rounded-lg border border-border bg-white px-3 text-sm focus:border-navy focus:ring-2 focus:ring-navy/15"
                value={filters.type}
                onChange={(e) => setFilters({ ...filters, type: e.target.value })}
              >
                <option value="all">All</option>
                <option value="hotel">Hotel</option>
                <option value="restaurant">Restaurant</option>
              </select>
            </label>
            <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-navy-deep">
              <Search size={15} /> Apply
            </button>
          </form>
        )}

        <ErrorBox message={query.error} />
        <div className={isCustomer ? '' : 'overflow-hidden rounded-xl border border-border-soft bg-surface shadow-sm'}>
          {query.loading && !query.data ? (
            <Loading />
          ) : isCustomer ? (
            <MyReservationCards reservations={visible} stage={stage} />
          ) : query.data ? (
            <ReservationTable reservations={query.data.reservations} />
          ) : null}
        </div>
      </div>
      {isCustomer && <ChatWidget />}
    </>
  );
}
