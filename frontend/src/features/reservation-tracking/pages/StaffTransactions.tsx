import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Undo2 } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading, Empty, Modal } from '../../../components/ui/common';
import type { Invoice } from '../../../types/models';
import { downloadPdf } from '../../../services/client';
import { PANEL } from '../../../lib/ui';
import { dateLabel, money } from '../../../utils/format';

interface TransactionRow {
  id: string;
  amount: string;
  payment_method: string;
  transaction_reference: string;
  payment_status: string;
  paid_at: string | null;
  reservation_id: string;
  reservation_reference: string;
  contact_name: string;
  reservation_type: string;
  status: string;
  refunded_amount: string;
}

interface RefundTicketRow {
  id: string;
  ticket_reference: string;
  requested_amount: string;
  status: 'requested' | 'processing' | 'completed' | 'declined';
  refund_reason: string;
  external_reference: string | null;
  created_at: string;
  reservation_id: string;
  reservation_reference: string;
  contact_name: string;
  reservation_type: string;
}

function StaffRefunds() {
  const query = useQuery<{ refund_tickets: RefundTicketRow[] }>('/refund-tickets');
  const [search, setSearch] = useState('');
  // Admin desk links open one desk's refunds (?type=hotel|restaurant); staff are already scoped by the server.
  const [searchParams] = useSearchParams();
  const typeParam = searchParams.get('type');
  const deskType = typeParam === 'hotel' || typeParam === 'restaurant' ? typeParam : null;
  const tickets = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (query.data?.refund_tickets ?? []).filter(ticket => !deskType || ticket.reservation_type === deskType).filter(ticket => !needle ||
      [ticket.ticket_reference, ticket.reservation_reference, ticket.contact_name, ticket.status]
        .join(' ').toLowerCase().includes(needle));
  }, [query.data, search, deskType]);
  const open = tickets.filter(ticket => ticket.status === 'requested' || ticket.status === 'processing');
  const completed = tickets.filter(ticket => ticket.status === 'completed');

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-5">
      <div><h1 className="mb-2 mt-0 text-[32px] font-semibold tracking-tight text-navy">{deskType === 'hotel' ? 'Hotel refunds' : deskType === 'restaurant' ? 'Restaurant refunds' : 'Refunds'}</h1>
        <p className="m-0 max-w-[570px] text-sm text-muted">Cancellation refund requests appear here as soon as they are created. Send the money through the payment provider or bank, then record the return on the reservation.</p></div>
      <label className="flex w-full flex-col gap-1.5 text-sm font-medium text-muted sm:max-w-[300px]">Search refunds
        <input className="min-h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15" placeholder="Ticket, reservation, or guest" value={search} onChange={e=>setSearch(e.target.value)} />
      </label>
    </header>
    <ErrorBox message={query.error} />
    <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-border-soft bg-white sm:grid-cols-3" aria-label="Refund summary">
      {[
        ['Refund pending', String(open.length)],
        ['Amount pending', money(open.reduce((sum,ticket)=>sum+Number(ticket.requested_amount),0))],
        ['Refunded', String(completed.length)],
      ].map(([label,value])=><div key={label} className="border-b border-border-soft px-5 py-4 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0"><span className="block text-xs font-medium text-muted">{label}</span><strong className="mt-2 block text-2xl font-semibold tabular-nums text-navy">{value}</strong></div>)}
    </div>
    <div className={PANEL}>
      {query.loading && !query.data ? <div className="px-6 py-8"><Loading /></div> : tickets.length===0 ?
        <div className="px-6 py-8"><Empty title={search ? 'No refunds match your search' : 'No refund requests yet'} /></div> :
        <div className="overflow-x-auto"><table className="w-full min-w-[800px] border-collapse text-left text-sm">
          <thead><tr className="bg-surface">{['Ticket','Reservation','Guest','Amount to return','Status',''].map((heading,index)=><th key={heading||index} className={`border-b border-border-soft px-5 py-3 text-xs font-semibold text-muted ${heading==='Amount to return'?'text-right':''}`}>{heading||<span className="sr-only">Action</span>}</th>)}</tr></thead>
          <tbody>{tickets.map(ticket=><tr key={ticket.id} className="border-b border-border-soft last:border-b-0">
            <td className="px-5 py-4"><strong className="block text-xs text-navy">{ticket.ticket_reference}</strong><span className="mt-1 block text-xs text-muted">{dateLabel(ticket.created_at.slice(0,10))}</span><span className="mt-1 block max-w-[220px] truncate text-xs text-muted" title={ticket.refund_reason}>{ticket.refund_reason}</span></td>
            <td className="px-5 py-4"><Link className="font-semibold text-navy underline underline-offset-2" to={`/reservations/${ticket.reservation_id}`}>{ticket.reservation_reference}</Link><span className="mt-1 block text-xs text-muted">{ticket.reservation_type}</span></td>
            <td className="px-5 py-4 text-navy">{ticket.contact_name}</td>
            <td className="px-5 py-4 text-right font-semibold tabular-nums text-navy">{money(ticket.requested_amount)}</td>
            <td className="px-5 py-4"><span className={`inline-flex rounded-md border px-2.5 py-1 text-xs font-medium ${ticket.status==='completed'?'border-success/35 bg-success-bg text-success':ticket.status==='declined'?'border-danger/30 bg-danger-bg text-danger':'border-gold/40 bg-gold/10 text-navy'}`}>{ticket.status==='requested'?'Refund pending':ticket.status==='processing'?'Refund processing':ticket.status==='completed'?'Refunded':'Declined'}</span>{ticket.external_reference && <span className="mt-1 block max-w-[180px] truncate text-xs text-muted" title={ticket.external_reference}>{ticket.external_reference}</span>}</td>
            <td className="px-5 py-4 text-right"><Button asChild size="sm" variant="outline"><Link to={`/reservations/${ticket.reservation_id}`}>{ticket.status==='requested'||ticket.status==='processing'?'Review refund':'View details'}</Link></Button></td>
          </tr>)}</tbody>
        </table></div>}
    </div>
  </div>;
}

