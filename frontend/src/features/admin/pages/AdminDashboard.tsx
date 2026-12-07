import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '@/components/ui/button';
import { useQuery } from '../../../hooks/useQuery';
import { Empty, ErrorBox, Loading } from '../../../components/ui/common';
import { PANEL, SECTION_LABEL } from '../../../lib/ui';
import { money } from '../../../utils/format';

interface AdminStats {
  summary: Record<string, number | string>;
  by_type: Array<{ type: string; count: number; total: string }>;
  revenue_14d: Array<{ day: string; iso: string; revenue: string; payments: number }>;
  rooms: Array<{ status: string; count: number }>;
  tables: { total: number; active: number };
  staff: Array<{ role: string; count: number }>;
}

const compactMoney = (value: number) => `₱${new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}`;

function Metric({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return <article className={`${PANEL} min-w-0 p-5`}>
    <h2 className="text-xs font-medium text-muted">{label}</h2>
    <p className="mt-2 text-[clamp(1.5rem,2.5vw,2rem)] font-semibold leading-tight tabular-nums tracking-tight text-navy">{value}</p>
    <p className="mt-2 text-xs text-muted">{detail}</p>
  </article>;
}

export function AdminDashboard() {
  const stats = useQuery<AdminStats>('/admin/stats', 30000);
  const data = stats.data;
  const summary = data?.summary;
  const rooms = data?.rooms ?? [];
  const roomTotal = rooms.reduce((total, row) => total + row.count, 0);
  const occupied = rooms.find((row) => row.status === 'occupied')?.count ?? 0;
  const available = rooms.find((row) => row.status === 'available')?.count ?? 0;
  const occupancy = roomTotal ? Math.round((occupied / roomTotal) * 100) : 0;
  const revenue = (data?.revenue_14d ?? []).map((row) => ({ ...row, amount: Number(row.revenue) }));
  const bookingMix = (data?.by_type ?? []).filter((row) => row.count > 0).map((row) => ({ name: row.type === 'hotel' ? 'Hotel' : 'Restaurant', count: row.count }));
  const staffCount = data?.staff.reduce((total, row) => total + row.count, 0) ?? 0;

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className={SECTION_LABEL}>Overview</p>
        <h1 className="mt-1 text-[32px] font-semibold tracking-tight text-navy max-[650px]:text-[26px]">Business dashboard</h1>
        <p className="mt-2 text-sm text-muted">A quick view of bookings, collections, and capacity.</p>
      </div>
      <Button asChild variant="outline" size="sm"><Link to="/admin/reports">View reports <ArrowRight size={15} aria-hidden="true" /></Link></Button>
    </header>

    <ErrorBox message={stats.error} />
    {stats.loading && !data && <Loading />}

    {data && <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Key business measures">
        <Metric label="Collected in 7 days" value={money(Number(summary?.revenue_7d ?? 0))} detail={`Today ${money(Number(summary?.revenue_today ?? 0))}`} />
        <Metric label="Bookings in 7 days" value={Number(summary?.bookings_7d ?? 0)} detail={`${summary?.bookings_today ?? 0} today`} />
        <Metric label="Active bookings" value={Number(summary?.active_bookings ?? 0)} detail="Pending, confirmed, and in progress" />
        <Metric label="Rooms occupied now" value={`${occupancy}%`} detail={`${occupied} of ${roomTotal} physical rooms`} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className={PANEL} aria-labelledby="collections-chart-title">
          <div className="border-b border-border-soft px-5 py-4">
            <h2 id="collections-chart-title" className="text-lg font-semibold text-navy">Collections trend</h2>
            <p className="mt-1 text-xs text-muted">Payments received each day · last 14 days</p>
          </div>
          {revenue.length ? <div className="h-[280px] min-w-0 px-2 pb-4 pt-5 sm:px-4" role="img" aria-label="Line chart of payments collected over the last 14 days">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={revenue} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid vertical={false} stroke="#e8edf5" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: '#5a6578', fontSize: 11 }} interval="preserveStartEnd" />
                <YAxis width={56} tickLine={false} axisLine={false} tick={{ fill: '#5a6578', fontSize: 11 }} tickFormatter={(value: number) => compactMoney(value)} />
                <Tooltip formatter={(value) => money(Number(value))} contentStyle={{ borderRadius: 10, borderColor: '#e8edf5', fontSize: 12 }} />
                <Line type="monotone" dataKey="amount" name="Collected" stroke="#1e2d4a" strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div> : <div className="px-5 py-8"><Empty title="No collections yet" /></div>}
        </section>

        <section className={PANEL} aria-labelledby="booking-chart-title">
          <div className="border-b border-border-soft px-5 py-4">
            <h2 id="booking-chart-title" className="text-lg font-semibold text-navy">Where bookings came from</h2>
            <p className="mt-1 text-xs text-muted">Hotel and restaurant · last 30 days</p>
          </div>
          {bookingMix.length ? <div className="px-5 pb-5 pt-3">
            <div className="h-[200px]" role="img" aria-label="Donut chart of hotel and restaurant bookings in the last 30 days">
              <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={bookingMix} dataKey="count" nameKey="name" innerRadius={54} outerRadius={78} paddingAngle={2} stroke="none">{bookingMix.map((row) => <Cell key={row.name} fill={row.name === 'Hotel' ? '#1e2d4a' : '#b08d57'} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
            </div>
            <ul className="space-y-2">{bookingMix.map((row) => <li key={row.name} className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2 text-muted"><span className={`h-2.5 w-2.5 rounded-full ${row.name === 'Hotel' ? 'bg-navy' : 'bg-gold'}`} aria-hidden="true" />{row.name}</span><strong className="tabular-nums text-navy">{row.count}</strong></li>)}</ul>
          </div> : <div className="px-5 py-8"><Empty title="No bookings yet" /></div>}
        </section>
      </div>

      <section className={`${PANEL} grid divide-y divide-border-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0`} aria-label="Capacity snapshot">
        <div className="px-5 py-4"><h2 className="text-xs font-medium text-muted">Rooms available</h2><p className="mt-1 text-xl font-semibold tabular-nums text-navy">{available} <span className="text-sm font-normal text-muted">of {roomTotal}</span></p></div>
        <div className="px-5 py-4"><h2 className="text-xs font-medium text-muted">Active dining tables</h2><p className="mt-1 text-xl font-semibold tabular-nums text-navy">{data.tables?.active ?? 0} <span className="text-sm font-normal text-muted">of {data.tables?.total ?? 0}</span></p></div>
        <div className="px-5 py-4"><h2 className="text-xs font-medium text-muted">Staff accounts</h2><p className="mt-1 text-xl font-semibold tabular-nums text-navy">{staffCount}</p></div>
      </section>
    </>}
  </div>;
}
