import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, Search, UserRound } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';
import { dateLabel } from '../../../utils/format';

interface CustomerRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string;
  reservation_count: number;
  active_count: number;
  last_booking_at: string;
}

/**
 * Customers linked to reservations on this desk — no account admin (admin-only).
 */
export function StaffCustomers() {
  const query = useQuery<{ customers: CustomerRow[] }>('/customers');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const list = query.data?.customers ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((c) =>
      [c.first_name, c.last_name, c.email, c.phone_number].join(' ').toLowerCase().includes(needle),
    );
  }, [query.data, search]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Guests</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">Customers</h1>
          <p className="m-0 max-w-[520px] text-sm text-muted">
            People with reservations on this desk. Contact details only — no account management.
          </p>
        </div>
        <label className="flex min-h-11 w-full max-w-[300px] items-center gap-2 rounded-lg border border-border bg-white px-3">
          <Search size={15} className="text-muted" aria-hidden="true" />
          <input
            className="min-h-9 w-full border-0 bg-transparent text-sm text-navy outline-none"
            placeholder="Search name, email, phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search customers"
          />
        </label>
      </header>

      <ErrorBox message={query.error} />

      <div className={PANEL}>
        {query.loading && !query.data ? (
          <div className="px-6 py-8">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-8">
            <Empty title="No customers found" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="bg-surface">
                  {['Customer', 'Contact', 'Reservations', 'Active', 'Last booking'].map((h) => (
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
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-border-soft last:border-b-0">
                    <td className="px-5 py-4">
                      <span className="flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream text-gold">
                          <UserRound size={16} aria-hidden="true" />
                        </span>
                        <span>
                          <span className="block font-semibold text-navy">
                            {c.first_name} {c.last_name}
                          </span>
                          <span className="block text-xs text-muted">ID {c.id.slice(0, 8)}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-5 py-4 text-muted">
                      <span className="flex items-center gap-1.5 text-xs">
                        <Mail size={13} /> {c.email}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-xs">
                        <Phone size={13} /> {c.phone_number}
                      </span>
                    </td>
                    <td className="px-5 py-4 font-semibold text-navy">{c.reservation_count}</td>
                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          c.active_count > 0
                            ? 'border-success/35 bg-success-bg text-success'
                            : 'border-border bg-cream text-muted'
                        }`}
                      >
                        {c.active_count}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-sm text-muted">
                      {c.last_booking_at ? dateLabel(String(c.last_booking_at).slice(0, 10)) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-xs text-muted">
        Looking for someone with no account yet? Use{' '}
        <Link className="font-semibold text-gold underline-offset-2 hover:underline" to="/walk-in">
          walk-in booking
        </Link>{' '}
        to create a reservation with contact details.
      </p>
    </div>
  );
}