const methodLabel: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  external_card: 'Card terminal',
  online: 'Online',
};

function TransactionDetails({ transaction, onClose }: { transaction: TransactionRow; onClose: () => void }) {
  const [exportError, setExportError] = useState('');
  const invoice = useQuery<{ invoice: Invoice | null }>(`/reservations/${transaction.reservation_id}/invoice`);
  const details: [string, string][] = [
    ['Payment reference', transaction.transaction_reference],
    ['Reservation', transaction.reservation_reference],
    ['Guest', transaction.contact_name],
    ['Date', transaction.paid_at ? dateLabel(transaction.paid_at.slice(0, 10)) : '—'],
    ['Method', methodLabel[transaction.payment_method] ?? transaction.payment_method],
    ['Amount received', money(transaction.amount)],
    ['Refunded', money(transaction.refunded_amount || 0)],
    ['Status', transaction.payment_status.replaceAll('_', ' ')],
  ];
  return <Modal title="Payment details" onClose={onClose}>
    <dl className="divide-y divide-border-soft">{details.map(([name, value]) =>
      <div key={name} className="flex justify-between gap-4 py-2.5 text-sm"><dt className="text-muted">{name}</dt><dd className="m-0 text-right font-medium text-navy">{value}</dd></div>
    )}</dl>
    <div className="mt-5 border-t border-border-soft pt-4">
      <h3 className="m-0 text-base font-semibold text-navy">Internal booking statement</h3>
      {invoice.loading ? <Loading /> : invoice.error ? <ErrorBox message={invoice.error} /> : invoice.data?.invoice ? <>
        <p className="mt-1 text-xs text-muted">{invoice.data.invoice.invoice_number} · Booking record only. Ask the property for its authorized tax invoice.</p>
        <dl className="mt-3 divide-y divide-border-soft">{[
          ['Subtotal', invoice.data.invoice.subtotal_amount],
          ['Tax', invoice.data.invoice.tax_amount],
          ['Service fee', invoice.data.invoice.service_fee_amount],
          ['Reservation total', invoice.data.invoice.total_amount],
        ].map(([name, amount]) => <div key={name} className="flex justify-between gap-4 py-2 text-sm"><dt className="text-muted">{name}</dt><dd className="m-0 font-medium tabular-nums text-navy">{money(amount)}</dd></div>)}</dl>
      </> : <p className="mt-2 text-sm text-muted">No internal statement is available for this reservation.</p>}
    </div>
    <div className="mt-5 flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => void downloadPdf(`/payments/${transaction.id}/receipt.pdf`, `payment-${transaction.transaction_reference}.pdf`, { toast: false }).catch(cause => setExportError((cause as Error).message))}>Download payment receipt</Button>
      {invoice.data?.invoice && ['confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed'].includes(transaction.status) && <Button type="button" size="sm" variant="outline" onClick={() => void downloadPdf(`/reservations/${transaction.reservation_id}/confirmation.pdf`, `confirmation-${transaction.reservation_reference}.pdf`, { toast: false }).catch(cause => setExportError((cause as Error).message))}>Download confirmation</Button>}
      <Button asChild size="sm"><Link to={`/reservations/${transaction.reservation_id}`}>Open reservation</Link></Button>
    </div>
    <ErrorBox message={exportError} />
  </Modal>;
}

