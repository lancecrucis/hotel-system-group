import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Notice } from '../../../types/models';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/ui/popover';
import { LiveNotificationFeed } from '../../../components/ui/live-notification-feed';
import type { LiveNotification } from '../../../components/ui/live-notification-feed';

const ACCENT = {
  gold: '#b08d57',
  navy: '#1e2d4a',
  success: '#2f6b4f',
  danger: '#a4372c',
} as const;

const TRACK_STEPS = ['Reserved', 'Confirmed', 'Arrived', 'Completed'];

const TRACK_STEP: Record<string, number> = {
  pending: 0,
  confirmed: 1,
  arrived: 2,
  seated: 2,
  checked_in: 2,
  completed: 3,
  checked_out: 3,
};

function ageLabel(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

function sourceOf(title: string, message: string) {
  const heading = title.toLowerCase();
  if (/payment|refund/.test(heading)) return 'Front desk';
  if (/\bdin-|dining|table|restaurant/.test(`${title} ${message}`.toLowerCase())) return 'Restaurant';
  return 'La Illustrada';
}

function toFeedItem(n: Notice): LiveNotification {
  const text = `${n.title} ${n.message}`;
  const alarm = /refund|expired|cancelled|canceled|no_show/i.test(text);
  const payment = /payment|refund/i.test(text);
  const amountMatch = payment ? n.message.match(/\bof\s+(?:₱\s*)?(\d[\d,]*(?:\.\d+)?)/i) : null;
  const amount = amountMatch?.[1] ? Number(amountMatch[1].replace(/,/g, '')) : Number.NaN;
  const status = n.title
    .toLowerCase()
    .replace(/^(reservation|booking)\s+/, '')
    .trim();
  const step = TRACK_STEP[status];
  const date = n.message.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  const app = sourceOf(n.title, n.message);
  const shared = {
    id: n.id,
    app,
    title: n.title,
    time: ageLabel(n.created_at),
    read: n.is_read,
    actions: n.reservation_id ? [{ label: 'View reservation', done: 'Opened' }] : undefined,
  };
  if (Number.isFinite(amount) && amount > 0) {
    return {
      ...shared,
      kind: 'payment',
      body: n.message,
      accent: alarm ? ACCENT.danger : ACCENT.success,
      amount: /refund/i.test(text) ? -amount : amount,
      currency: 'PHP',
      locale: 'en-PH',
    };
  }
  if (step !== undefined && !alarm) {
    return {
      ...shared,
      kind: 'delivery',
      body: n.message,
      accent: status === 'completed' || status === 'checked_out' ? ACCENT.success : ACCENT.navy,
      steps: TRACK_STEPS,
      step,
    };
  }
  if (date) {
    return { ...shared, kind: 'calendar', body: n.message, accent: alarm ? ACCENT.danger : ACCENT.gold, date, locale: 'en-PH' };
  }
  return {
    ...shared,
    kind: 'message',
    text: n.message,
    accent: alarm ? ACCENT.danger : ACCENT.navy,
    from: app,
  };
}

export function NotificationBell() {
  const [open, setOpen] = useState(false),
    [error, setError] = useState(''),
    navigate = useNavigate();
  const query = useQuery<{ notifications: Notice[] }>('/notifications', 30000),
    reload = query.reload;
  const notifications = useMemo(() => query.data?.notifications ?? [], [query.data]);
  const items = useMemo(() => notifications.map(toFeedItem), [notifications]);
  const unreadCount = useMemo(() => notifications.filter((notification) => !notification.is_read).length, [notifications]);
  const reservationOf = useMemo(
    () => new Map(notifications.filter((n) => n.reservation_id).map((n) => [n.id, n.reservation_id as string])),
    [notifications],
  );
  const sending = useRef(new Set<string>());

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
    const current = notifications.find((notification) => notification.id === id);
    if (!current || current.is_read || sending.current.has(id)) return;
    sending.current.add(id);
    try {
      await api(`/notifications/${id}/read`, send('PATCH'));
      query.reload();
    } catch (e) {
      setError((e as Error).message);
      query.reload();
    } finally {
      sending.current.delete(id);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative p-2 text-cream transition-colors hover:text-white"
          aria-label={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'}
          title="Notifications"
        >
          <Bell size={20} aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute -right-0.5 top-0 min-w-[15px] rounded-full bg-gold px-1 py-px text-center text-[9px] text-white">{unreadCount}</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} className="w-[380px] min-w-0 max-w-[calc(100vw-1.5rem)] border-0 bg-transparent p-0 shadow-none">
        {error && (
          <div className="mb-2 rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-xs text-danger" role="alert">
            {error}
          </div>
        )}
        {query.loading && !query.data ? (
          <div className="rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted" role="status">
            Loading…
          </div>
        ) : (
          <LiveNotificationFeed
            items={items}
            onOpen={readOne}
            onDismiss={readOne}
            onAction={(id) => {
              void readOne(id);
              const reservationId = reservationOf.get(id);
              if (reservationId) {
                setOpen(false);
                navigate(`/reservations/${reservationId}`);
              }
            }}
            onReadAll={() => {
              void readAll();
            }}
            onClear={() => {
              void readAll();
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
