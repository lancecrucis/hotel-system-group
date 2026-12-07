import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CalendarDays, CheckCircle2 } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import { day, money, timestamp } from '../../../utils/format';
import { Button } from '@/components/ui/button';
import { ErrorBox, Loading } from '@/components/ui/common';
import { PANEL, SECTION_LABEL } from '../../../lib/ui';

interface Report {
  occupied: number;
  cash: number;
  electronic: number;
  ledger: { id: string; booking: string; reference: string; method: string; amount: string; kind: string; posted: string }[];
  exceptions: { id: string; booking: string; guest: string; issue: string }[];
}
interface Signed { cash_counted: string; handover: string; signed_at: string; first_name: string; last_name: string; snapshot: Report }

export function DailyClose() {
  const [date, setDate] = useState(day());
  const [count, setCount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const query = useQuery<{ signed: Signed | null; live: Report }>('/admin/daily-close?date=' + date);
  const signed = query.data?.signed;
  const report = signed?.snapshot ?? query.data?.live;
  const difference = count === '' || !report ? null : Number(count) - report.cash;

  async function sign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api('/admin/daily-close', send('POST', { date, cash_counted: Number(count), handover: form.get('handover') }));
      query.reload();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="mx-auto max-w-5xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-5">
      <div>
        <Link className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-navy" to="/admin/business"><ArrowLeft size={15} aria-hidden="true" />Business overview</Link>
        <p className={SECTION_LABEL}>Financial operations</p>
        <h1 className="mt-1 text-[32px] font-semibold tracking-tight text-navy">Daily close</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">Review collections and open items, then record the cash count and shift handover.</p>
      </div>
      <label className="min-w-[210px] text-sm font-semibold text-navy">Business date · Manila
        <span className="relative block"><CalendarDays size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" /><input className="mt-1 !min-h-11 !w-full !rounded-lg !border-border !bg-white !pl-10 !pr-3 text-sm focus:!border-navy focus:!outline-none focus:!ring-2 focus:!ring-navy/15" type="date" value={date} max={day()} onChange={(event) => { if (event.target.value) { setDate(event.target.value); setCount(''); setError(''); } }} /></span>
      </label>
    </header>

    <ErrorBox message={error || query.error} />
    {query.loading && <Loading />}
    {report && <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft pb-4">
        <div><p className={SECTION_LABEL}>Close summary</p><p className="mt-1 text-sm text-muted">{signed ? 'Snapshot at sign-off' : 'Live totals for the selected date'}</p></div>
        {signed && <span className="inline-flex items-center gap-1.5 rounded-lg border border-success/30 bg-success-bg px-3 py-2 text-xs font-semibold text-success"><CheckCircle2 size={16} aria-hidden="true" />Signed close</span>}
      </div>

      <section className={`${PANEL} grid divide-y divide-border-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0`} aria-label="Daily totals">
        {([
          ['Cash to reconcile', money(report.cash)],
          ['Electronic collections, net', money(report.electronic)],
          ['Rooms occupied at review', String(report.occupied)],
        ] as const).map(([title, value]) => <div key={title} className="px-5 py-5 sm:px-6"><h2 className="text-xs font-medium text-muted">{title}</h2><p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-navy">{value}</p></div>)}
      </section>

      <section className={PANEL} aria-labelledby="collections-title">
        <div className="border-b border-border-soft px-5 py-4 sm:px-6"><h2 id="collections-title" className="text-lg font-semibold text-navy">Collections and returns</h2><p className="mt-1 text-xs text-muted">Payments and refunds posted on this business date</p></div>
        {report.ledger.length ? <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-collapse text-left text-sm">
          <thead className="bg-surface text-xs font-semibold text-muted"><tr><th className="px-5 py-3 sm:px-6">Reservation</th><th className="px-5 py-3">Reference</th><th className="px-5 py-3">Method</th><th className="px-5 py-3 text-right sm:px-6">Amount</th></tr></thead>
          <tbody className="divide-y divide-border-soft">{report.ledger.map((row) => <tr key={row.kind + row.reference}><td className="px-5 py-3 sm:px-6"><Link className="font-semibold text-navy underline-offset-2 hover:underline" to={'/reservations/' + row.id}>{row.booking}</Link></td><td className="px-5 py-3 font-mono text-xs text-muted">{row.reference}</td><td className="px-5 py-3 text-muted">{row.method}</td><td className="px-5 py-3 text-right font-semibold tabular-nums text-navy sm:px-6">{money(row.amount)}</td></tr>)}</tbody>
        </table></div> : <p className="px-5 py-6 text-sm text-muted sm:px-6">No payments or refunds were posted on this date.</p>}
      </section>

      <section className={PANEL} aria-labelledby="handover-title">
        <div className="border-b border-border-soft px-5 py-4 sm:px-6"><h2 id="handover-title" className="text-lg font-semibold text-navy">Shift handover</h2><p className="mt-1 text-xs text-muted">Outstanding arrivals and refund tickets for review</p></div>
        {report.exceptions.length ? <ul className="divide-y divide-border-soft">{report.exceptions.map((row) => <li key={row.id + row.issue} className="flex flex-wrap items-start justify-between gap-2 px-5 py-3 text-sm sm:px-6"><div><Link className="font-semibold text-navy underline-offset-2 hover:underline" to={'/reservations/' + row.id}>{row.booking}</Link><span className="ml-2 text-muted">{row.guest}</span></div><span className="text-muted">{row.issue}</span></li>)}</ul> : <p className="px-5 py-5 text-sm text-muted sm:px-6">No outstanding arrivals or refund tickets.</p>}

        {signed ? <div className="border-t border-border-soft bg-surface px-5 py-5 sm:px-6">
          <p className="text-sm font-semibold text-navy">Signed by {signed.first_name} {signed.last_name}</p><p className="mt-1 text-xs text-muted">{timestamp(signed.signed_at)}</p>
          <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm"><p>Cash counted <strong className="ml-1 tabular-nums">{money(signed.cash_counted)}</strong></p><p>Difference <strong className="ml-1 tabular-nums">{money(Number(signed.cash_counted) - report.cash)}</strong></p></div>
          <p className="mt-4 whitespace-pre-wrap text-sm text-navy">{signed.handover}</p>
          {query.data!.live.ledger.length !== report.ledger.length && <p className="mt-4 rounded-lg border border-danger/25 bg-danger-bg px-3 py-2 text-sm text-danger">Additional postings were recorded after sign-off. Review the transaction log.</p>}
        </div> : <form key={date} className="grid gap-5 border-t border-border-soft bg-surface px-5 py-5 sm:px-6" onSubmit={sign}>
          <div className="grid gap-4 sm:grid-cols-2 sm:items-end"><label className="text-sm font-semibold text-navy">Cash counted from sales <span className="block text-xs font-normal text-muted">Exclude the opening float</span><input className="mt-2 !min-h-11 !rounded-lg !border-border !bg-white text-sm focus:!border-navy focus:!outline-none focus:!ring-2 focus:!ring-navy/15" type="number" required min="0" step=".01" value={count} onChange={(event) => setCount(event.target.value)} /></label>
            <div className="rounded-lg border border-border-soft bg-white px-4 py-3"><p className="text-xs font-medium text-muted">Difference from expected cash</p><p className={`mt-1 text-lg font-semibold tabular-nums ${difference !== null && difference !== 0 ? 'text-danger' : 'text-navy'}`}>{difference === null ? 'Enter counted cash' : money(difference)}</p></div>
          </div>
          <label className="text-sm font-semibold text-navy">Handover and explanation of differences<textarea className="mt-2 !min-h-28 !rounded-lg !border-border !bg-white text-sm focus:!border-navy focus:!outline-none focus:!ring-2 focus:!ring-navy/15" required name="handover" maxLength={2000} /></label>
          <div className="flex justify-end border-t border-border-soft pt-4"><Button disabled={busy}>{busy ? 'Signing…' : 'Sign daily close'}</Button></div>
        </form>}
      </section>
    </>}
  </div>;
}
