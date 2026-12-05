import { Button } from '@/components/ui/button';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, X } from 'lucide-react';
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

/** Room/table booking actions only — matches what the backend writes. */
const ACTION_TITLES = new Set([
  'Booking confirmed',
  'Booking cancelled',
  'Room check-in',
  'Room checkout',
  'Table arrival recorded',
  'Party seated',
  'Dining visit completed',
  'Marked no-show',
  'Booking hold expired',
  'Stay dates changed',
  'Table booking changed',
  'Room assignment updated',
  'Table assignment updated',
]);

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const query = useQuery<{ notifications: Notice[] }>('/notifications', 30000);
  const reload = query.reload;
  const all = useMemo(() => query.data?.notifications ?? [], [query.data]);
  const notifications = useMemo(() => all.filter((n) => ACTION_TITLES.has(n.title)), [all]);
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const sending = useMemo(() => new Set<string>(), []);

  useEffect(() => {
    const refresh = () => reload();
    window.addEventListener('notifications-updated', refresh);
    return () => window.removeEventListener('notifications-updated', refresh);
  }, [reload]);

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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="relative text-navy hover:bg-cream hover:text-navy"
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
        className="w-[360px] min-w-0 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-border bg-white p-0 shadow-[0_16px_40px_rgba(30,45,74,0.18)]"
      >
        <div className="flex items-center justify-between border-b border-border-soft bg-surface px-4 py-3">
          <p className="m-0 text-sm font-semibold text-navy">Booking updates</p>
          {notifications.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-auto min-h-0 p-0 text-gold hover:text-gold-hover"
              onClick={() => void readAll()}
            >
              Mark all read
            </Button>
          )}
        </div>
        {error && (
          <div className="border-b border-danger/20 bg-danger-bg px-4 py-2 text-xs text-danger" role="alert">
            {error}
          </div>
        )}
        {query.loading && !query.data ? (
          <div className="px-4 py-6 text-center text-sm text-muted" role="status">
            Loading…
          </div>
        ) : notifications.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted">
            No booking updates yet. Confirmations and room or table changes will show here.
          </div>
        ) : (
          <ul className="m-0 max-h-[360px] list-none overflow-y-auto p-0">
            {notifications.map((n) => (
              <li
                key={n.id}
                className={`border-b border-border-soft last:border-b-0 ${n.is_read ? 'bg-white' : 'bg-gold/5'}`}
              >
                <div className="flex items-start gap-2 px-4 py-3">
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
                      <span className="truncate text-sm font-semibold text-navy">{n.title}</span>
                      {!n.is_read && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-label="Unread" />
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted">{n.message}</span>
                    <span className="mt-1 block text-[10px] font-medium uppercase tracking-wide text-muted">
                      {ageLabel(n.created_at)}
                    </span>
                  </Button>
                  <span className="flex shrink-0 gap-1">
                    {!n.is_read && (
                      <Button
                        type="button"
                        size="iconSm"
                        variant="outline"
                        aria-label="Mark as read"
                        title="Mark as read"
                        onClick={() => void readOne(n.id)}
                      >
                        <Check size={13} />
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="iconSm"
                      variant="outline"
                      className="text-muted"
                      aria-label="Dismiss"
                      title="Dismiss"
                      onClick={() => void readOne(n.id)}
                    >
                      <X size={13} />
                    </Button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
