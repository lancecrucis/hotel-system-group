import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BedDouble,
  CalendarRange,
  DollarSign,
  Megaphone,
  Percent,
  TriangleAlert,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { SECTION_LABEL, BTN_GHOST, PANEL } from '../../../lib/ui';
import { money } from '../../../utils/format';

interface AdminStats {
  summary: Record<string, number | string>;
  by_type: Array<{ type: string; count: number; total: string }>;
  by_status: Array<{ status: string; count: number }>;
  revenue_14d: Array<{ day: string; iso: string; revenue: string; payments: number }>;
  rooms: Array<{ status: string; housekeeping_status: string; count: number }>;
  tables: { total: number; active: number };
  staff: Array<{ role: string; count: number }>;
}

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  created_at: string;
}

function Kpi({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
}: {
  label: string;
  value: string | number | undefined;
  hint?: string;
  icon: typeof DollarSign;
  tone?: 'default' | 'gold' | 'alert' | 'ok';
}) {
  const toneClass =
    tone === 'gold'
      ? 'bg-gold/10 text-gold'
      : tone === 'alert'
        ? 'bg-danger/10 text-danger'
        : tone === 'ok'
          ? 'bg-success-bg text-success'
          : 'bg-cream text-navy';
  return (
    <article className="flex min-h-[120px] items-start justify-between gap-3 rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]">
      <div className="min-w-0">
        <p className="m-0 text-xs font-semibold text-muted">{label}</p>
        <p className="mb-0 mt-3 text-[28px] font-semibold leading-none tracking-tight text-navy">
          {value ?? '—'}
        </p>
        {hint && <p className="mb-0 mt-2 text-[11px] text-muted">{hint}</p>}
      </div>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${toneClass}`}>
        <Icon size={20} aria-hidden="true" />
      </span>
    </article>
  );
}

function BarChart({ rows }: { rows: Array<{ day: string; iso?: string; revenue: string }> }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.revenue)));
  return (
    <div className="flex h-[200px] items-end gap-1.5 px-1 pb-1" role="img" aria-label="14-day revenue chart">
      {rows.map((row, index) => {
        const h = Math.round((Number(row.revenue) / max) * 160);
        return (
          <div key={row.iso ?? `${row.day}-${index}`} className="group flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="text-[9px] font-semibold text-muted opacity-0 transition group-hover:opacity-100">
              {money(row.revenue)}
            </span>
            <div
              className="w-full rounded-t-md bg-gradient-to-t from-navy to-navy-mid transition-all group-hover:from-gold group-hover:to-gold-soft"
              style={{ height: `${Math.max(4, h)}px` }}
              title={`${row.day}: ${money(row.revenue)}`}
            />
            <span className="text-[9px] text-muted">{row.day}</span>
          </div>
        );
      })}
    </div>
  );
}

function StatusBars({ rows }: { rows: Array<{ status: string; count: number }> }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const tone = (status: string) =>
    ['cancelled', 'expired', 'no_show'].includes(status)
      ? 'bg-danger'
      : ['pending'].includes(status)
        ? 'bg-gold'
        : 'bg-success';
  return (
    <ul className="m-0 list-none space-y-3 p-0">
      {rows.map((row) => (
        <li key={row.status}>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium capitalize text-navy">{row.status.replaceAll('_', ' ')}</span>
            <span className="font-semibold text-muted">{row.count}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-cream">
            <div
              className={`h-full rounded-full ${tone(row.status)}`}
              style={{ width: `${Math.max(6, (row.count / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function AdminDashboard() {
  const stats = useQuery<AdminStats>('/admin/stats', 30000);
  const announcements = useQuery<{ announcements: AnnouncementRow[] }>('/admin/announcements', 60000);
  const s = stats.data?.summary;
  const revenueRows = stats.data?.revenue_14d ?? [];
  const maxRevenue = Math.max(1, ...revenueRows.map((r) => Number(r.revenue)));
  const rooms = stats.data?.rooms ?? [];
  const roomTotal = rooms.reduce((n, r) => n + r.count, 0);
  const roomAvailable =
    rooms.filter((r) => r.status === 'available').reduce((n, r) => n + r.count, 0) || Number(s?.rooms_available ?? 0);
  const occupancy = roomTotal ? Math.round(((roomTotal - roomAvailable) / roomTotal) * 100) : 0;
  const staffCount = Number(s?.staff_count ?? 0);
  const recent = (announcements.data?.announcements ?? []).slice(0, 4);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Oversight</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy max-[650px]:text-[26px]">
            Business dashboard
          </h1>
          <p className="m-0 max-w-[560px] text-sm text-muted">
            Revenue, bookings, occupancy, and coordination signals across hotel and restaurant — not
            desk operations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={`${BTN_GHOST} no-underline`} to="/admin/reports">
            Full reports <ArrowRight size={15} />
          </Link>
          <Link className={`${BTN_GHOST} no-underline`} to="/admin/announcements">
            <Megaphone size={15} /> Post update
          </Link>
        </div>
      </header>

      <ErrorBox message={stats.error || announcements.error} />
      {stats.loading && !stats.data ? <Loading /> : null}

      {stats.data && (
        <>
          <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6" aria-label="Key metrics">
            <Kpi
              label="Revenue (7d)"
              value={money(Number(s?.revenue_7d ?? 0))}
              hint={`Today ${money(Number(s?.revenue_today ?? 0))}`}
              icon={DollarSign}
              tone="gold"
            />
            <Kpi
              label="Bookings (7d)"
              value={s?.bookings_7d}
              hint={`${s?.bookings_today} today`}
              icon={CalendarRange}
            />
            <Kpi
              label="Active bookings"
              value={s?.active_bookings}
              hint="Pending + confirmed + in progress"
              icon={Percent}
              tone="ok"
            />
            <Kpi
              label="Room occupancy"
              value={`${occupancy}%`}
              hint={`${roomAvailable}/${roomTotal || s?.rooms_total} available`}
              icon={BedDouble}
            />
            <Kpi
              label="Staff accounts"
              value={staffCount}
              hint={`${s?.customer_count} guests`}
              icon={UserRound}
            />
            <Kpi
              label="Open complaints"
              value={s?.open_complaints}
              hint="Needs admin review"
              icon={TriangleAlert}
              tone={Number(s?.open_complaints) > 0 ? 'alert' : 'ok'}
            />
          </section>

          <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            <section className={PANEL}>
              <div className="flex items-end justify-between gap-3 border-b border-border-soft px-5 py-4">
                <div>
                  <p className={SECTION_LABEL}>Analytics</p>
                  <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Revenue — last 14 days</h2>
                </div>
                <span className="text-xs text-muted">Peak {money(maxRevenue)}</span>
              </div>
              <div className="px-4 pb-4 pt-5">
                <BarChart rows={revenueRows} />
              </div>
            </section>

            <section className={PANEL}>
              <div className="border-b border-border-soft px-5 py-4">
                <p className={SECTION_LABEL}>Mix</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Reservation status (30d)</h2>
              </div>
              <div className="px-5 py-5">
                {stats.data.by_status.length === 0 ? (
                  <Empty title="No reservations in range" />
                ) : (
                  <StatusBars rows={stats.data.by_status} />
                )}
                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border-soft pt-4">
                  {stats.data.by_type.map((row) => (
                    <div key={row.type} className="rounded-xl bg-surface px-3 py-3">
                      <p className="m-0 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                        {row.type === 'hotel' ? (
                          <BedDouble size={12} />
                        ) : (
                          <UtensilsCrossed size={12} />
                        )}
                        {row.type}
                      </p>
                      <p className="mb-0 mt-1 text-xl font-semibold text-navy">{row.count}</p>
                      <p className="mb-0 text-[11px] text-muted">{money(Number(row.total))} booked</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <section className={PANEL}>
              <div className="border-b border-border-soft px-5 py-4">
                <p className={SECTION_LABEL}>Rooms</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Inventory snapshot</h2>
              </div>
              <ul className="m-0 list-none divide-y divide-border-soft p-0">
                {rooms.map((row) => (
                  <li
                    key={`${row.status}-${row.housekeeping_status}`}
                    className="flex items-center justify-between px-5 py-3 text-sm"
                  >
                    <span className="capitalize text-navy">
                      {row.status} · {row.housekeeping_status.replaceAll('_', ' ')}
                    </span>
                    <strong className="text-navy">{row.count}</strong>
                  </li>
                ))}
                {!rooms.length && (
                  <li className="px-5 py-4 text-sm text-muted">No room inventory</li>
                )}
              </ul>
            </section>

            <section className={PANEL}>
              <div className="border-b border-border-soft px-5 py-4">
                <p className={SECTION_LABEL}>Restaurant</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Tables</h2>
              </div>
              <div className="px-5 py-6">
                <p className="m-0 text-[40px] font-semibold leading-none text-navy">
                  {stats.data.tables?.active ?? 0}
                </p>
                <p className="mb-0 mt-2 text-sm text-muted">
                  active of {stats.data.tables?.total ?? 0} configured
                </p>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-cream">
                  <div
                    className="h-full rounded-full bg-gold"
                    style={{
                      width: `${
                        stats.data.tables?.total
                          ? Math.round(
                              ((stats.data.tables.active || 0) / stats.data.tables.total) * 100,
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </section>

            <section className={PANEL}>
              <div className="flex items-center justify-between border-b border-border-soft px-5 py-4">
                <div>
                  <p className={SECTION_LABEL}>Comms</p>
                  <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Announcements</h2>
                </div>
                <Link className="text-xs font-semibold text-gold no-underline hover:underline" to="/admin/announcements">
                  Manage
                </Link>
              </div>
              <ul className="m-0 list-none divide-y divide-border-soft p-0">
                {recent.length === 0 ? (
                  <li className="px-5 py-6 text-sm text-muted">No announcements yet.</li>
                ) : (
                  recent.map((a) => (
                    <li key={a.id} className="px-5 py-3">
                      <p className="m-0 truncate text-sm font-semibold text-navy">
                        {a.pinned && <span className="mr-1 text-gold">★</span>}
                        {a.title}
                      </p>
                      <p className="mb-0 mt-0.5 line-clamp-2 text-xs text-muted">{a.body}</p>
                    </li>
                  ))
                )}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
