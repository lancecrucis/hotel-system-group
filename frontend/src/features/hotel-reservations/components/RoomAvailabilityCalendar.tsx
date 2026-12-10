import { useEffect, useMemo, useState } from 'react';
import { Calendar } from '@/components/ui/calendar';
import { useQuery } from '../../../hooks/useQuery';
import { dateLabel, day, nights } from '../../../utils/format';

type NightStatus = 'available' | 'booked' | 'unavailable';

const MAX_NIGHTS = 30;
/** Fetch the shown month plus enough following days to check any check-out up to 30 nights later. */
const WINDOW_DAYS = 62;

const pad = (value: number) => String(value).padStart(2, '0');
const isoDate = (value: Date) => `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
const toDate = (value: string) => new Date(`${value}T12:00:00`);
const monthStart = (value: string) => `${value.slice(0, 7)}-01`;
function addDays(value: string, amount: number) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

const statusLabel: Record<NightStatus, string> = {
  available: 'available',
  booked: 'fully booked',
  unavailable: 'unavailable',
};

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
  const statusOf = (date: string): NightStatus | undefined => (date < today ? 'unavailable' : statuses.get(date));

  function nightsAvailable(start: string, end: string) {
    for (let night = start; night < end; night = addDays(night, 1)) if (statusOf(night) !== 'available') return false;
    return true;
  }

  function isDisabled(value: Date) {
    const date = isoDate(value);
    if (draftCheckIn && date > draftCheckIn)
      return nights(draftCheckIn, date) > MAX_NIGHTS || !nightsAvailable(draftCheckIn, date);
    // A check-in (or a new check-in replacing the draft) needs its first night free.
    return statusOf(date) !== 'available';
  }

  function choose(value: Date) {
    const date = isoDate(value);
    if (!draftCheckIn || date <= draftCheckIn) {
      setDraftCheckIn(date === draftCheckIn ? null : date);
      return;
    }
    setDraftCheckIn(null);
    onChange(draftCheckIn, date);
  }

  const selected = draftCheckIn
    ? { from: toDate(draftCheckIn), to: undefined }
    : { from: toDate(checkIn), to: toDate(checkOut) };
  const is = (status: NightStatus) => (value: Date) => statusOf(isoDate(value)) === status;
  const stayNights = nights(checkIn, checkOut);

  return (
    <section aria-label="Room availability" className="rounded-xl border border-border-soft bg-white">
      <Calendar
        mode="range"
        selected={selected}
        onDayClick={(value, modifiers) => { if (!modifiers.disabled) choose(value); }}
        month={toDate(month)}
        onMonthChange={(value) => setMonth(monthStart(isoDate(value)))}
        startMonth={toDate(monthStart(today))}
        endMonth={toDate(addDays(monthStart(today), 365))}
        showOutsideDays={false}
        disabled={isDisabled}
        modifiers={{ available: is('available'), booked: is('booked'), unavailable: is('unavailable') }}
        modifiersClassNames={{
          available: '[&>button]:bg-[#e3f1e7] [&>button]:text-[#1f5a37] [&>button]:hover:bg-[#cfe7d7]',
          booked: '[&>button]:bg-[#f8e3e0] [&>button]:text-[#93362d]',
          unavailable: '[&>button]:bg-[#efede9] [&>button]:text-[#9a948a]',
        }}
        labels={{
          labelDayButton: (value, modifiers) => {
            const status = (['available', 'booked', 'unavailable'] as const).find((key) => modifiers[key]);
            const own = ownNights.has(isoDate(value));
            const parts = [dateLabel(isoDate(value)), own ? 'you already have a stay this night' : status && statusLabel[status], modifiers.selected && 'selected'];
            return parts.filter(Boolean).join(', ');
          },
        }}
        className="mx-auto w-fit p-3 sm:p-4"
        classNames={{
          weekday: 'w-10 text-center text-xs font-semibold text-muted sm:w-11',
          day: 'relative h-10 w-10 p-0 text-center sm:h-11 sm:w-11',
          day_button:
            'relative z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg border-0 bg-transparent p-0 text-sm font-medium text-navy transition focus-visible:outline-2 focus-visible:outline-navy disabled:cursor-not-allowed sm:h-10 sm:w-10',
          selected: '[&>button]:!bg-[#1E2D4A] [&>button]:!text-white [&>button]:font-semibold',
          // While choosing check-out, fade dates that would overlap another booking.
          disabled: draftCheckIn ? '[&>button]:opacity-40' : '',
          today: '[&>button]:ring-2 [&>button]:ring-gold',
        }}
        footer={
          <p className="sr-only" aria-live="polite">
            {draftCheckIn ? `Check-in ${dateLabel(draftCheckIn)} selected. Choose a check-out date.` : `Stay ${dateLabel(checkIn)} to ${dateLabel(checkOut)}.`}
          </p>
        }
      />
      <div className="space-y-2 border-t border-border-soft px-4 py-3 text-xs text-muted">
        <p className="m-0 text-sm font-medium text-navy" role="status">
          {draftCheckIn
            ? `Check-in ${dateLabel(draftCheckIn)} · now choose your check-out date`
            : `${dateLabel(checkIn)} – ${dateLabel(checkOut)} · ${stayNights} ${stayNights === 1 ? 'night' : 'nights'}`}
        </p>
        {query.error && <p className="m-0 text-danger">{query.error}</p>}
        {query.loading && !query.data && <p className="m-0">Loading availability…</p>}
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {([
            ['bg-[#e3f1e7] border-[#9ccbab]', 'Available'],
            ['bg-[#f8e3e0] border-[#e2a69e]', 'Booked'],
            ['bg-[#efede9] border-[#d4cfc4]', 'Unavailable'],
            ['bg-[#1E2D4A] border-[#1E2D4A]', 'Selected'],
          ] as const).map(([swatch, text]) => (
            <span key={text} className="inline-flex items-center gap-1.5">
              <i className={`h-3 w-3 rounded border ${swatch}`} aria-hidden="true" />
              {text}
            </span>
          ))}
        </div>
        {ownNights.size > 0 && <p className="m-0">Red dates include nights you already have a stay booked.</p>}
        <p className="m-0">Check-out can fall on a booked date: the room is turned over that same day.</p>
      </div>
    </section>
  );
}

