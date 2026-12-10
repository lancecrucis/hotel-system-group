import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar } from '@/components/ui/calendar';
import { useQuery } from '../../../hooks/useQuery';
import { dateLabel, day, nights } from '../../../utils/format';

type NightStatus = 'available' | 'booked' | 'unavailable' | 'past';

const MAX_NIGHTS = 30;
/** Fetch the shown month plus enough following days to check any check-out up to 30 nights later. */
const WINDOW_DAYS = 62;

const pad = (value: number) => String(value).padStart(2, '0');
const isoDate = (value: Date) => `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
const toDate = (value: string) => new Date(`${value}T12:00:00`);
const monthStart = (value: string) => `${value.slice(0, 7)}-01`;
function addDays(value: string, amount: number) {
  const date = toDate(value);
  date.setDate(date.getDate() + amount);
  return isoDate(date);
}
const longDate = (value: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${value.slice(0, 10)}T12:00:00Z`),
  );

const statusLabel: Record<NightStatus, string> = {
  available: 'Available',
  booked: 'Fully booked',
  unavailable: 'Unavailable',
  past: 'Past date',
};

function fieldClass(active: boolean) {
  return `rounded-lg border px-3 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-navy ${
    active ? 'border-navy bg-cream ring-2 ring-navy/20' : 'border-border-soft bg-white hover:border-navy/40'
  }`;
}

/**
 * Monthly availability calendar for one room category.
 * Each date shows whether the night starting that day can be booked. Check-out is the
 * morning a guest leaves, so it may fall on a booked date (same-day turnover).
 */
