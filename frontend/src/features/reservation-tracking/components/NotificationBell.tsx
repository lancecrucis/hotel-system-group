import { Button } from '@/components/ui/button';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { io } from 'socket.io-client';
import { toast } from 'react-hot-toast';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Notice } from '../../../types/models';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/ui/popover';

function ageLabel(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

export function NotificationBell() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const query = useQuery<{ notifications: Notice[] }>('/notifications', 30000);
  const reload = query.reload;
  const all = useMemo(() => query.data?.notifications ?? [], [query.data]);
  const notifications = all;
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const sending = useMemo(() => new Set<string>(), []);

  useEffect(() => {
    const refresh = () => reload();
    window.addEventListener('notifications-updated', refresh);
    return () => window.removeEventListener('notifications-updated', refresh);
  }, [reload]);

  useEffect(() => {
    if (!user) return;
    const seen = new Set<string>();
    const socket = io({ path: '/socket.io', transports: ['websocket'], withCredentials: true });
    // Staff sidebar badges listen for this; also refetch after a reconnect in case pings were missed.
    const staffCountsChanged = () => window.dispatchEvent(new Event('staff-counts-updated'));
    socket.on('connect', () => { reload(); staffCountsChanged(); });
    socket.on('staff:counts-changed', staffCountsChanged);
    // Room availability calendars refetch on this.
    socket.on('hotel:availability-changed', () => window.dispatchEvent(new Event('hotel-availability-updated')));
    // Checkout QR Ph status changed (staff only): the open checkout modal re-fetches its QR state.
    socket.on('checkout-qr:updated', (detail: { reservation_id: string }) => window.dispatchEvent(new CustomEvent('checkout-qr-updated', { detail })));
    socket.on('notification:new', (notice: Notice) => {
      reload();
      if (seen.has(notice.id)) return;
      seen.add(notice.id);
      // Per-notice id keeps a live list of distinct updates without stacking duplicates.
      toast.custom(
        (t) => (
          <div
            role="status"
            className="w-[min(440px,calc(100vw-2rem))] rounded-xl border border-border bg-white p-5 text-navy shadow-[0_16px_40px_rgba(30,45,74,0.18)]"
          >
            <div className="flex items-start justify-between gap-3"><strong className="text-base leading-snug">{notice.title}</strong><button type="button" className="text-base text-muted hover:text-navy" aria-label="Dismiss notification" onClick={() => toast.dismiss(t.id)}>×</button></div>
            <p className="mb-0 mt-2 text-sm leading-relaxed text-muted">{notice.message}</p>
          </div>
        ),
        { id: `notice-${notice.id}`, duration: 5000 },
      );
    });
    return () => { socket.disconnect(); };
  }, [user?.id, reload]);

  useEffect(() => {
    if (open) reload();
  }, [open, reload]);

  async function readAll() {
    try {
      await api('/notifications/read', send('PATCH'));
      query.reload();
    } catch (e) {
      setError((e as Error).message);
      query.reload();
    }
  }

  async function readOne(id: string) {
    const current = notifications.find((n) => n.id === id);
    if (!current || current.is_read || sending.has(id)) return;
    sending.add(id);
    try {
      await api(`/notifications/${id}/read`, send('PATCH'));
      query.reload();
    } catch (e) {
      setError((e as Error).message);
      query.reload();
    } finally {
      sending.delete(id);
    }
  }

  return (
    <><Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={user?.role === 'customer' ? 'relative text-cream hover:bg-white/10 hover:text-white' : 'relative text-navy hover:bg-cream hover:text-navy'}
          aria-label={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'}
          title="Notifications"
        >
          <Bell size={20} aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-danger px-1 text-[10px] font-bold leading-none text-white shadow-sm">
              {unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={10}
        className="w-[min(480px,calc(100vw-1.5rem))] min-w-0 overflow-hidden rounded-xl border border-border bg-white p-0 shadow-[0_16px_40px_rgba(30,45,74,0.18)]"
      >
        <div className="flex items-center justify-between border-b border-border-soft bg-surface px-5 py-4">
          <p className="m-0 text-base font-semibold text-navy">Notifications</p>
          {notifications.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-auto min-h-0 p-0 text-sm text-gold hover:text-gold-hover"
              onClick={() => void readAll()}
            >
              Mark all read
            </Button>
          )}
        </div>
        {error && (
          <div className="border-b border-danger/20 bg-danger-bg px-5 py-3 text-sm text-danger" role="alert">
            {error}
          </div>
        )}
        {query.loading && !query.data ? (
          <div className="px-5 py-8 text-center text-base text-muted" role="status">
            Loading…
          </div>
        ) : notifications.length === 0 ? (
          <div className="px-5 py-10 text-center text-base leading-relaxed text-muted">
            No notifications yet. Booking and payment updates will appear here.
          </div>
        ) : (
          <ul className="m-0 max-h-[520px] list-none overflow-y-auto p-0">
            {notifications.map((n) => (
              <li
                key={n.id}
                className={`border-b border-border-soft last:border-b-0 ${n.is_read ? 'bg-white' : 'bg-gold/5'}`}
              >
                <div className="flex items-start gap-3 px-5 py-4">
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-0 min-w-0 flex-1 flex-col items-start p-0 text-left"
                    onClick={() => {
                      void readOne(n.id);
                      if (n.reservation_id) {
                        setOpen(false);
                        navigate(`/reservations/${n.reservation_id}`);
                      }
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-base font-semibold leading-snug text-navy">{n.title}</span>
                      {!n.is_read && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-label="Unread" />
                      )}
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-muted">{n.message}</span>
                    <span className="mt-2 block text-xs font-medium uppercase tracking-wide text-muted">
                      {ageLabel(n.created_at)}
                    </span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover></>
  );
}
