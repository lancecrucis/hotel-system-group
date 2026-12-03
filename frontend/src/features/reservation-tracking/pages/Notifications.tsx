import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCheck } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Notice } from '../../../types/models';
import { PageHeader, ErrorBox, Loading } from '../../../components/ui/common';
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

export function Notifications() {
  const query = useQuery<{ notifications: Notice[] }>('/notifications', 15000),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    navigate = useNavigate();
  const notifications = useMemo(() => query.data?.notifications ?? [], [query.data]);
  const unreadCount = notifications.filter((notification) => !notification.is_read).length;
  const items = useMemo(() => notifications.map(toFeedItem), [notifications]);
  const reservationOf = useMemo(
    () => new Map(notifications.filter((n) => n.reservation_id).map((n) => [n.id, n.reservation_id as string])),
    [notifications],
  );
  const sending = useRef(new Set<string>());

  function refreshHeader() {
    window.dispatchEvent(new Event('notifications-updated'));
  }
  async function readAll() {
    setBusy(true);
    try {
      await api('/notifications/read', send('PATCH'));
      query.reload();
      refreshHeader();
    } catch (e) {
      setError((e as Error).message);
      query.reload();
    } finally {
      setBusy(false);
    }
  }
  async function readOne(id: string) {
    const current = notifications.find((notification) => notification.id === id);
    if (!current || current.is_read || sending.current.has(id)) return;
    sending.current.add(id);
    try {
      await api(`/notifications/${id}/read`, send('PATCH'));
      refreshHeader();
    } catch (e) {
      setError((e as Error).message);
      query.reload();
    } finally {
      sending.current.delete(id);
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
              void readAll();
            }}
          >
            <CheckCheck size={17} aria-hidden="true" />
            Mark all as read
          </button>
        }
      />
      <ErrorBox message={query.error || error} />
      {query.loading && !query.data ? (
        <Loading />
      ) : (
        <LiveNotificationFeed
          items={items}
          title="Recent updates"
          onOpen={readOne}
          onDismiss={readOne}
          onAction={(id) => {
            void readOne(id);
            const reservationId = reservationOf.get(id);
            if (reservationId) navigate(`/reservations/${reservationId}`);
          }}
          onReadAll={() => {
            void readAll();
          }}
          onClear={() => {
            void readAll();
          }}
        />
      )}
    </div>
  );
}