/**
 * Payment log for this desk — record full payments from the reservation detail page.
 */
export function StaffTransactions({ refundsOnly = false }: { refundsOnly?: boolean }) {
  return refundsOnly ? <StaffRefunds /> : <StaffPayments />;
}

function StaffPayments() {
  const query = useQuery<{ transactions: TransactionRow[] }>('/transactions');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<TransactionRow | null>(null);

  const rows = useMemo(() => {
    const list = query.data?.transactions ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((t) =>
      [t.transaction_reference, t.reservation_reference, t.contact_name, t.payment_method]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [query.data, search]);

  const total = rows.reduce((sum, t) => sum + Number(t.amount) - Number(t.refunded_amount || 0), 0);
  const summary = [
    { label: 'Payments shown', value: rows.length },
    { label: 'Net amount shown', value: money(total) },
    { label: 'With refunds', value: rows.filter((t) => Number(t.refunded_amount) > 0).length },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="mb-2 mt-0 text-[32px] font-semibold tracking-tight text-navy">
            Transactions
          </h1>
          <p className="m-0 max-w-[520px] text-sm text-muted">
            Recorded payments for this desk. Open a reservation to record new payments or refunds.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto"><label className="flex w-full flex-col gap-1.5 text-sm font-medium text-muted sm:max-w-[300px]">
          Search transactions
          <input
            className="min-h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
            placeholder="Reference or guest"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search transactions"
          />
        </label><Button type="button" variant="outline" onClick={() => void downloadPdf(`/transactions/pdf?search=${encodeURIComponent(search)}`, 'transaction-history.pdf')}>Download PDF</Button></div>
      </header>

      <ErrorBox message={query.error} />

      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-border-soft bg-white sm:grid-cols-3" aria-label="Transaction summary">
        {summary.map((item) => <div key={item.label} className="border-b border-border-soft px-5 py-4 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
          <span className="block text-xs font-medium text-muted">{item.label}</span>
          <strong className="mt-2 block text-2xl font-semibold tabular-nums text-navy">{item.value}</strong>
        </div>)}
      </div>

      <div className={PANEL}>
        {query.loading && !query.data ? (
          <div className="px-6 py-8">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-8">
            <Empty title="No payments recorded yet" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead>
                <tr className="bg-surface">
                  {['Reference', 'Reservation', 'Guest', 'Method', 'Amount', 'Status', ''].map((h, index) => (
                    <th
                      key={h || index}
                      className={`border-b border-border-soft px-5 py-3 text-xs font-semibold text-muted ${h === 'Amount' ? 'text-right' : ''}`}
                    >
                      {h}
                      {!h && <span className="sr-only">Details</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-b border-border-soft last:border-b-0">
                    <td className="px-5 py-4">
                      <span className="block text-xs font-semibold text-navy">
                        {t.transaction_reference}
                      </span>
                      <span className="mt-1 block text-[11px] text-muted">
                        {t.paid_at ? dateLabel(t.paid_at.slice(0, 10)) : '—'}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <Link
                        className="font-semibold text-gold underline-offset-2 hover:underline"
                        to={`/reservations/${t.reservation_id}`}
                      >
                        {t.reservation_reference}
                      </Link>
                      <span className="mt-0.5 block text-[11px] uppercase tracking-wide text-muted">
                        {t.reservation_type}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-navy">{t.contact_name}</td>
                    <td className="px-5 py-4 text-muted">
                      {methodLabel[t.payment_method] ?? t.payment_method}
                    </td>
                    <td className="px-5 py-4 text-right tabular-nums">
                      <span className="font-semibold text-navy">{money(t.amount)}</span>
                      {Number(t.refunded_amount) > 0 && (
                        <span className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-danger">
                          <Undo2 size={11} /> −{money(t.refunded_amount)}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          t.payment_status === 'refunded'
                            ? 'border-danger/30 bg-danger-bg text-danger'
                            : t.payment_status === 'partially_refunded'
                              ? 'border-gold/40 bg-gold/10 text-navy'
                              : 'border-success/35 bg-success-bg text-success'
                        }`}
                      >
                        {t.payment_status?.replaceAll('_', ' ') || 'paid'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right"><Button type="button" size="sm" variant="outline" onClick={() => setSelected(t)}>Details</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {selected && <TransactionDetails transaction={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
