import { useState } from 'react';
import { ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { User } from '../../../types/models';
import { ErrorBox, Success, Loading, Badge } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL, BTN_PRIMARY_SM } from '../../../lib/ui';

export function AdminTeam() {
  const query = useQuery<{ users: User[] }>('/users');
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const users = query.data?.users ?? [];
  const staffRoles = ['admin', 'hotel_staff', 'restaurant_staff'] as const;

  const roleCards = [
    {
      role: 'admin' as const,
      title: 'Administrators',
      description: 'Business oversight, settings, and team access.',
      icon: ShieldCheck,
    },
    {
      role: 'hotel_staff' as const,
      title: 'Hotel desk',
      description: 'Day-to-day stays, check-ins, and rooms.',
      icon: UsersRound,
    },
    {
      role: 'restaurant_staff' as const,
      title: 'Restaurant desk',
      description: 'Day-to-day dining and table service.',
      icon: UsersRound,
    },
    {
      role: 'customer' as const,
      title: 'Guest accounts',
      description: 'Customers with personal bookings.',
      icon: UserRound,
    },
  ];

  async function change(id: string, role: string) {
    setBusy(id);
    setError('');
    try {
      await api(`/users/${id}/role`, send('PATCH', { role }));
      setMessage('Role updated. The user must sign in again for the new access level.');
      query.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const staffList = users.filter((u) => staffRoles.includes(u.role as (typeof staffRoles)[number]));
  const otherList = users.filter((u) => !staffRoles.includes(u.role as (typeof staffRoles)[number]));

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>Access control</p>
        <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
          Staff accounts & permissions
        </h1>
        <p className="m-0 max-w-[560px] text-sm text-muted">
          Assign who works the desks and who administers the business. Role changes revoke that
          user’s sessions.
        </p>
      </header>

      <ErrorBox message={query.error || error} />
      <Success message={message} />

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4" aria-label="Role counts">
        {roleCards.map((card) => {
          const count = users.filter((u) => u.role === card.role).length;
          const Icon = card.icon;
          return (
            <article key={card.role} className={PANEL + ' p-5'}>
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-cream text-gold">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <strong className="text-3xl font-normal text-navy">{count}</strong>
              </div>
              <h2 className="mb-0 mt-4 text-sm font-semibold text-navy">{card.title}</h2>
              <p className="mb-0 mt-1 text-xs leading-relaxed text-muted">{card.description}</p>
            </article>
          );
        })}
      </section>

      <section className={PANEL} aria-labelledby="staff-heading">
        <div className="border-b border-border-soft px-5 py-4">
          <p className={SECTION_LABEL}>Operations team</p>
          <h2 id="staff-heading" className="mb-0 mt-1 text-lg font-semibold text-navy">
            Staff accounts
          </h2>
          <p className="mb-0 mt-1 text-sm text-muted">
            Minimum access each person needs for hotel or restaurant operations.
          </p>
        </div>
        {query.loading && !query.data ? (
          <div className="px-5 py-6">
            <Loading />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="bg-surface">
                  {['Name', 'Email', 'Phone', 'Role', 'Change'].map((h) => (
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
                {staffList.map((u) => (
                  <tr key={u.id} className="border-b border-border-soft last:border-b-0">
                    <td className="px-5 py-3.5 font-semibold text-navy">
                      {u.first_name} {u.last_name}
                      {u.id === user!.id && (
                        <span className="ml-2 text-[10px] font-normal text-muted">you</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-muted">{u.email}</td>
                    <td className="px-5 py-3.5 text-muted">{u.phone_number}</td>
                    <td className="px-5 py-3.5">
                      <Badge status={u.role} />
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        className="min-h-9 rounded-lg border border-border bg-white px-2 text-xs text-navy outline-none focus:border-gold disabled:opacity-50"
                        aria-label={`Role for ${u.email}`}
                        disabled={u.id === user!.id || busy === u.id}
                        value={u.role}
                        onChange={(e) => void change(u.id, e.target.value)}
                      >
                        <option value="customer">Customer</option>
                        <option value="hotel_staff">Hotel desk</option>
                        <option value="restaurant_staff">Restaurant desk</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                  </tr>
                ))}
                {!staffList.length && (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-muted">
                      No staff accounts yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={PANEL} aria-labelledby="guests-heading">
        <div className="flex items-center justify-between border-b border-border-soft px-5 py-4">
          <div>
            <p className={SECTION_LABEL}>Customers</p>
            <h2 id="guests-heading" className="mb-0 mt-1 text-lg font-semibold text-navy">
              Guest accounts ({otherList.length})
            </h2>
          </div>
          <span className="text-xs text-muted">Promote only if they need desk access</span>
        </div>
        <div className="max-h-[320px] overflow-y-auto">
          <table className="w-full border-collapse text-left text-sm">
            <tbody>
              {otherList.slice(0, 50).map((u) => (
                <tr key={u.id} className="border-b border-border-soft last:border-b-0">
                  <td className="px-5 py-3">
                    <span className="font-medium text-navy">
                      {u.first_name} {u.last_name}
                    </span>
                    <span className="block text-xs text-muted">{u.email}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <select
                      className="min-h-8 rounded border border-border bg-white px-2 text-xs text-navy"
                      aria-label={`Promote ${u.email}`}
                      disabled={busy === u.id}
                      value="customer"
                      onChange={(e) => {
                        if (e.target.value !== 'customer') void change(u.id, e.target.value);
                      }}
                    >
                      <option value="customer">Guest</option>
                      <option value="hotel_staff">→ Hotel desk</option>
                      <option value="restaurant_staff">→ Restaurant desk</option>
                      <option value="admin">→ Admin</option>
                    </select>
                  </td>
                </tr>
              ))}
              {!otherList.length && (
                <tr>
                  <td className="px-5 py-6 text-muted" colSpan={2}>
                    No guest accounts.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          className={BTN_PRIMARY_SM}
          onClick={() => {
            query.reload();
            setMessage('');
          }}
        >
          Refresh list
        </button>
      </div>
    </div>
  );
}
