import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Search, Undo2 } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';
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

const methodLabel: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  external_card: 'Card terminal',
  online: 'Online',
};

/**
 * Payment log for this desk — record full payments from the reservation detail page.
 */
export function StaffTransactions() {
  const query = useQuery<{ transactions: TransactionRow[] }>('/transactions');
  const [search, setSearch] = useState('');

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

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Money</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
            Transactions
          </h1>
          <p className="m-0 max-w-[520px] text-sm text-muted">
            Recorded payments for this desk. Open a reservation to record new payments or refunds.
          </p>
        </div>
        <label className="flex min-h-11 w-full max-w-[300px] items-center gap-2 rounded-lg border border-border bg-white px-3">
          <Search size={15} className="text-muted" aria-hidden="true" />
          <input
            className="min-h-9 w-full border-0 bg-transparent text-sm text-navy outline-none"
            placeholder="Reference or guest"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search transactions"
          />
        </label>
      </header>

      <ErrorBox message={query.error} />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <span className="rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]">
          <span className="block text-xs font-semibold text-muted">Payments listed</span>
          <strong className="mt-2 block text-[28px] font-normal text-navy">{rows.length}</strong>
        </span>
        <span className="rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]">
          <span className="block text-xs font-semibold text-muted">Net total</span>
          <strong className="mt-2 block text-[28px] font-normal text-navy">{money(total)}</strong>
        </span>
        <span className="rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]">
          <span className="block text-xs font-semibold text-muted">With refunds</span>
          <strong className="mt-2 block text-[28px] font-normal text-navy">
            {rows.filter((t) => Number(t.refunded_amount) > 0).length}
          </strong>
        </span>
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
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="bg-surface">
                  {['Reference', 'Reservation', 'Guest', 'Method', 'Amount', 'Status'].map((h) => (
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
                {rows.map((t) => (
                  <tr key={t.id} className="border-b border-border-soft last:border-b-0">
                    <td className="px-5 py-4">
                      <span className="flex items-center gap-2 font-mono text-xs font-semibold text-navy">
                        <CreditCard size={14} className="text-gold" aria-hidden="true" />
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
                    <td className="px-5 py-4">
                      <span className="font-semibold text-navy">{money(t.amount)}</span>
                      {Number(t.refunded_amount) > 0 && (
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-danger">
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
