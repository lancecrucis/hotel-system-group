import { useState } from 'react';
import { ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { User } from '../../../types/models';
import { ErrorBox, Success, Loading, Badge } from '../../../components/ui/common';
export function Users() {
  const query = useQuery<{ users: User[] }>('/users'),
    { user } = useAuth(),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState('');
  const users = query.data?.users ?? [];
  const roleCards = [
    { role: 'admin' as const, title: 'Administrators', description: 'Full access to both desks and team management.', icon: ShieldCheck },
    { role: 'hotel_staff' as const, title: 'Hotel desk', description: 'Hotel stays, check-ins, and room operations.', icon: UsersRound },
    { role: 'restaurant_staff' as const, title: 'Restaurant desk', description: 'Dining reservations and table service.', icon: UsersRound },
    { role: 'customer' as const, title: 'Guest accounts', description: 'Personal bookings and notifications.', icon: UserRound },
  ];
  async function change(id: string, role: string) {
    setBusy(id);
    setError('');
    try {
      await api(`/users/${id}/role`, send('PATCH', { role }));
      setMessage('Role updated. The user must sign in again before the new access level applies.');
      query.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-6 max-[650px]:items-start max-[650px]:flex-col">
        <div>
          <p className="mb-2 text-sm font-medium text-[#5a6578]">Access control</p>
          <h1 className="m-0 font-sans text-[34px] font-normal leading-tight tracking-[-.03em] text-[#1e2d4a] max-[650px]:text-[29px]">Team access</h1>
          <p className="mb-0 mt-2 max-w-[560px] text-sm leading-relaxed text-[#5a6578]">Manage who can work in hotel operations and which level of access each account receives.</p>
        </div>
        {query.data && <span className="pb-1 text-sm text-[#5a6578]">{users.length} {users.length === 1 ? 'account' : 'accounts'}</span>}
      </header>
      <ErrorBox message={query.error || error} />
      <Success message={message} />
      <section aria-label="Access levels" className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-2 max-[500px]:grid-cols-1">
        {roleCards.map((card) => {
          const count = users.filter((u) => u.role === card.role).length;
          const Icon = card.icon;
          return (
            <article className="rounded-xl border border-[#e4dfd7] bg-[#faf9f7] p-5 shadow-[0_8px_24px_rgba(84,34,14,.055)]" key={card.role}>
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-[#f4f1ec] text-[#b08d57]"><Icon size={20} aria-hidden="true" /></span>
                <strong className="font-sans text-3xl font-normal text-[#1e2d4a]">{count}</strong>
              </div>
              <h2 className="mb-0 mt-4 !font-sans text-sm !font-semibold text-[#1e2d4a]">{card.title}</h2>
              <p className="mb-0 mt-1 text-xs leading-relaxed text-[#5a6578]">{card.description}</p>
            </article>
          );
        })}
      </section>
      <section className="overflow-hidden rounded-xl border border-[#d4c4b0] bg-[#faf9f7] shadow-[0_10px_28px_rgba(84,34,14,.06)]" aria-labelledby="people-and-roles-heading">
        <div className="border-b border-[#e8edf5] p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#f4f1ec] text-[#b08d57]"><ShieldCheck size={18} aria-hidden="true" /></span>
            <div>
              <h2 id="people-and-roles-heading" className="m-0 !font-sans text-lg !font-semibold text-[#1e2d4a]">People and roles</h2>
              <p className="mb-0 mt-1 text-sm leading-relaxed text-[#5a6578]">Assign the minimum access each person needs to do their work.</p>
            </div>
          </div>
          <p className="mb-0 mt-4 rounded-lg bg-[#f4f1ec] p-3 text-xs leading-relaxed text-[#5a6578]">Changing a role signs that user out. Their new access level will be applied the next time they sign in.</p>
        </div>
        {query.loading && !query.data ? (
          <Loading />
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse bg-[#faf9f7] text-left text-xs">
              <thead>
                <tr>
                  {['Name', 'Email', 'Phone', 'Current role', 'Change access'].map((heading) => <th className="whitespace-nowrap bg-[#f4f1ec] px-5 py-4 text-xs font-semibold text-[#1e2d4a]" key={heading}>{heading}</th>)}
                </tr>
              </thead>
              <tbody>
                {query.data?.users.map((u) => (
                  <tr className="border-b border-[#e8edf5] last:border-b-0" key={u.id}>
                    <td className="align-top px-5 py-4">
                      <span className="font-semibold text-[#1e2d4a]">{u.first_name} {u.last_name}</span>
                      {u.id === user!.id && <small className="mt-1 block text-xs text-[#5a6578]">Current account</small>}
                    </td>
                    <td className="align-top px-5 py-4 text-[#5a6578]">{u.email}</td>
                    <td className="align-top px-5 py-4 text-[#5a6578]">{u.phone_number}</td>
                    <td className="align-top px-5 py-4">
                      <Badge status={u.role} />
                    </td>
                    <td className="align-top px-5 py-4">
                      <select
                        className="!min-h-10 !rounded-lg !border-[#d4c4b0] !bg-[#ffffff] !px-3 !py-2 text-xs text-[#1e2d4a] focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15 disabled:cursor-not-allowed disabled:opacity-60"
                        aria-label={`Role for ${u.email}`}
                        title={u.id === user!.id ? 'You cannot change your own role.' : undefined}
                        disabled={u.id === user!.id || busy === u.id}
                        value={u.role}
                        onChange={(e) => {
                          void change(u.id, e.target.value);
                        }}
                      >
                        <option value="customer">Customer</option>
                        <option value="hotel_staff">Hotel desk</option>
                        <option value="restaurant_staff">Restaurant desk</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
