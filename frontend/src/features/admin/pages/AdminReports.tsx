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

export function AdminReports() {
  const [from, setFrom] = useState(isoDaysAgo(30));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [applied, setApplied] = useState({ from, to });
  const query = useQuery<ReportPayload>(
    `/admin/reports?from=${applied.from}&to=${applied.to}`,
  );
  const data = query.data;
  const maxDaily = Math.max(1, ...(data?.daily ?? []).map((d) => Number(d.booked_total)));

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
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border-soft bg-white p-4 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied({ from, to });
          query.reload();
        }}
      >
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
          From
          <input
            className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy outline-none focus:border-gold focus:ring-2 focus:ring-gold/20"
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
          To
          <input
            className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy outline-none focus:border-gold focus:ring-2 focus:ring-gold/20"
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            required
          />
        </label>
        <Button type="submit">
          Apply range
        </Button>
        <div className="ml-auto flex gap-2">
          {[7, 30, 90].map((days) => (
            <Button
              key={days}
              type="button"
              size="sm"
              variant="outline"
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
          <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { label: 'Active reservation value', value: money(data.totals.booked) },
              { label: 'Cancelled / expired value', value: money(data.totals.released) },
              { label: 'Payments collected', value: money(data.totals.paid) },
              { label: 'Refunds', value: money(data.totals.refunds) },
              { label: 'Net revenue', value: money(data.totals.net) },
            ].map((card) => (
              <article
                key={card.label}
                className="rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]"
              >
                <p className="m-0 text-xs font-semibold text-muted">{card.label}</p>
                <p className="mb-0 mt-2 text-[26px] font-semibold tracking-tight text-navy">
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
                      {['Day', 'Reservations', 'Active value', 'Released value', ''].map((h) => (
                        <th
                          key={h}
                          className="border-b border-border-soft px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted"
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
                        <td className="px-5 py-3 font-semibold text-navy">{row.reservations}</td>
                        <td className="px-5 py-3 text-muted">{money(Number(row.booked_total))}</td>
                        <td className="px-5 py-3 text-muted">{money(Number(row.released_total))}</td>
                        <td className="w-[40%] px-5 py-3">
                          <div className="h-2 overflow-hidden rounded-full bg-cream">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r from-navy to-gold ${widthClass(Number(row.booked_total), maxDaily)}`}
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
                <p className={SECTION_LABEL}>Split</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">By booking type</h2>
              </div>
              <ul className="m-0 list-none divide-y divide-border-soft p-0">
                {data.by_type.map((row) => (
                  <li key={row.type} className="flex items-center justify-between px-5 py-3.5">
                    <span className="capitalize text-navy">{row.type}</span>
                    <span className="text-sm text-muted">
                      <strong className="text-navy">{row.count}</strong> · active {money(Number(row.total))} · released {money(Number(row.released_total))}
                    </span>
                  </li>
                ))}
                {!data.by_type.length && <li className="px-5 py-4 text-sm text-muted">No data</li>}
              </ul>
            </section>

            <section className={PANEL}>
              <div className="border-b border-border-soft px-5 py-4">
                <p className={SECTION_LABEL}>Payments</p>
                <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">By method</h2>
              </div>
              <ul className="m-0 list-none divide-y divide-border-soft p-0">
                {data.payments.map((row) => (
                  <li key={row.payment_method} className="flex items-center justify-between px-5 py-3.5">
                    <span className="capitalize text-navy">{row.payment_method.replaceAll('_', ' ')}</span>
                    <span className="text-sm text-muted">
                      <strong className="text-navy">{row.count}</strong> · {money(Number(row.total))}
                    </span>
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

          <section className={`${PANEL} overflow-x-auto`}>
            <div className="border-b border-border-soft px-5 py-4"><p className={SECTION_LABEL}>Inventory</p><h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Room category performance</h2></div>
            <table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-surface text-xs text-muted"><tr>{['Category','Stays','Reserved nights','No-shows','Booked value'].map((name)=><th key={name} className="px-4 py-3">{name}</th>)}</tr></thead><tbody>{data.room_categories.map((row)=><tr key={row.room_type} className="border-t border-border-soft"><td className="px-4 py-3 font-semibold">{row.room_type}</td><td className="px-4 py-3">{row.stays}</td><td className="px-4 py-3">{row.reserved_nights}</td><td className="px-4 py-3">{row.no_shows}</td><td className="px-4 py-3">{money(Number(row.booked_value))}</td></tr>)}</tbody></table>
          </section>
          <section className="grid gap-4 sm:grid-cols-2">
            <div className={`${PANEL} p-5`}><p className={SECTION_LABEL}>Restaurant service dates</p><h2 className="mb-4 mt-1 text-lg font-semibold text-navy">Dining operations</h2><p className="text-sm text-muted">{data.dining_operations.bookings} bookings · {data.dining_operations.covers} covers · {data.dining_operations.no_shows} no-shows · {data.dining_operations.unassigned} provisional assignments</p></div>
            <div className={`${PANEL} p-5`}><p className={SECTION_LABEL}>Approved charges</p><h2 className="mb-4 mt-1 text-lg font-semibold text-navy">Late checkout</h2><p className="text-sm text-muted">{data.late_checkout.approved_requests} approved requests · {money(Number(data.late_checkout.total))} additional charges</p></div>
          </section>

          <section className={PANEL}>
            <div className="border-b border-border-soft px-5 py-4">
              <p className={SECTION_LABEL}>Outcomes</p>
              <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Status mix</h2>
            </div>
            <div className="flex flex-wrap gap-3 px-5 py-5">
              {data.by_status.map((row) => (
                <span
                  key={row.status}
                  className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold capitalize text-navy"
                >
                  {row.status.replaceAll('_', ' ')} · {row.count}
                </span>
              ))}
              {!data.by_status.length && <span className="text-sm text-muted">No data</span>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
