import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  Clock,
  Contact,
  LoaderCircle,
  Timer,
  UsersRound,
} from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { Settings, Reservation } from '../../../types/models';
import { tableDisplayLabel } from '../../../types/models';
import { ErrorBox } from '../../../components/ui/common';
import { ContactFields } from '../../hotel-reservations/components/ContactFields';
import { day } from '../../../utils/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format } from 'date-fns';

function toDate(value: string) {
  return value ? new Date(`${value}T12:00:00`) : undefined;
}

function toISO(date: Date | undefined) {
  return date ? format(date, 'yyyy-MM-dd') : '';
}

interface SlotTable {
  id: string;
  name: string;
  capacity: number;
  available: boolean;
  table_number?: string;
  location_category?: string;
  location_label?: string;
  display_label?: string;
}
interface Slot {
  start_time: string;
  end_time: string;
  available: boolean;
  available_seats?: number;
  max_party_size?: number;
  tables: SlotTable[];
}

function displayTime(time: string) {
  const [hourText, minute] = time.slice(0, 5).split(':');
  const hour = Number(hourText);
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minute} ${period}`;
}

function toMinutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** Start times every 30 minutes where a full reservation still fits before closing. */
function startTimes(opening: string, closing: string, duration: number) {
  const toTime = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
  const lastStart = toMinutes(closing) - duration;
  const options: string[] = [];
  for (let value = toMinutes(opening); value <= lastStart; value += 30) options.push(toTime(value));
  return options;
}

const WHEEL_ITEM = 38;
const WHEEL_HEIGHT = WHEEL_ITEM * 5;
const WHEEL_PAD = (WHEEL_HEIGHT - WHEEL_ITEM) / 2;

const WHEEL_HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const WHEEL_MINUTES = [0, 30];
const WHEEL_PERIODS = ['AM', 'PM'] as const;

function toClock(hour12: number, minute: number, period: 'AM' | 'PM') {
  const hour = (hour12 % 12) + (period === 'PM' ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function WheelColumn({
  items,
  selected,
  isEnabled,
  onPick,
  scrollRef,
  width,
  loop = true,
}: {
  items: (string | number)[];
  selected: number;
  isEnabled: (index: number) => boolean;
  onPick: (index: number) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  width?: string;
  loop?: boolean;
}) {
  const settle = useRef<number | null>(null);
  const laps = loop ? Math.max(3, Math.ceil(13 / items.length)) : 1;
  const rows = useMemo<{ item: string | number; index: number; block: number; key: string }[]>(() => {
    const out: { item: string | number; index: number; block: number; key: string }[] = [];
    for (let lap = 0; lap < laps; lap++) {
      items.forEach((item, index) => out.push({ item, index, block: lap * items.length + index, key: `${lap}-${index}-${item}` }));
    }
    return out;
  }, [items, laps]);
  const middle = loop ? Math.floor(laps / 2) * items.length : 0;
  const centerBlock = middle + selected;

  const scrollTo = (rowBlock: number, instant: boolean) => {
    const el = scrollRef.current;
    if (!el) return;
    const top = rowBlock * WHEEL_ITEM;
    if (instant) el.scrollTop = top;
    else el.scrollTo({ top, behavior: 'smooth' });
  };

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const target = (middle + selected) * WHEEL_ITEM;
    if (Math.abs(el.scrollTop - target) > 1) el.scrollTop = target;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  useEffect(() => () => {
    if (settle.current !== null) window.clearTimeout(settle.current);
  }, []);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    if (settle.current !== null) window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const block = Math.round(el.scrollTop / WHEEL_ITEM);
      const row = rows[Math.min(rows.length - 1, Math.max(0, block))];
      if (!row) return;
      if (!isEnabled(row.index)) {
        scrollTo(middle + selected, true);
        return;
      }
      if (row.index !== selected) onPick(row.index);
    }, 90);
  }

  return (
    <div
      className={`snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${width ?? 'flex-1'}`}
      ref={scrollRef}
      onScroll={handleScroll}
      style={{
        height: WHEEL_HEIGHT,
        paddingTop: WHEEL_PAD,
        paddingBottom: WHEEL_PAD,
        maskImage: 'linear-gradient(to bottom, transparent 0%, #000 22%, #000 78%, transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, #000 22%, #000 78%, transparent 100%)',
      }}
    >
      {rows.map((row: { item: string | number; index: number; block: number; key: string }) => {
        const enabled = isEnabled(row.index);
        const active = row.block === centerBlock;
        return (
          <button
            key={row.key}
            type="button"
            tabIndex={-1}
            disabled={!enabled}
            onClick={() => onPick(row.index)}
            className={`flex w-full snap-center items-center justify-center border-0 bg-transparent font-sans text-sm tabular-nums transition-colors ${
              active
                ? 'font-semibold text-[#3a1503]'
                : enabled
                  ? 'text-[#8a6b53] hover:text-[#1e2d4a]'
                  : 'cursor-not-allowed text-[#d6c6b2]'
            }`}
            style={{ height: WHEEL_ITEM }}
          >
            {row.item}
          </button>
        );
      })}
    </div>
  );
}

function TimeWheel({
  value,
  options,
  disabled,
  unavailable,
  onChange,
}: {
  value: string;
  options: string[];
  disabled?: boolean;
  unavailable?: boolean;
  onChange: (time: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const hourRef = useRef<HTMLDivElement>(null);
  const minuteRef = useRef<HTMLDivElement>(null);
  const periodRef = useRef<HTMLDivElement>(null);

  const valid = new Set(options);
  const base = value || options[0] || '08:00';
  const [baseHour, baseMinute] = base.slice(0, 5).split(':').map(Number);
  const hour12 = baseHour % 12 || 12;
  const minute = WHEEL_MINUTES.includes(baseMinute) ? baseMinute : 0;
  const period: 'AM' | 'PM' = baseHour >= 12 ? 'PM' : 'AM';

  const hourIndex = Math.max(0, WHEEL_HOURS.indexOf(hour12));
  const minuteIndex = Math.max(0, WHEEL_MINUTES.indexOf(minute));
  const periodIndex = Math.max(0, WHEEL_PERIODS.indexOf(period));

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function nearestHour(target: number, nextPeriod: 'AM' | 'PM', atMinute: number): number | null {
    const candidates = WHEEL_HOURS.filter((hour) => valid.has(toClock(hour, atMinute, nextPeriod)));
    const pool = candidates.length
      ? candidates
      : WHEEL_HOURS.filter((hour) => WHEEL_MINUTES.some((m) => valid.has(toClock(hour, m, nextPeriod))));
    if (!pool.length) return null;
    const distance = (a: number, b: number) => {
      const diff = Math.abs(a - b) % 12;
      return Math.min(diff, 12 - diff);
    };
    return pool.reduce((best, hour) => (distance(hour, target) < distance(best, target) ? hour : best), pool[0]);
  }

  function pickHour(index: number) {
    const nextHour = WHEEL_HOURS[index];
    if (valid.has(toClock(nextHour, minute, period))) {
      onChange(toClock(nextHour, minute, period));
      return;
    }
    // Same clock reading in the other half of the day, if that is bookable.
    const flipped: 'AM' | 'PM' = period === 'AM' ? 'PM' : 'AM';
    if (valid.has(toClock(nextHour, minute, flipped))) {
      onChange(toClock(nextHour, minute, flipped));
      return;
    }
    // Otherwise keep the hour and take its first bookable minute/period.
    const fallback = WHEEL_PERIODS.flatMap((p) => WHEEL_MINUTES.map((m) => ({ m, p }))).find(({ m, p }) =>
      valid.has(toClock(nextHour, m, p)),
    );
    if (fallback) onChange(toClock(nextHour, fallback.m, fallback.p));
  }

  function pickMinute(index: number) {
    const nextMinute = WHEEL_MINUTES[index];
    if (valid.has(toClock(hour12, nextMinute, period))) {
      onChange(toClock(hour12, nextMinute, period));
      return;
    }
    // That half-hour does not exist at this hour: step back to the nearest hour that has it.
    const snapped = nearestHour(hour12, period, nextMinute);
    if (snapped !== null) onChange(toClock(snapped, nextMinute, period));
  }

  function pickPeriod(index: number) {
    const nextPeriod = WHEEL_PERIODS[index];
    if (valid.has(toClock(hour12, minute, nextPeriod))) {
      onChange(toClock(hour12, minute, nextPeriod));
      return;
    }
    const snapped = nearestHour(hour12, nextPeriod, minute);
    if (snapped !== null) onChange(toClock(snapped, minute, nextPeriod));
  }

  const fieldClass = `flex !min-h-[44px] w-full items-center justify-between gap-2 !rounded-lg !border !px-4 !py-2 !font-sans !text-sm text-left focus:!outline-none focus:!ring-2 disabled:cursor-not-allowed ${
    unavailable
      ? '!border-[#b42318] !bg-[#fff1f0] !text-[#8f1d14] focus:!border-[#b42318] focus:!ring-[#b42318]/20'
      : '!border-[#d4c4b0] !bg-transparent !text-[#1e2d4a] focus:!border-[#1e2d4a] focus:!ring-[#1e2d4a]/20'
  }`;

  return (
    <div className="relative" ref={rootRef}>
      <button
        className={fieldClass}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={unavailable}
        aria-describedby={unavailable ? 'dining-time-error' : 'dining-time-help'}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={value ? undefined : 'text-[#5a6578]'}>{value ? displayTime(value) : 'Choose a time'}</span>
        <ChevronDown
          aria-hidden="true"
          size={16}
          className={`shrink-0 text-[#5a6578] transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && !disabled && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 overflow-hidden rounded-lg border border-[#d4c4b0] bg-[#ffffff] shadow-[0_10px_24px_rgba(84,34,14,0.18)]">
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-2 right-2 top-1/2 -translate-y-1/2 rounded-[6px] border border-[#d4c4b0] bg-[#f2e4d0]"
              style={{ height: WHEEL_ITEM }}
            />
            <div className="relative flex items-center justify-center px-4">
              <WheelColumn
                items={WHEEL_HOURS}
                selected={hourIndex}
                isEnabled={(index) =>
                  WHEEL_MINUTES.some((m) => WHEEL_PERIODS.some((p) => valid.has(toClock(WHEEL_HOURS[index], m, p))))
                }
                onPick={pickHour}
                scrollRef={hourRef}
                width="w-[52px] shrink-0"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none w-3 shrink-0 text-center font-sans text-sm font-semibold text-[#3a1503]"
              >
                :
              </span>
              <WheelColumn
                items={WHEEL_MINUTES.map((m) => String(m).padStart(2, '0'))}
                selected={minuteIndex}
                isEnabled={() => true}
                onPick={pickMinute}
                scrollRef={minuteRef}
                width="w-[52px] shrink-0"
                loop={false}
              />
              <WheelColumn
                items={[...WHEEL_PERIODS]}
                selected={periodIndex}
                isEnabled={() => true}
                onPick={pickPeriod}
                scrollRef={periodRef}
                width="w-[56px] shrink-0"
                loop={false}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function Dining() {
  const [date, setDate] = useState(day(1));
  const [guests, setGuests] = useState('2');
  const [time, setTime] = useState('');
  const [tableId, setTableId] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [searched, setSearched] = useState(false);
  const [availability, setAvailability] = useState<{ slots: Slot[]; settings: Settings } | null>(null);
  const { user } = useAuth();
  const navigate = useNavigate();
  const restaurantSettings = useQuery<{ settings: Settings }>('/restaurant/settings');
  const settings = restaurantSettings.data?.settings;
  const duration = Number(settings?.reservation_duration_minutes ?? 120);
  const maxGuests = settings?.max_guest_per_booking ?? 10;
  const timeOptions = useMemo(() => {
    if (!settings) return [];
    const options = startTimes(settings.opening_time, settings.closing_time, duration);
    if (date !== day()) return options;
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return options.filter((option) => toMinutes(option) > nowMinutes);
  }, [settings, duration, date]);
  const slot = availability?.slots.find((item) => item.start_time === time);
  const guestCount = Number(guests) || 0;
  const freeTables = slot?.available
    ? slot.tables.filter((table) => table.available && table.capacity >= guestCount)
    : [];
  const selectedTable = freeTables.find((table) => table.id === tableId) ?? null;

  function clearAvailability() {
    setAvailability(null);
    setSearched(false);
    setSearchError('');
    setError('');
    setTableId('');
  }

  async function checkAvailability() {
    setChecking(true);
    setAvailability(null);
    setSearched(false);
    setSearchError('');
    setError('');
    setTableId('');
    try {
      const params = new URLSearchParams({ date, guests, time });
      const result = await api<{ slots: Slot[]; settings: Settings }>(`/restaurant/availability?${params}`);
      setAvailability(result);
      setSearched(true);
    } catch (e) {
      setAvailability(null);
      setSearched(true);
      setSearchError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }

  async function book(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedTable) {
      setError('Select an available table.');
      return;
    }
    const contact = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      const { reservation } = await api<{ reservation: Reservation }>(
        '/restaurant/reservations',
        send('POST', {
          ...contact,
          reservation_date: date,
          start_time: time,
          guest_count: guestCount,
          table_id: selectedTable.id,
        }),
      );
      navigate(`/reservations/${reservation.id}`);
    } catch (e) {
      setError((e as Error).message);
      clearAvailability();
      setTime('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-[calc(100vh-160px)] bg-cream">
      <div className="mx-auto max-w-[820px] overflow-hidden rounded-3xl border border-border-soft bg-surface">
        <div className="h-[200px] overflow-hidden max-[500px]:h-[140px]">
          <img className="block h-full w-full object-cover object-[center_53%]" src="/images/dining-food.jpg" alt="Plated dish being served in the restaurant" />
        </div>
        <div className="p-8 max-[500px]:p-5">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="section-label">Restaurant</p>
              <h1 className="mt-2 text-4xl leading-tight text-navy max-[640px]:text-3xl">Reserve a table</h1>
              <p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted">
                {settings && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={14} className="text-gold" /> Open {displayTime(settings.opening_time)} – {displayTime(settings.closing_time)}
                  </span>
                )}
                {settings && (
                  <span className="inline-flex items-center gap-1.5">
                    <Timer size={14} className="text-gold" /> {duration}-minute reservations
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5"><BadgeCheck size={14} className="text-gold" /> Instant confirmation</span>
              </p>
            </div>
            <Badge variant="gold">Walk-ins welcome</Badge>
          </div>

          <Card className="p-0">
            <CardContent className="p-6">
              <div className="grid grid-cols-3 gap-4 max-[700px]:grid-cols-2 max-[500px]:grid-cols-1">
                <div className="flex flex-col gap-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                    <CalendarDays size={13} /> Dining date
                  </Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border bg-white px-3.5 py-2 text-left text-sm text-navy transition hover:border-navy/30"
                        disabled={busy || checking}
                      >
                        <span>{date ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'Pick a date'}</span>
                        <CalendarDays size={16} className="text-muted" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={toDate(date)}
                        onSelect={(selected) => {
                          if (!selected) return;
                          setDate(toISO(selected));
                          clearAvailability();
                        }}
                        disabled={(d) => d < new Date(new Date().setHours(0, 0, 0, 0))}
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                    <UsersRound size={13} /> Guests
                  </Label>
                  <Input
                    type="number"
                    required
                    min={1}
                    max={maxGuests}
                    value={guests}
                    disabled={busy || checking}
                    onChange={(e) => {
                      const next = e.target.value;
                      const capped = Number(next) > maxGuests ? String(maxGuests) : next;
                      setGuests(capped);
                      clearAvailability();
                    }}
                  />
                  <span className="text-xs text-muted">{maxGuests} guests max</span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                    <Timer size={13} /> Preferred time
                  </Label>
                  <TimeWheel
                    value={time}
                    options={timeOptions}
                    disabled={busy || checking || restaurantSettings.loading || !settings}
                    onChange={(next) => {
                      setTime(next);
                      clearAvailability();
                    }}
                  />
                  <span className="text-xs text-muted">Every 30 minutes during opening hours.</span>
                </div>
              </div>
              {restaurantSettings.error && <ErrorBox message={restaurantSettings.error} />}

              <Button
                type="button"
                className="mt-6 w-full bg-gold text-white hover:bg-gold-hover"
                onClick={() => void checkAvailability()}
                disabled={checking || busy || restaurantSettings.loading || !date || !guests || !time}
              >
                {checking ? <LoaderCircle className="animate-spin" size={16} /> : <CalendarClock size={16} />}
                Find a table
              </Button>

              {searchError && <ErrorBox message={searchError} />}
              {searched && availability && freeTables.length > 0 && slot && (
                <div className="mt-5 rounded-xl border border-success/30 bg-success-bg p-4" role="status" aria-live="polite">
                  <p className="m-0 flex items-center gap-2 text-sm font-semibold text-success">
                    <BadgeCheck size={16} /> {freeTables.length} {freeTables.length === 1 ? 'table is' : 'tables are'} available
                  </p>
                  <p className="mb-0 mt-1 text-sm text-muted">
                    {guestCount} {guestCount === 1 ? 'guest' : 'guests'} on {new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} at {displayTime(time)} – {displayTime(slot.end_time)}. Choose a table.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 max-[500px]:grid-cols-1" role="radiogroup" aria-label="Available tables">
                    {freeTables.map((table) => {
                      const selected = tableId === table.id;
                      return (
                        <label
                          key={table.id}
                          className={`cursor-pointer rounded-lg border px-3 py-2.5 transition ${selected ? 'border-navy bg-white shadow-[inset_0_0_0_1px_#1e2d4a]' : 'border-border bg-white hover:border-navy/30'}`}
                        >
                          <input
                            className="sr-only"
                            type="radio"
                            name="selected-table"
                            value={table.id}
                            checked={selected}
                            disabled={busy || checking}
                            onChange={() => setTableId(table.id)}
                          />
                          <span className="flex items-center justify-between gap-2">
                            <span>
                              <strong className="block text-sm text-navy">{table.display_label || tableDisplayLabel(table)}</strong>
                              <span className="mt-0.5 block text-xs text-muted">Seats {table.capacity}</span>
                            </span>
                            {selected && <BadgeCheck size={16} className="text-success" />}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              {searched && availability && freeTables.length === 0 && (
                <div className="mt-5 rounded-xl border border-danger/30 bg-danger-bg p-4 text-sm text-danger" role="alert" aria-live="polite">
                  {slot
                    ? `No table is available for ${guestCount} ${guestCount === 1 ? 'guest' : 'guests'} at ${displayTime(time)}${
                        slot.max_party_size != null && slot.max_party_size > 0 && slot.max_party_size < guestCount
                          ? ` (largest table free then seats ${slot.max_party_size})`
                          : ''
                      }. Try another time.`
                    : 'That time cannot be booked right now. Choose another time.'}
                </div>
              )}
              <ErrorBox message={error} />

              {user && selectedTable ? (
                <>
                  <div className="my-7 border-t border-border-soft" />
                  <h2 className="mb-4 flex items-center gap-2 text-2xl font-semibold text-navy">
                    <Contact size={20} className="text-gold" /> Your details
                  </h2>
                  <form onSubmit={book}>
                    <div className="grid grid-cols-2 gap-4 max-[500px]:grid-cols-1">
                      <ContactFields />
                    </div>
                    <p className="mb-0 mt-4 rounded-lg border border-border-soft bg-cream px-4 py-3 text-sm text-navy">
                      {selectedTable.display_label || tableDisplayLabel(selectedTable)} · {guestCount} {guestCount === 1 ? 'guest' : 'guests'} · {displayTime(time)} – {displayTime(slot!.end_time)}
                    </p>
                    <div className="mt-4 flex flex-col items-stretch gap-3">
                      <span className="text-xs text-muted">Your table is confirmed as soon as you reserve. Pay at the restaurant when you arrive.</span>
                      <Button type="submit" className="w-full bg-gold text-white hover:bg-gold-hover" disabled={busy}>
                        {busy ? 'Booking your table…' : 'Reserve table'}
                      </Button>
                    </div>
                  </form>
                </>
              ) : user && freeTables.length > 0 && !selectedTable ? (
                <p className="mb-0 mt-4 text-sm text-muted">Select a table to continue.</p>
              ) : !user && freeTables.length > 0 ? (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                  <Link className="btn-navy no-underline" to="/login" state={{ from: '/dining' }}>
                    Sign in to reserve
                  </Link>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
