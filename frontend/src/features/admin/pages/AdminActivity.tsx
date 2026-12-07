import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';

interface ActivityRow {
  id: string;
  action: string;
  entity_type: string;
  description: string;
  created_at: string;
  first_name: string;
  last_name: string;
  role: string;
}

const PAGE_SIZE = 20;

function roleLabel(role: string) {
  if (role === 'admin') return 'Admin';
  if (role === 'hotel_staff') return 'Hotel desk';
  if (role === 'restaurant_staff') return 'Restaurant desk';
  return role.replaceAll('_', ' ');
}

export function AdminActivity() {
  const query = useQuery<{ activity: ActivityRow[] }>('/activity', 30000);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [page, setPage] = useState(1);
  const rows = query.data?.activity ?? [];
  const actions = [...new Set(rows.map((row) => row.action))].sort();
  const filtered = rows.filter((row) =>
    (action === 'all' || row.action === action) &&
    `${row.description} ${row.first_name} ${row.last_name} ${row.entity_type} ${row.action}`
      .toLowerCase().includes(search.trim().toLowerCase()),
  );
  const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(1, pageCount));
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>Audit</p>
        <h1 className="mb-1 mt-2 text-[32px] font-semibold tracking-tight text-navy">Staff activity monitor</h1>
        <p className="m-0 max-w-[580px] text-sm text-muted">Review recent changes to reservations, rooms, tables, and operational settings.</p>
      </header>

      <ErrorBox message={query.error} />

      <section className={PANEL} aria-labelledby="activity-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border-soft px-5 py-4">
          <div>
            <h2 id="activity-heading" className="m-0 text-lg font-semibold text-navy">Recent activity <span className="font-normal text-muted">({rows.length})</span></h2>
            <p className="mb-0 mt-1 text-sm text-muted">Showing the latest recorded actions.</p>
          </div>
          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-[minmax(220px,1fr)_190px]">
            <label className="text-xs font-semibold text-navy">Search activity
              <input className="min-h-10 w-full rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy" type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Details or team member" />
            </label>
            <label className="text-xs font-semibold text-navy">Action
              <select className="min-h-10 w-full rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy" value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }}>
                <option value="all">All actions</option>
                {actions.map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
              </select>
            </label>
          </div>
        </div>

        {query.loading && !query.data ? <div className="px-5 py-8"><Loading /></div> : visible.length ? (
          <ul className="m-0 list-none divide-y divide-border-soft p-0">
            {visible.map((row) => (
              <li key={row.id} className="grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6">
                <div className="min-w-0">
                  <p className="m-0 text-xs font-medium capitalize text-muted">{row.action.replaceAll('_', ' ')} <span aria-hidden="true">·</span> {row.entity_type.replaceAll('_', ' ')}</p>
                  <p className="mb-0 mt-1 break-words text-sm font-medium leading-relaxed text-navy">{row.description}</p>
                  <p className="mb-0 mt-1 text-xs text-muted">{row.first_name} {row.last_name} <span aria-hidden="true">·</span> {roleLabel(row.role)}</p>
                </div>
                <time className="text-xs tabular-nums text-muted sm:whitespace-nowrap" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        ) : <p className="m-0 px-5 py-8 text-sm text-muted">{rows.length ? 'No activity matches these filters.' : 'No activity recorded yet.'}</p>}

        {pageCount > 1 && <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft px-5 py-4" aria-label="Activity pages">
          <span className="text-xs tabular-nums text-muted">Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <span className="min-w-12 text-center text-xs tabular-nums text-muted">{currentPage} / {pageCount}</span>
            <Button type="button" size="sm" variant="outline" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </nav>}
      </section>
    </div>
  );
}
