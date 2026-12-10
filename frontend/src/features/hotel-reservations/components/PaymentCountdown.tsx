import { useEffect, useState } from 'react';
import { Clock3, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Countdown to the fixed payment deadline stored on the server. Refreshing, going back, or
 * reopening Xendit cannot reset it: the deadline comes from the database, not this page.
 * `serverTime` (when available) corrects for a wrong device clock.
 */
export function PaymentCountdown({
  deadline,
  graceUntil,
  paymentLink,
  serverTime,
  onElapsed,
  compact = false,
}: {
  deadline: string;
  graceUntil?: string | null;
  paymentLink?: string | null;
  serverTime?: string;
  onElapsed?: () => void;
  compact?: boolean;
}) {
  const [skew] = useState(() => (serverTime ? Date.parse(serverTime) - Date.now() : 0));
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() + skew), 1000);
    return () => window.clearInterval(timer);
  }, [skew]);
  const remaining = Date.parse(deadline) - now;
  const elapsed = remaining <= 0;
  useEffect(() => {
    if (elapsed) onElapsed?.();
  }, [elapsed]); // eslint-disable-line react-hooks/exhaustive-deps

  const minutes = Math.floor(Math.max(0, remaining) / 60_000);
  const seconds = Math.floor((Math.max(0, remaining) % 60_000) / 1000);
  const clock = `${minutes}:${String(seconds).padStart(2, '0')}`;
  const inGrace = Boolean(graceUntil && Date.parse(graceUntil) > now);

  return (
    <div className={`flex flex-wrap items-center gap-3 ${compact ? '' : 'rounded-xl border border-gold/40 bg-gold/10 px-4 py-3'}`} role="timer" aria-live="off">
      <span className="flex min-w-0 items-center gap-2 text-sm text-navy">
        <Clock3 size={17} aria-hidden="true" className="shrink-0 text-gold" />
        {!elapsed ? (
          <span>
            Complete payment within <strong className={`tabular-nums ${remaining < 2 * 60_000 ? 'text-danger' : ''}`}>{clock}</strong>
            <span className="sr-only"> minutes</span> to keep this room.
          </span>
        ) : inGrace ? (
          <span>Payment in progress. We’re confirming it with Xendit and holding your room for a few more minutes.</span>
        ) : (
          <span>Payment time is up. We’re checking with Xendit; if no payment was made, the room will be released.</span>
        )}
      </span>
      {!elapsed && paymentLink && (
        <Button asChild size="sm" className="ml-auto">
          <a href={paymentLink}><CreditCard size={15} aria-hidden="true" />Continue payment</a>
        </Button>
      )}
    </div>
  );
}
