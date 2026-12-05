import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ShieldCheck, UsersRound } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { User } from '../../../types/models';
import { ErrorBox, Success, Loading, Badge } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';

export function AdminTeam() {
  const query = useQuery<{ users: User[] }>('/users');
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [invite, setInvite] = useState({ first_name: '', last_name: '', email: '', phone_number: '+63 ', role: 'hotel_staff' });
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

  async function inviteStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('invite');
    setError('');
    try {
      await api('/users/invitations', send('POST', invite));
      setMessage(`Invitation queued for ${invite.email}. They can set their password from the email link.`);
      setInvite({ first_name: '', last_name: '', email: '', phone_number: '+63 ', role: 'hotel_staff' });
      query.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function setActive(id: string, is_active: boolean) {
    setBusy(id);
    setError('');
    try {
      await api(`/users/${id}/active`, send('PATCH', { is_active }));
      setMessage(is_active ? 'Account reactivated.' : 'Account deactivated; active sessions were revoked.');
      query.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const staffList = users.filter((u) => staffRoles.includes(u.role as (typeof staffRoles)[number]));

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

      <section className={PANEL + ' p-5'} aria-labelledby="invite-heading">
        <h2 id="invite-heading" className="mb-1 text-lg font-semibold text-navy">Invite a staff member</h2>
        <p className="mt-0 text-sm text-muted">A secure email link lets the person set their password.</p>
        <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-5" onSubmit={inviteStaff}>
          <label className="text-xs font-semibold text-navy">First name<input required maxLength={80} value={invite.first_name} onChange={(e) => setInvite({ ...invite, first_name: e.target.value })} /></label>
          <label className="text-xs font-semibold text-navy">Last name<input required maxLength={80} value={invite.last_name} onChange={(e) => setInvite({ ...invite, last_name: e.target.value })} /></label>
          <label className="text-xs font-semibold text-navy">Email<input required type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} /></label>
          <label className="text-xs font-semibold text-navy">Phone<input required value={invite.phone_number} onChange={(e) => setInvite({ ...invite, phone_number: e.target.value })} /></label>
          <div className="flex items-end gap-2"><label className="flex-1 text-xs font-semibold text-navy">Role<select className="w-full" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })}><option value="hotel_staff">Hotel desk</option><option value="restaurant_staff">Restaurant desk</option><option value="admin">Admin</option></select></label><Button disabled={busy === 'invite'}>{busy === 'invite' ? 'Sending…' : 'Send invite'}</Button></div>
        </form>
      </section>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-3" aria-label="Role counts">
        {roleCards.map((card) => {
          const count = users.filter((u) => u.role === card.role && u.is_active !== false).length;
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
                  {['Name', 'Email', 'Phone', 'Role', 'Status', 'Actions'].map((h) => (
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
                        disabled={u.id === user!.id || busy === u.id || u.is_active === false}
                        value={u.role}
                        onChange={(e) => void change(u.id, e.target.value)}
                      >
                        <option value="hotel_staff">Hotel desk</option>
                        <option value="restaurant_staff">Restaurant desk</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-5 py-3.5">{u.is_active === false ? <Badge status="inactive" /> : <Badge status="active" />}</td>
                    <td className="px-5 py-3.5"><Button type="button" size="sm" variant="outline" disabled={u.id === user!.id || busy === u.id} onClick={() => void setActive(u.id, u.is_active === false)}>{u.is_active === false ? 'Reactivate' : 'Deactivate'}</Button></td>
                  </tr>
                ))}
                {!staffList.length && (
                  <tr>
                    <td colSpan={6} className="px-5 py-6 text-muted">
                      No staff accounts yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          onClick={() => {
            query.reload();
            setMessage('');
          }}
        >
          Refresh list
        </Button>
      </div>
    </div>
  );
}
