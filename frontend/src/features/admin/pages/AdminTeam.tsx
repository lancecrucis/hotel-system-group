import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { User } from '../../../types/models';
import { ErrorBox, Success, Loading, Badge, Modal } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';

export function AdminTeam() {
  const query = useQuery<{ users: User[] }>('/users');
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [invite, setInvite] = useState({ first_name: '', last_name: '', email: '', phone_number: '+63 ', role: 'hotel_staff' });
  const users = query.data?.users ?? [];
  const staffRoles = ['admin', 'hotel_staff', 'restaurant_staff'] as const;

  const roleCards = [
    {
      role: 'admin' as const,
      title: 'Administrators',
    },
    {
      role: 'hotel_staff' as const,
      title: 'Hotel desk',
    },
    {
      role: 'restaurant_staff' as const,
      title: 'Restaurant desk',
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
      setInviteOpen(false);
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
  const visibleStaff = staffList.filter((u) => `${u.first_name} ${u.last_name} ${u.email} ${u.role}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={SECTION_LABEL}>Access control</p>
          <h1 className="mb-1 mt-2 text-[32px] font-semibold tracking-tight text-navy">Team accounts</h1>
          <p className="m-0 max-w-[580px] text-sm text-muted">Manage desk access and invitations. Role changes require the person to sign in again.</p>
        </div>
        <Button onClick={() => { setError(''); setInviteOpen(true); }}>Invite staff member</Button>
      </header>

      <ErrorBox message={query.error || (!inviteOpen ? error : '')} />
      <Success message={message} />

      <section className={PANEL} aria-label="Active accounts by role">
        <div className="grid grid-cols-3 divide-x divide-border-soft">
          {roleCards.map((card) => {
            const count = users.filter((u) => u.role === card.role && u.is_active !== false).length;
            return <div key={card.role} className="min-w-0 px-4 py-4 sm:px-5">
              <span className="block text-xs font-medium text-muted">{card.title}</span>
              <strong className="mt-1 block text-2xl font-semibold tabular-nums text-navy">{count}</strong>
            </div>;
          })}
        </div>
      </section>

      <section className={PANEL} aria-labelledby="staff-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border-soft px-5 py-4">
          <div>
            <h2 id="staff-heading" className="m-0 text-lg font-semibold text-navy">Staff accounts <span className="font-normal text-muted">({staffList.length})</span></h2>
            <p className="mb-0 mt-1 text-sm text-muted">Review roles and account access for your team.</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-semibold text-navy">Find a team member
              <input className="min-h-10 w-full min-w-[210px] rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email, or role" />
            </label>
            <Button type="button" size="sm" variant="outline" onClick={() => { query.reload(); setMessage(''); }}>Refresh</Button>
          </div>
        </div>
        {query.loading && !query.data ? <div className="px-5 py-6"><Loading /></div> : visibleStaff.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead className="bg-surface text-xs text-muted">
                <tr>{['Name', 'Email', 'Phone', 'Role', 'Status', 'Action'].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr>
              </thead>
              <tbody>
                {visibleStaff.map((u) => (
                  <tr key={u.id} className="border-t border-border-soft">
                    <td className="px-4 py-3 font-semibold text-navy">{u.first_name} {u.last_name}{u.id === user?.id && <span className="ml-2 text-xs font-normal text-muted">(you)</span>}</td>
                    <td className="px-4 py-3 text-muted">{u.email}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted">{u.phone_number}</td>
                    <td className="px-4 py-3">
                      <select className="min-h-10 rounded-lg border border-border bg-white px-2 text-sm text-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-50" aria-label={`Role for ${u.email}`} disabled={u.id === user?.id || busy === u.id || u.is_active === false} value={u.role} onChange={(e) => void change(u.id, e.target.value)}>
                        <option value="hotel_staff">Hotel desk</option><option value="restaurant_staff">Restaurant desk</option><option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">{u.is_active === false ? <Badge status="inactive" /> : <Badge status="active" />}</td>
                    <td className="px-4 py-3"><Button type="button" size="sm" variant="outline" disabled={u.id === user?.id || busy === u.id} onClick={() => void setActive(u.id, u.is_active === false)}>{u.is_active === false ? 'Reactivate' : 'Deactivate'}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="m-0 px-5 py-6 text-sm text-muted">{search ? 'No team members match your search.' : 'No staff accounts yet.'}</p>}
      </section>

      {inviteOpen && <Modal title="Invite a staff member" onClose={() => { setInviteOpen(false); setError(''); }}>
        <ErrorBox message={error} />
        <p className="mb-4 text-sm text-muted">A secure email link lets the person set their password.</p>
        <form className="space-y-4" onSubmit={inviteStaff}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-navy">First name<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" required maxLength={80} value={invite.first_name} onChange={(e) => setInvite({ ...invite, first_name: e.target.value })} /></label>
            <label className="text-sm font-medium text-navy">Last name<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" required maxLength={80} value={invite.last_name} onChange={(e) => setInvite({ ...invite, last_name: e.target.value })} /></label>
            <label className="text-sm font-medium text-navy">Email<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" required type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} /></label>
            <label className="text-sm font-medium text-navy">Phone<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" required value={invite.phone_number} onChange={(e) => setInvite({ ...invite, phone_number: e.target.value })} /></label>
          </div>
          <label className="text-sm font-medium text-navy">Role<select className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })}><option value="hotel_staff">Hotel desk</option><option value="restaurant_staff">Restaurant desk</option><option value="admin">Admin</option></select></label>
          <div className="flex justify-end gap-2 border-t border-border-soft pt-4"><Button type="button" variant="outline" onClick={() => { setInviteOpen(false); setError(''); }}>Cancel</Button><Button disabled={busy === 'invite'}>{busy === 'invite' ? 'Sending…' : 'Send invite'}</Button></div>
        </form>
      </Modal>}
    </div>
  );
}
