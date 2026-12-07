import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BedDouble,
  CalendarRange,
  DollarSign,
  Percent,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';
import { money } from '../../../utils/format';

interface AdminStats {
  summary: Record<string, number | string>;
  by_type: Array<{ type: string; count: number; total: string }>;
  by_status: Array<{ status: string; count: number }>;
  revenue_14d: Array<{ day: string; iso: string; revenue: string; payments: number }>;
  rooms: Array<{ status: string; count: number }>;
  tables: { total: number; active: number };
  staff: Array<{ role: string; count: number }>;
}

const BAR_HEIGHTS = [
  'h-[4px]',
  'h-[24px]',
  'h-[44px]',
  'h-[64px]',
  'h-[84px]',
  'h-[104px]',
  'h-[124px]',
  'h-[144px]',
  'h-[160px]',
];
const BAR_WIDTHS = [
  'w-[6%]',
  'w-[10%]',
  'w-[20%]',
  'w-[30%]',
  'w-[40%]',
  'w-[50%]',
  'w-[60%]',
  'w-[70%]',
  'w-[80%]',
  'w-[90%]',
  'w-full',
];

function widthClass(value: number, max: number) {
  return BAR_WIDTHS[Math.min(BAR_WIDTHS.length - 1, Math.max(0, Math.round((value / max) * 10)))];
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
    <article className="grid min-h-[140px] grid-cols-[minmax(0,1fr)_44px] grid-rows-[44px_auto_auto] items-center gap-x-3 gap-y-2 rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]">
      <p className="m-0 min-w-0 text-xs font-semibold text-muted">{label}</p>
      <span className={`col-start-2 row-start-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl ${toneClass}`}>
        <Icon size={20} aria-hidden="true" />
      </span>
      <p className="col-span-2 mb-0 min-w-0 whitespace-nowrap text-[clamp(1.25rem,2vw,1.75rem)] font-semibold leading-none tracking-tight text-navy">
        {value ?? '—'}
      </p>
      {hint && <p className="col-span-2 mb-0 text-[11px] text-muted">{hint}</p>}
    </article>
  );
}

function BarChart({ rows }: { rows: Array<{ day: string; iso?: string; revenue: string }> }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.revenue)));
  return (
    <div className="flex h-[200px] items-end gap-1.5 px-1 pb-1" role="img" aria-label="14-day collections chart">
      {rows.map((row, index) => {
        const height = BAR_HEIGHTS[Math.min(BAR_HEIGHTS.length - 1, Math.max(0, Math.round((Number(row.revenue) / max) * 8)))];
        return (
          <div key={row.iso ?? `${row.day}-${index}`} className="group flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="text-[9px] font-semibold text-muted opacity-0 transition group-hover:opacity-100">
              {money(row.revenue)}
            </span>
            <div
              className={`w-full rounded-t-md bg-gradient-to-t from-navy to-navy-mid transition-colors group-hover:from-gold group-hover:to-gold-soft ${height}`}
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
              className={`h-full rounded-full ${tone(row.status)} ${widthClass(row.count, max)}`}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function AdminDashboard() {
  const stats = useQuery<AdminStats>('/admin/stats', 30000);
  const s = stats.data?.summary;
  const revenueRows = stats.data?.revenue_14d ?? [];
  const maxRevenue = Math.max(1, ...revenueRows.map((r) => Number(r.revenue)));
  const rooms = stats.data?.rooms ?? [];
  const roomTotal = rooms.reduce((n, r) => n + r.count, 0);
  const roomAvailable =
    rooms.filter((r) => r.status === 'available').reduce((n, r) => n + r.count, 0) || Number(s?.rooms_available ?? 0);
  const occupancy = roomTotal ? Math.round(((rooms.find(r=>r.status==='occupied')?.count ?? 0) / roomTotal) * 100) : 0;
  const staffCount = Number(s?.staff_count ?? 0);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Oversight</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy max-[650px]:text-[26px]">
            Business dashboard
          </h1>
          <p className="m-0 max-w-[560px] text-sm text-muted">
            Collections, bookings, occupancy, and team overview for the hotel and restaurant.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/admin/reports">Full reports <ArrowRight size={15} /></Link>
          </Button>
        </div>
      </header>

      <ErrorBox message={stats.error} />
      {stats.loading && !stats.data ? <Loading /> : null}

      {stats.data && (
        <>
          <section className="grid grid-cols-2 gap-4 md:grid-cols-2 xl:grid-cols-5" aria-label="Key metrics">
            <Kpi
              label="Collections (7d)"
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
            <Kpi label="Staff accounts" value={staffCount} icon={UserRound} />
          </section>

          <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            <section className={PANEL}>
              <div className="flex items-end justify-between gap-3 border-b border-border-soft px-5 py-4">
                <div>
                  <p className={SECTION_LABEL}>Analytics</p>
                  <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Collections over 14 days</h2>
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

          <div className="grid gap-6 lg:grid-cols-2">
            <section className={PANEL}>
              <div className="border-b border-border-soft px-5 py-4">
                <p className={SECTION_LABEL}>Rooms</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Inventory snapshot</h2>
              </div>
              <ul className="m-0 list-none divide-y divide-border-soft p-0">
                {rooms.map((row) => (
                  <li
                    key={row.status}
                    className="flex items-center justify-between px-5 py-3 text-sm"
                  >
                    <span className="capitalize text-navy">
                      {row.status.replaceAll('_', ' ')}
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
                    className={`h-full rounded-full bg-gold ${widthClass(
                      stats.data.tables?.active ?? 0,
                      Math.max(1, stats.data.tables?.total ?? 0),
                    )}`}
                  />
                </div>
              </div>
            </section>

          </div>
        </>
      )}
    </div>
  );
}
