import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { LayoutGrid, MapPin, Pencil, Plus, Power, Search, UtensilsCrossed } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { DiningTable, LocationCategory } from '../../../types/models';
import { LOCATION_LABELS } from '../../../types/models';
import { ErrorBox, Success, Loading } from '../../../components/ui/common';
import { Badge } from '@/components/ui/badge';

type TableDraft = {
  id?: string;
  name: string;
  table_number: string;
  location_category: LocationCategory;
  capacity: number;
  active: boolean;
};

const EMPTY_DRAFT: TableDraft = {
  name: '',
  table_number: '',
  location_category: 'west_wing',
  capacity: 2,
  active: true,
};

const LOCATION_ORDER: LocationCategory[] = ['west_wing', 'east_wing', 'terrace', 'private'];

function tableLabel(table: DiningTable) {
  const number = table.table_number?.trim() || table.name;
  const area = LOCATION_LABELS[table.location_category] ?? table.location_category;
  return `Table ${number} · ${area}`;
}

export function Tables() {
  const query = useQuery<{ tables: DiningTable[] }>('/restaurant/tables');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | LocationCategory>('all');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<TableDraft | null>(null);

  const tables = query.data?.tables ?? [];
  const filtered = useMemo(() => {
    const source = query.data?.tables ?? [];
    const needle = search.trim().toLowerCase();
    return source.filter((table) => {
      if (filter !== 'all' && table.location_category !== filter) return false;
      if (!needle) return true;
      return [table.name, table.table_number, LOCATION_LABELS[table.location_category]]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [query.data, filter, search]);

  const grouped = LOCATION_ORDER.map((location) => ({
    location,
    label: LOCATION_LABELS[location],
    tables: filtered.filter((table) => table.location_category === location),
  })).filter((group) => group.tables.length);

  const activeCount = tables.filter((table) => table.active).length;
  const totalSeats = tables.filter((table) => table.active).reduce((sum, table) => sum + table.capacity, 0);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError('');
    setMessage('');
    const payload = {
      name: draft.name.trim(),
      table_number: draft.table_number.trim() || draft.name.trim(),
      location_category: draft.location_category,
      capacity: Number(draft.capacity),
      active: draft.active,
    };
    try {
      if (draft.id) {
        await api(`/restaurant/tables/${draft.id}`, send('PATCH', payload));
        setMessage(`${payload.name} updated.`);
      } else {
        await api('/restaurant/tables', send('POST', payload));
        setMessage(`${payload.name} added to ${LOCATION_LABELS[payload.location_category]}.`);
      }
      setDraft(null);
      query.reload();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(table: DiningTable) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(`/restaurant/tables/${table.id}`, send('PATCH', {
        name: table.name,
        table_number: table.table_number,
        location_category: table.location_category,
        capacity: table.capacity,
        active: !table.active,
      }));
      setMessage(`${tableLabel(table)} ${table.active ? 'taken offline' : 'brought online'}.`);
      query.reload();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-medium text-[#5a6578]">Restaurant floor</p>
          <h1 className="m-0 font-sans text-[34px] font-normal leading-tight tracking-[-.03em] text-[#1e2d4a] max-[650px]:text-[29px]">
            Table management
          </h1>
          <p className="mb-0 mt-2 max-w-[560px] text-sm leading-relaxed text-[#5a6578]">
            Organize dining tables by location, keep table numbers clear for guests, and control which tables accept bookings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-[#5a6578]">{activeCount} active · {totalSeats} seats</span>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-lg bg-[#1e2d4a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1e2d4a]/90 disabled:opacity-50"
            disabled={busy}
            onClick={() => { setDraft({ ...EMPTY_DRAFT }); setError(''); setMessage(''); }}
          >
            <Plus size={16} /> Add table
          </button>
        </div>
      </header>

      <ErrorBox message={query.error || error} />
      <Success message={message} />

      <section className="rounded-xl border border-[#d4c4b0] bg-[#faf9f7] p-4 shadow-[0_8px_24px_rgba(84,34,14,.055)]" aria-label="Table filters">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Search tables</span>
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5a6578]" />
            <input
              className="w-full rounded-lg border border-[#d4c4b0] bg-white py-2.5 pl-9 pr-3 text-sm text-[#1e2d4a] placeholder:text-[#5a6578] focus:border-[#1e2d4a] focus:outline-none"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search number or location…"
            />
          </label>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Filter by location">
            {(['all', ...LOCATION_ORDER] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={filter === key}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  filter === key
                    ? 'border-[#1e2d4a] bg-[#1e2d4a] text-white'
                    : 'border-[#d4c4b0] bg-white text-[#5a6578] hover:border-[#1e2d4a]/40'
                }`}
                onClick={() => setFilter(key)}
              >
                {key === 'all' ? 'All locations' : LOCATION_LABELS[key]}
              </button>
            ))}
          </div>
        </div>
      </section>

      {draft && (
        <section className="rounded-xl border border-[#b08d57] bg-white p-5 shadow-[0_12px_32px_rgba(84,34,14,.08)]" aria-labelledby="table-form-heading">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 id="table-form-heading" className="m-0 text-lg font-semibold text-[#1e2d4a]">
                {draft.id ? 'Edit table' : 'Add table'}
              </h2>
              <p className="mb-0 mt-1 text-sm text-[#5a6578]">
                Table number is what guests see. Location groups tables on the floor plan.
              </p>
            </div>
            <button type="button" className="text-sm text-[#5a6578] hover:text-[#1e2d4a]" onClick={() => setDraft(null)} disabled={busy}>
              Cancel
            </button>
          </div>
          <form className="grid grid-cols-2 gap-4 max-[600px]:grid-cols-1" onSubmit={save}>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-[#5a6578]">
              Internal name
              <input
                className="rounded-lg border border-[#d4c4b0] bg-white px-3 py-2.5 text-sm font-normal text-[#1e2d4a] focus:border-[#1e2d4a] focus:outline-none"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="T13"
                required
                maxLength={40}
                disabled={busy}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-[#5a6578]">
              Table number
              <input
                className="rounded-lg border border-[#d4c4b0] bg-white px-3 py-2.5 text-sm font-normal text-[#1e2d4a] focus:border-[#1e2d4a] focus:outline-none"
                value={draft.table_number}
                onChange={(event) => setDraft({ ...draft, table_number: event.target.value })}
                placeholder="13"
                required
                maxLength={40}
                disabled={busy}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-[#5a6578]">
              Location category
              <select
                className="rounded-lg border border-[#d4c4b0] bg-white px-3 py-2.5 text-sm font-normal text-[#1e2d4a] focus:border-[#1e2d4a] focus:outline-none"
                value={draft.location_category}
                onChange={(event) => setDraft({ ...draft, location_category: event.target.value as LocationCategory })}
                disabled={busy}
              >
                {LOCATION_ORDER.map((location) => (
                  <option key={location} value={location}>{LOCATION_LABELS[location]}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-[#5a6578]">
              Capacity
              <input
                className="rounded-lg border border-[#d4c4b0] bg-white px-3 py-2.5 text-sm font-normal text-[#1e2d4a] focus:border-[#1e2d4a] focus:outline-none"
                type="number"
                min={1}
                max={20}
                value={draft.capacity}
                onChange={(event) => setDraft({ ...draft, capacity: Number(event.target.value) })}
                required
                disabled={busy}
              />
            </label>
            <label className="col-span-full flex cursor-pointer items-center gap-2 text-sm text-[#1e2d4a] max-[600px]:col-span-1">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(event) => setDraft({ ...draft, active: event.target.checked })}
                disabled={busy}
              />
              Accepting bookings (active)
            </label>
            <div className="col-span-full flex gap-3 max-[600px]:col-span-1">
              <button
                type="submit"
                className="rounded-lg bg-[#b08d57] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#9a7848] disabled:opacity-50"
                disabled={busy}
              >
                {busy ? 'Saving…' : draft.id ? 'Save changes' : 'Add table'}
              </button>
              <button
                type="button"
                className="rounded-lg border border-[#d4c4b0] px-5 py-2.5 text-sm text-[#1e2d4a] hover:bg-[#f4f1ec] disabled:opacity-50"
                onClick={() => setDraft(null)}
                disabled={busy}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {query.loading && !query.data ? (
        <Loading />
      ) : (
        <div className="space-y-5">
          {grouped.length === 0 && (
            <p className="rounded-xl border border-dashed border-[#d4c4b0] bg-white p-6 text-center text-sm text-[#5a6578]">
              No tables match this filter.
            </p>
          )}
          {grouped.map((group) => (
            <section
              key={group.location}
              className="overflow-hidden rounded-xl border border-[#d4c4b0] bg-[#faf9f7] shadow-[0_8px_24px_rgba(84,34,14,.055)]"
              aria-labelledby={`location-${group.location}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8edf5] bg-[#f4f1ec] px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-white text-[#b08d57]">
                    <MapPin size={16} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 id={`location-${group.location}`} className="m-0 text-base font-semibold text-[#1e2d4a]">
                      {group.label}
                    </h2>
                    <p className="m-0 text-xs text-[#5a6578]">
                      {group.tables.length} table{group.tables.length === 1 ? '' : 's'} ·{' '}
                      {group.tables.filter((table) => table.active).reduce((sum, table) => sum + table.capacity, 0)} active seats
                    </p>
                  </div>
                </div>
                <Badge variant={group.tables.some((table) => table.active) ? 'gold' : 'secondary'}>
                  {group.tables.filter((table) => table.active).length} online
                </Badge>
              </div>
              <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
                {group.tables.map((table) => (
                  <article
                    key={table.id}
                    className={`rounded-xl border bg-white p-4 shadow-sm ${table.active ? 'border-[#d4c4b0]' : 'border-dashed border-[#d4c4b0] opacity-75'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <UtensilsCrossed size={14} className="text-[#b08d57]" aria-hidden="true" />
                          <strong className="text-sm text-[#1e2d4a]">{tableLabel(table)}</strong>
                        </div>
                        <p className="mb-0 mt-1 text-xs text-[#5a6578]">
                          {table.capacity} seats · {table.name}
                        </p>
                      </div>
                      <Badge variant={table.active ? 'gold' : 'secondary'}>
                        {table.active ? 'Active' : 'Offline'}
                      </Badge>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button
                        type="button"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#d4c4b0] px-3 py-2 text-xs font-semibold text-[#1e2d4a] hover:bg-[#f4f1ec] disabled:opacity-50"
                        disabled={busy}
                        onClick={() => {
                          setDraft({
                            id: table.id,
                            name: table.name,
                            table_number: table.table_number || table.name,
                            location_category: table.location_category,
                            capacity: table.capacity,
                            active: table.active,
                          });
                          setError('');
                          setMessage('');
                        }}
                      >
                        <Pencil size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#d4c4b0] px-3 py-2 text-xs font-semibold text-[#5a6578] hover:bg-[#f4f1ec] disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void toggleActive(table)}
                      >
                        <Power size={13} /> {table.active ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
          <p className="flex items-center gap-2 text-xs text-[#5a6578]">
            <LayoutGrid size={14} aria-hidden="true" />
            Guests see “Table number · Location” on availability results and reservation details.
          </p>
        </div>
      )}
    </div>
  );
}
