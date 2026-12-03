import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Filter, Plus, Search } from 'lucide-react';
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
  // Each desk works only its own reservation type.
  const deskType =
    user?.role === 'hotel_staff' ? 'hotel' : user?.role === 'restaurant_staff' ? 'restaurant' : null;
  const statusOptions = deskType === 'restaurant'
    ? ['pending', 'confirmed', 'arrived', 'seated', 'completed', 'cancelled', 'expired', 'no_show']
    : deskType === 'hotel'
      ? ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired', 'no_show']
      : ['pending', 'confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed', 'cancelled', 'expired', 'no_show'];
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
        <header className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-gold">
              {isCustomer ? 'Your stays and dining' : 'Reservations desk'}
            </p>
            <h1 className="m-0 text-[34px] font-semibold leading-tight tracking-tight text-navy max-[650px]:text-[29px]">
              {isCustomer ? 'My reservations' : 'Reservations'}
            </h1>
            <p className="mb-0 mt-2 max-w-[540px] text-sm leading-relaxed text-muted">
              {isCustomer
                ? 'Filter by stage, then open any booking for details.'
                : deskType === 'hotel'
                  ? 'Search and manage hotel stays with one-tap check-in and check-out.'
                  : deskType === 'restaurant'
                    ? 'Search and manage dining reservations with one-tap service actions.'
                    : 'Search and manage hotel stays and dining reservations.'}
            </p>
          </div>
          <Link
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-gold-hover max-[650px]:w-full"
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

        <form
          className="rounded-2xl border border-border-soft bg-white p-4 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch({ ...filters });
            query.reload();
          }}
        >
          <div className="mb-3 flex items-center gap-2 px-1">
            <Filter size={14} className="text-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-gold">Filters</span>
          </div>
          <div
            className={
              isCustomer
                ? 'flex flex-wrap items-end gap-3'
                : `grid items-end gap-3 max-[900px]:grid-cols-2 max-[500px]:grid-cols-1 ${
                    deskType
                      ? 'grid-cols-[minmax(200px,1.4fr)_minmax(150px,.8fr)_auto]'
                      : 'grid-cols-[minmax(200px,1.4fr)_minmax(140px,.75fr)_minmax(150px,.8fr)_auto]'
                  }`
            }
          >
            <label className={isCustomer ? 'min-w-[200px] flex-1 gap-1.5 text-xs font-semibold text-muted' : 'gap-1.5 text-xs font-semibold text-muted'}>
              Search
              <span className="relative mt-1 block">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
                <input
                  className="min-h-11 w-full rounded-lg border border-border bg-white pl-10 pr-3 text-sm text-navy placeholder:text-muted focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
                  aria-label="Search by reference or guest name"
                  placeholder="Reference or guest name"
                  value={filters.search}
                  onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                />
              </span>
            </label>

            {(isCustomer || !deskType) && (
              <label className="gap-1.5 text-xs font-semibold text-muted">
                Type
                <select
                  className="mt-1 min-h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
                  value={filters.type}
                  onChange={(e) => setFilters({ ...filters, type: e.target.value })}
                >
                  <option value="all">{isCustomer ? 'All types' : 'All reservations'}</option>
                  <option value="hotel">Hotel</option>
                  <option value="restaurant">Restaurant</option>
                </select>
              </label>
            )}

            {!isCustomer && (
              <label className="gap-1.5 text-xs font-semibold text-muted">
                Status
                <select
                  className="mt-1 min-h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                >
                  <option value="all">All statuses</option>
                  {statusOptions.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              className={[
                'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#1f7a4d] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#18633e]',
                isCustomer ? '' : 'max-[900px]:col-span-2 max-[500px]:col-span-1',
              ].join(' ')}
            >
              <Search size={16} aria-hidden="true" />
              Apply
            </button>
          </div>
        </form>

        <ErrorBox message={query.error} />

        <div className={isCustomer ? '' : 'overflow-hidden rounded-2xl border border-border-soft bg-white shadow-sm'}>
          {query.loading && !query.data ? (
            <Loading />
          ) : isCustomer ? (
            <MyReservationCards reservations={visible} stage={stage} />
          ) : query.data ? (
            <ReservationTable reservations={query.data.reservations} onDone={() => query.reload()} />
          ) : null}
        </div>
      </div>
      {isCustomer && <ChatWidget />}
    </>
  );
}
