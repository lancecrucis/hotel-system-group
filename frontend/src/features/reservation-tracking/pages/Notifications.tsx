import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Notice } from '../../../types/models';
import { PageHeader, ErrorBox, Empty, Loading } from '../../../components/ui/common';
import { timestamp } from '../../../utils/format';
export function Notifications() {
  const query = useQuery<{ notifications: Notice[] }>('/notifications', 15000),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const notifications = query.data?.notifications ?? [];
  const unreadCount = notifications.filter((notification) => !notification.is_read).length;
  async function readOne(id: string) {
  try {
    await api(`/notifications/${id}/read`, send('PATCH'));
    query.reload();
    window.dispatchEvent(new Event('notifications-updated'));
  } catch (e) {
    setError((e as Error).message);
  }
  }
  async function read() {
    setBusy(true);
    try {
      await api('/notifications/read', send('PATCH'));
      query.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto w-full max-w-[900px]">
      <PageHeader
        title="Notifications"
        action={
          <button
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#d4c4b0] bg-[#faf9f7] px-4 py-2 font-sans text-xs font-semibold text-[#1e2d4a] transition-colors hover:border-[#b08d57] hover:bg-[#f4f1ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={busy || unreadCount === 0}
            onClick={() => {
              void read();
            }}
          >
            <CheckCheck size={17} aria-hidden="true" />
            Mark all as read
          </button>
        }
      />
      <div className="-mt-4 mb-6 flex items-center gap-2 text-sm text-[#5a6578]">
        <span className={`h-2 w-2 rounded-full ${unreadCount ? 'bg-[#1e2d4a]' : 'bg-[#9b754f]'}`} aria-hidden="true" />
        {unreadCount ? `${unreadCount} unread ${unreadCount === 1 ? 'update' : 'updates'}` : 'You’re all caught up'}
      </div>
      <ErrorBox message={query.error || error} />
      {query.loading && !query.data ? (
        <Loading />
      ) : notifications.length ? (
        <div className="overflow-hidden rounded-xl border border-[#d4c4b0] bg-[#faf9f7] shadow-[0_8px_24px_rgba(84,34,14,.08)]">
          {notifications.map((n) => (
            <article key={n.id} className={`relative flex gap-4 border-b border-[#e8edf5] p-5 last:border-b-0 max-[500px]:p-4 ${n.is_read ? 'bg-[#faf9f7]' : 'bg-[#f4f1ec] before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-[#1e2d4a]'}`}>
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${n.is_read ? 'bg-[#f4f1ec] text-[#5a6578]' : 'bg-[#f4f1ec] text-[#b08d57]'}`}>
                <Bell size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <strong className="font-sans text-lg font-normal leading-tight text-[#1e2d4a]">{n.title}</strong>
                  <small className="shrink-0 pt-0.5 text-xs text-[#5a6578]">{timestamp(n.created_at)}</small>
                </div>
                <p className="mb-0 mt-2 text-sm leading-relaxed text-[#5a6578]">{n.message}</p>
                {n.reservation_id && <Link className="mt-3 inline-block text-xs font-semibold text-[#8b3b24] underline decoration-[#c1844c] underline-offset-4 hover:text-[#1e2d4a]" to={`/reservations/${n.reservation_id}`}>View reservation</Link>}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty title="You’re all caught up">
          <p>Your reservation updates will appear here.</p>
        </Empty>
      )}
    </div>
  );
}
