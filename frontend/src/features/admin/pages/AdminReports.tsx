import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';
import { dateLabel, money } from '../../../utils/format';

interface ReportPayload {
  range: { from: string; to: string };
  daily: Array<{ day: string; reservations: number; booked_total: string; released_total: string }>;
  by_type: Array<{ type: string; count: number; released_count: number; total: string; released_total: string }>;
  by_status: Array<{ status: string; count: number }>;
  payments: Array<{ payment_method: string; count: number; total: string }>;
  refunds: { count: number; total: string };
  top_rooms: Array<{ room_number: string | null; room_type: string; stays: number; revenue: string }>;
  room_categories:Array<{room_type:string;stays:number;reserved_nights:number;no_shows:number;booked_value:string}>;
  dining_operations:{bookings:number;covers:number;no_shows:number;unassigned:number};
  late_checkout:{approved_requests:number;total:string};
  totals: { booked: number; released: number; paid: number; refunds: number; net: number };
}

const BAR_WIDTHS = [
  'w-[4%]',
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

function isoDaysAgo(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

function downloadDailyCsv(report: ReportPayload) {
  const cell = (value: string | number) => {
    const text = String(value);
    const safe = /^[=+@\-\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const rows = [
    ['Day', 'Reservations', 'Active booking value (PHP)', 'Released booking value (PHP)'],
    ...report.daily.map((row) => [row.day, row.reservations, row.booked_total, row.released_total]),
  ];
  const csv = '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `reservation-daily-${report.range.from}-to-${report.range.to}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AdminReports() {
  const [from, setFrom] = useState(isoDaysAgo(30));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [applied, setApplied] = useState({ from, to });
  const query = useQuery<ReportPayload>(
    `/admin/reports?from=${applied.from}&to=${applied.to}`,
  );
  const data = query.data;
  const maxDaily = Math.max(1, ...(data?.daily ?? []).map((d) => Number(d.booked_total)));
  const maxStatus = Math.max(1, ...(data?.by_status ?? []).map((row) => row.count));

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>Analytics</p>
        <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
          Revenue & reservation reports
        </h1>
        <p className="m-0 max-w-[560px] text-sm text-muted">
          Financial and booking performance for a selected range — hotel and restaurant combined.
        </p>
      </header>

      <form
        className={`${PANEL} flex flex-wrap items-end gap-3 p-4 sm:p-5`}
        onSubmit={(e) => {
          e.preventDefault();
          setApplied({ from, to });
          query.reload();
        }}
      >
        <label className="flex min-w-[155px] flex-1 flex-col gap-1.5 text-xs font-semibold text-navy sm:flex-none">
          From
          <input
            className="min-h-11 rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
        </label>
        <label className="flex min-w-[155px] flex-1 flex-col gap-1.5 text-xs font-semibold text-navy sm:flex-none">
          To
          <input
            className="min-h-11 rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            required
          />
        </label>
        <Button type="submit" className="min-w-[120px]">
          Apply range
        </Button>
        <Button type="button" variant="outline" disabled={!data || query.loading} onClick={() => data && downloadDailyCsv(data)}>
          Download daily CSV
        </Button>
        <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          {[7, 30, 90].map((days) => (
            <Button
              key={days}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={applied.from === isoDaysAgo(days) && applied.to === new Date().toISOString().slice(0, 10)}
              className={applied.from === isoDaysAgo(days) && applied.to === new Date().toISOString().slice(0, 10) ? 'border-navy bg-surface text-navy' : ''}
              onClick={() => {
                const nextFrom = isoDaysAgo(days);
                const nextTo = new Date().toISOString().slice(0, 10);
                setFrom(nextFrom);
                setTo(nextTo);
                setApplied({ from: nextFrom, to: nextTo });
              }}
            >
              {days}d
            </Button>
          ))}
        </div>
      </form>

      <ErrorBox message={query.error} />
      {query.loading && !data ? <Loading /> : null}

      {data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Report totals">
            {[
              { label: 'Net revenue', value: money(data.totals.net) },
              { label: 'Active reservation value', value: money(data.totals.booked) },
              { label: 'Cancelled / expired value', value: money(data.totals.released) },
              { label: 'Payments collected', value: money(data.totals.paid) },
              { label: 'Refunds', value: money(data.totals.refunds) },
            ].map((card, index) => (
              <article
                key={card.label}
                className={`${PANEL} min-w-0 p-5 ${index === 0 ? 'sm:col-span-2 xl:col-span-1' : ''}`}
              >
                <p className="m-0 text-xs font-semibold text-muted">{card.label}</p>
                <p className="mb-0 mt-2 text-[22px] font-semibold tabular-nums tracking-tight text-navy">
                  {card.value}
                </p>
              </article>
            ))}
          </section>

          <section className={PANEL}>
            <div className="border-b border-border-soft px-5 py-4">
              <p className={SECTION_LABEL}>Daily</p>
              <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">
                Reservations created & active value · {dateLabel(data.range.from)} – {dateLabel(data.range.to)}
              </h2>
            </div>
            <div className="overflow-x-auto">
              {data.daily.length === 0 ? (
                <div className="px-6 py-8">
                  <Empty title="No reservations in this range" />
                </div>
              ) : (
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="bg-surface">
                      {['Day', 'Reservations', 'Active value', 'Released value', 'Relative value'].map((h, index) => (
                        <th
                          key={h}
                          className={`border-b border-border-soft px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted ${index > 0 && index < 4 ? 'text-right' : ''}`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.daily.map((row) => (
                      <tr key={row.day} className="border-b border-border-soft last:border-b-0">
                        <td className="px-5 py-3 text-navy">{dateLabel(row.day)}</td>
                        <td className="px-5 py-3 text-right font-semibold tabular-nums text-navy">{row.reservations}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-navy">{money(Number(row.booked_total))}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-muted">{money(Number(row.released_total))}</td>
                        <td className="w-[22%] px-5 py-3">
                          <div className="h-2 overflow-hidden rounded-full bg-cream">
                            <div
                              className={`h-full rounded-full bg-navy ${widthClass(Number(row.booked_total), maxDaily)}`}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            <section className={PANEL}>
              <div className="border-b border-border-soft px-5 py-4">
                <p className={SECTION_LABEL}>Reservations</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Booking type</h2>
              </div>
              <ul className="m-0 list-none divide-y divide-border-soft p-0">
                {data.by_type.map((row) => (
                  <li key={row.type} className="px-5 py-4">
                    <div className="flex items-baseline justify-between gap-3"><strong className="capitalize text-navy">{row.type}</strong><span className="text-sm font-semibold tabular-nums text-navy">{row.count} bookings</span></div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"><span>Active value {money(Number(row.total))}</span><span>Released value {money(Number(row.released_total))}</span></div>
                  </li>
                ))}
                {!data.by_type.length && <li className="px-5 py-4 text-sm text-muted">No data</li>}
              </ul>
            </section>

            <section className={PANEL}>
              <div className="border-b border-border-soft px-5 py-4">
                <p className={SECTION_LABEL}>Payments</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Payment methods</h2>
              </div>
              <ul className="m-0 list-none divide-y divide-border-soft p-0">
                {data.payments.map((row) => (
                  <li key={row.payment_method} className="flex items-baseline justify-between gap-3 px-5 py-4">
                    <span><strong className="block capitalize text-navy">{row.payment_method.replaceAll('_', ' ')}</strong><span className="mt-1 block text-xs text-muted">{row.count} payments</span></span>
                    <strong className="text-right text-sm tabular-nums text-navy">{money(Number(row.total))}</strong>
                  </li>
                ))}
                {!data.payments.length && <li className="px-5 py-4 text-sm text-muted">No payments</li>}
              </ul>
            </section>

            <section className={PANEL}>
              <div className="border-b border-border-soft px-5 py-4">
                <p className={SECTION_LABEL}>Hotel</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Top rooms by revenue</h2>
              </div>
              <ul className="m-0 list-none divide-y divide-border-soft p-0">
                {data.top_rooms.map((row) => (
                  <li key={row.room_number ?? row.room_type} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <span>
                      <strong className="text-navy">{row.room_number ? `Room ${row.room_number}` : 'Category reservation'}</strong>
                      <span className="block text-[11px] text-muted">{row.room_type}</span>
                    </span>
                    <span className="text-right text-sm text-muted">
                      <strong className="block text-navy">{money(Number(row.revenue))}</strong>
                      {row.stays} stays
                    </span>
                  </li>
                ))}
                {!data.top_rooms.length && (
                  <li className="px-5 py-4 text-sm text-muted">No hotel stays in range</li>
                )}
              </ul>
            </section>
          </div>

          <section className={PANEL}>
            <div className="border-b border-border-soft px-5 py-4"><p className={SECTION_LABEL}>Inventory</p><h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Room category performance</h2></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-surface text-xs text-muted"><tr>{['Category','Stays','Reserved nights','No-shows','Booked value'].map((name,index)=><th key={name} className={`px-4 py-3 font-semibold ${index > 0 ? 'text-right' : ''}`}>{name}</th>)}</tr></thead><tbody>{data.room_categories.map((row)=><tr key={row.room_type} className="border-t border-border-soft"><td className="px-4 py-3 font-semibold text-navy">{row.room_type}</td><td className="px-4 py-3 text-right tabular-nums">{row.stays}</td><td className="px-4 py-3 text-right tabular-nums">{row.reserved_nights}</td><td className="px-4 py-3 text-right tabular-nums">{row.no_shows}</td><td className="px-4 py-3 text-right tabular-nums">{money(Number(row.booked_value))}</td></tr>)}</tbody></table></div>
            {!data.room_categories.length && <p className="px-5 py-5 text-sm text-muted">No room stays in this range.</p>}
          </section>
          <section className="grid gap-4 sm:grid-cols-2">
            <div className={`${PANEL} p-5`}><p className={SECTION_LABEL}>Restaurant service dates</p><h2 className="mb-4 mt-1 text-lg font-semibold text-navy">Dining operations</h2><p className="text-sm text-muted">{data.dining_operations.bookings} bookings · {data.dining_operations.covers} covers · {data.dining_operations.no_shows} no-shows · {data.dining_operations.unassigned} provisional assignments</p></div>
            <div className={`${PANEL} p-5`}><p className={SECTION_LABEL}>Approved charges</p><h2 className="mb-4 mt-1 text-lg font-semibold text-navy">Late checkout</h2><p className="text-sm text-muted">{data.late_checkout.approved_requests} approved requests · {money(Number(data.late_checkout.total))} additional charges</p></div>
          </section>

          <section className={PANEL}>
            <div className="border-b border-border-soft px-5 py-4">
              <p className={SECTION_LABEL}>Reservation lifecycle</p>
              <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Status breakdown</h2>
            </div>
            <div className="grid gap-x-8 gap-y-4 px-5 py-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.by_status.map((row) => (
                <div key={row.status}>
                  <div className="mb-2 flex items-center justify-between gap-3 text-sm"><span className="capitalize text-navy">{row.status.replaceAll('_', ' ')}</span><strong className="tabular-nums text-navy">{row.count}</strong></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface"><div className={`h-full rounded-full bg-navy ${widthClass(row.count, maxStatus)}`} /></div>
                </div>
              ))}
              {!data.by_status.length && <span className="text-sm text-muted">No reservations in this range.</span>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