export function RoomAvailabilityCalendar({
  roomTypeId,
  guests,
  checkIn,
  checkOut,
  onChange,
  onAvailabilityChange,
}: {
  roomTypeId: string;
  guests: number;
  checkIn: string;
  checkOut: string;
  onChange: (checkIn: string, checkOut: string) => void;
  /** Called when live availability changes, so the parent can refresh its price and status. */
  onAvailabilityChange?: () => void;
}) {
  const today = day();
  const [month, setMonth] = useState(() => monthStart(checkIn < today ? today : checkIn));
  // A chosen check-in waiting for its check-out date.
  const [draftCheckIn, setDraftCheckIn] = useState<string | null>(null);
  // Set when the stored check-in itself is no longer bookable, so no broken range stays on screen.
  const [invalidated, setInvalidated] = useState(false);
  const [rangeError, setRangeError] = useState('');

  const from = draftCheckIn && draftCheckIn < month ? draftCheckIn : month;
  const query = useQuery<{ days: { date: string; status: NightStatus; own?: boolean }[] }>(
    `/hotel/room-types/${roomTypeId}/availability?from=${from}&to=${addDays(month, WINDOW_DAYS)}&guests=${guests}`,
    30000, // Fallback for guests who are not signed in (no live socket).
  );
  const reload = query.reload;

  useEffect(() => {
    const refresh = () => {
      reload();
      onAvailabilityChange?.();
    };
    window.addEventListener('hotel-availability-updated', refresh);
    return () => window.removeEventListener('hotel-availability-updated', refresh);
  }, [reload, onAvailabilityChange]);

  const statuses = useMemo(
    () => new Map((query.data?.days ?? []).map((entry) => [entry.date, entry.status])),
    [query.data],
  );
  const ownNights = useMemo(
    () => new Set((query.data?.days ?? []).filter((entry) => entry.own).map((entry) => entry.date)),
    [query.data],
  );
  const statusOf = useCallback(
    (date: string): NightStatus | undefined => (date < today ? 'past' : statuses.get(date)),
    [statuses, today],
  );
  const nightsAvailable = useCallback(
    (start: string, end: string) => {
      for (let night = start; night < end; night = addDays(night, 1)) if (statusOf(night) !== 'available') return false;
      return true;
    },
    [statusOf],
  );

  const startDay = invalidated ? '' : draftCheckIn ?? checkIn;
  const endDay = invalidated || draftCheckIn || !checkIn || !checkOut || checkOut <= checkIn ? '' : checkOut;
  const stayNights = startDay && endDay ? nights(startDay, endDay) : 0;

  // Recalculate availability whenever the room category, guest count, or date range changes.
  const rangeKey = useRef(`${checkIn}|${checkOut}`);
  useEffect(() => {
    const key = `${checkIn}|${checkOut}`;
    if (rangeKey.current === key) return;
    rangeKey.current = key;
    reload();
  }, [checkIn, checkOut, reload]);

  // Once fresh availability arrives, a stored range that now crosses a night we cannot sell
  // falls back to check-in only instead of staying half-broken on screen.
  useEffect(() => {
    if (draftCheckIn || !checkIn || !checkOut || checkIn < today) return;
    if (nights(checkIn, checkOut) < 1) return;
    for (let night = checkIn; night <= checkOut; night = addDays(night, 1)) if (!statuses.has(night)) return;
    const broken =
      statusOf(checkIn) !== 'available' ||
      statusOf(checkOut) === 'unavailable' ||
      !nightsAvailable(checkIn, checkOut);
    if (broken) {
      setRangeError('Your selected dates include an unavailable day.');
      if (statusOf(checkIn) !== 'available') {
        setInvalidated(true);
        setDraftCheckIn(null);
      } else {
        setDraftCheckIn(checkIn);
      }
    } else if (invalidated) {
      setInvalidated(false);
      setRangeError('');
    }
  }, [checkIn, checkOut, draftCheckIn, invalidated, statuses, today, statusOf, nightsAvailable]);

  function isDisabled(value: Date) {
    const date = isoDate(value);
    const status = statusOf(date);
    // Past and unavailable nights can never be check-in or check-out.
    if (status === 'past' || status === 'unavailable') return true;
    if (draftCheckIn && date > draftCheckIn) return nights(draftCheckIn, date) > MAX_NIGHTS;
    // A check-in (or a new check-in replacing the draft) needs its first night free.
    return status !== 'available';
  }

  function choose(value: Date) {
    const date = isoDate(value);
    setRangeError('');
    if (!draftCheckIn || date <= draftCheckIn) {
      setInvalidated(false);
      setDraftCheckIn(date === draftCheckIn ? null : date);
      return;
    }
    if (statusOf(date) === 'unavailable' || statusOf(date) === 'past') return;
    if (!nightsAvailable(draftCheckIn, date)) {
      setRangeError('Your selected dates include an unavailable day.');
      return;
    }
    const nextIn = draftCheckIn;
    setDraftCheckIn(null);
    onChange(nextIn, date);
  }

  function editCheckIn() {
    setRangeError('');
    const target = startDay && startDay >= today ? startDay : today;
    setDraftCheckIn(null);
    setMonth(monthStart(target));
  }

  function editCheckOut() {
    setRangeError('');
    if (invalidated || !checkIn || checkIn < today) return;
    setDraftCheckIn(checkIn);
    setMonth(monthStart(checkIn));
  }

  const selected = startDay ? { from: toDate(startDay), to: endDay ? toDate(endDay) : undefined } : undefined;
  const is = (status: NightStatus) => (value: Date) => statusOf(isoDate(value)) === status;

  return (
    <section aria-label="Room availability" className="rounded-xl border border-border-soft bg-white">
      <div className="grid grid-cols-2 gap-2 border-b border-border-soft p-3 sm:p-4">
        <button type="button" onClick={editCheckIn} aria-label="Change check-in date" className={fieldClass(!draftCheckIn)}>
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted">Check-in</span>
          <span className={`mt-0.5 block text-xs font-semibold sm:text-sm ${startDay ? 'text-navy' : 'text-muted'}`}>
            {startDay ? longDate(startDay) : 'Select check-in date'}
          </span>
        </button>
        <button type="button" onClick={editCheckOut} aria-label="Change check-out date" className={fieldClass(Boolean(draftCheckIn))}>
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted">Check-out</span>
          <span className={`mt-0.5 block text-xs font-semibold sm:text-sm ${endDay ? 'text-navy' : 'text-muted'}`}>
            {endDay ? longDate(endDay) : 'Select check-out date'}
          </span>
        </button>
      </div>
      <div className="px-3 pt-3 sm:px-4">
        <p className="m-0 text-xs text-muted">
          {draftCheckIn ? 'Now choose your departure date.' : 'Choose your arrival date first.'}
        </p>
        {rangeError && (
          <p role="alert" className="m-0 mt-2 rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-xs text-danger">
            {rangeError}
          </p>
        )}
      </div>
      <Calendar
        mode="range"
        selected={selected}
        onSelect={(_range, triggerDate) => {
          if (triggerDate) choose(triggerDate);
        }}
        month={toDate(month)}
        onMonthChange={(value) => setMonth(monthStart(isoDate(value)))}
        startMonth={toDate(monthStart(today))}
        endMonth={toDate(addDays(monthStart(today), 365))}
        showOutsideDays={false}
        disabled={isDisabled}
        modifiers={{
          past: is('past'),
          available: is('available'),
          booked: is('booked'),
          unavailable: is('unavailable'),
          checkIn: (value: Date) => Boolean(startDay) && isoDate(value) === startDay,
          checkOut: (value: Date) => Boolean(endDay) && isoDate(value) === endDay,
          inRange: (value: Date) => Boolean(startDay && endDay) && isoDate(value) > startDay && isoDate(value) < endDay,
        }}
        modifiersClassNames={{
          past: '[&>button]:bg-[#efede9] [&>button]:text-[#9a948a]',
          available: '[&>button]:bg-[#e3f1e7] [&>button]:text-[#1f5a37]',
          booked: '[&>button]:bg-[#f8e3e0] [&>button]:text-[#93362d]',
          unavailable: '[&>button]:bg-[#f8e3e0] [&>button]:text-[#93362d]',
          checkIn: '[&>button]:!bg-[#1E2D4A] [&>button]:!text-white [&>button]:font-semibold',
          checkOut: '[&>button]:!bg-[#1E2D4A] [&>button]:!text-white [&>button]:font-semibold',
          inRange: '[&>button]:!bg-[#e8edf5] [&>button]:!text-[#1e2d4a]',
        }}
        labels={{
          labelDayButton: (value, modifiers) => {
            const date = isoDate(value);
            const parts = [dateLabel(date)];
            if (modifiers.checkIn) parts.push('Selected check-in');
            else if (modifiers.checkOut) parts.push('Selected check-out');
            else if (modifiers.inRange) parts.push('Within selected stay');
            if (modifiers.past) parts.push(statusLabel.past);
            else if (ownNights.has(date)) parts.push('you already have a stay this night');
            else if (modifiers.booked) parts.push(statusLabel.booked);
            else if (modifiers.unavailable) parts.push(statusLabel.unavailable);
            else if (modifiers.available) parts.push(statusLabel.available);
            return parts.join(', ');
          },
        }}
        className="mx-auto w-fit p-3 sm:p-4"
        classNames={{
          weekday: 'w-10 text-center text-xs font-semibold text-muted sm:w-11',
          day: 'relative h-10 w-10 p-0 text-center sm:h-11 sm:w-11',
          day_button:
            'relative z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg border-0 bg-transparent p-0 text-sm font-medium text-navy transition hover:ring-2 hover:ring-navy/45 focus-visible:outline-2 focus-visible:outline-navy disabled:cursor-not-allowed sm:h-10 sm:w-10',
          selected: '',
          disabled: '',
          today: '[&>button]:ring-2 [&>button]:ring-gold',
        }}
        footer={
          <p className="sr-only" aria-live="polite">
            {invalidated
              ? 'Your selected dates include an unavailable day. Choose your arrival date first.'
              : draftCheckIn
                ? `Check-in ${dateLabel(draftCheckIn)} selected. Now choose your departure date.`
                : startDay && endDay
                  ? `Check-in ${dateLabel(startDay)}, check-out ${dateLabel(endDay)}, ${stayNights} ${stayNights === 1 ? 'night' : 'nights'}.`
                  : 'Choose your arrival date first.'}
          </p>
        }
      />
      <div className="space-y-2 border-t border-border-soft px-4 py-3 text-xs text-muted">
        {query.error && <p className="m-0 text-danger">{query.error}</p>}
        {query.loading && !query.data && <p className="m-0">Loading availability…</p>}
        <p className="m-0">Check-out can fall on a booked date: the room is turned over that same day.</p>
      </div>
    </section>
  );
}
