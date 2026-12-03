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
  RefreshCw,
  Timer,
  UsersRound,
  UtensilsCrossed,
} from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { Settings, Reservation, ServicePeriod } from '../../../types/models';
import { SERVICE_LABELS, tableDisplayLabel } from '../../../types/models';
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
import { cn } from '@/lib/utils';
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
  service_period?: ServicePeriod;
  service_label?: string;
  available: boolean;
  available_seats?: number;
  max_party_size?: number;
  tables: SlotTable[];
}
interface ServicePeriodOption {
  id: ServicePeriod;
  label: string;
  open: string;
  close: string;
}

function displayTime(time: string) {
  const [hourText, minute] = time.slice(0, 5).split(':');
  const hour = Number(hourText);
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minute} ${period}`;
}

function startTimes(opening: string, closing: string) {
  const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const toTime = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
  const lastStart = toMinutes(closing) - 60;
  const options: string[] = [];
  for (let value = toMinutes(opening); value <= lastStart; value += 30) options.push(toTime(value));
  return options;
}

const DEFAULT_SERVICES: ServicePeriodOption[] = [
  { id: 'morning', label: 'Morning', open: '08:00', close: '11:00' },
  { id: 'lunch', label: 'Lunch', open: '11:00', close: '15:00' },
  { id: 'dinner', label: 'Dinner', open: '17:00', close: '22:00' },
];

function serviceStartTimes(service: ServicePeriodOption) {
  return startTimes(service.open, service.close);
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
  const [servicePeriod, setServicePeriod] = useState<ServicePeriod>('dinner');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [searched, setSearched] = useState(false);
  const [availability, setAvailability] = useState<{ slots: Slot[]; settings: Settings } | null>(null);
  const [timeLimit, setTimeLimit] = useState<number | null>(null);
  const { user } = useAuth();
  const navigate = useNavigate();
  const restaurantSettings = useQuery<{ settings: Settings }>('/restaurant/settings');
  const services = DEFAULT_SERVICES;
  const activeService = services.find((service) => service.id === servicePeriod) ?? services[2];
  const serviceOptions = serviceStartTimes(activeService);
  const slot = availability?.slots.find((item) => item.start_time === time);
  const timeUnavailable = searched && Boolean(availability) && !slot?.available;
  const settingsMax = restaurantSettings.data?.settings.max_guest_per_booking ?? 10;
  const slotMax = slot?.max_party_size ?? timeLimit;
  const maxGuests = time ? Math.max(1, slotMax ?? settingsMax) : settingsMax;
  const guestCount = Number(guests) || 0;
  const freeTables = slot?.tables.filter((table) => table.available && table.capacity >= guestCount) ?? [];
  const preferredTables = freeTables.slice(0, 4);

  useEffect(() => {
    if (!date || !time) {
      setTimeLimit(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const result = await api<{ slots: Slot[]; settings: Settings }>(
          `/restaurant/availability?${new URLSearchParams({ date, guests: '1', time })}`,
        );
        if (cancelled) return;
        const match = result.slots.find((item) => item.start_time === time);
        setTimeLimit(match?.max_party_size ?? null);
      } catch {
        if (!cancelled) setTimeLimit(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date, time]);

  useEffect(() => {
    if (slotMax != null && guestCount > slotMax) {
      setGuests(String(Math.max(1, slotMax)));
    }
  }, [slotMax, guestCount]);

  function clearAvailability() {
    setAvailability(null);
    setSearched(false);
    setSearchError('');
    setError('');
  }

  async function checkAvailability() {
    setChecking(true);
    setAvailability(null);
    setSearched(false);
    setSearchError('');
    setError('');
    try {
      const params = new URLSearchParams({ date, guests, time, service_period: servicePeriod });
      const result = await api<{ slots: Slot[]; settings: Settings }>(`/restaurant/availability?${params}`);
      setAvailability(result);
      setSearched(true);
      const match = result.slots.find((item) => item.start_time === time);
      setTimeLimit(match?.max_party_size ?? null);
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
    if (!slot?.available || !date || !guests) {
      setError('No tables are available for this date, time, and party size.');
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
          start_time: slot.start_time,
          guest_count: Number(guests),
          service_period: slot.service_period ?? servicePeriod,
        }),
      );
      navigate(`/reservations/${reservation.id}`);
    } catch (e) {
      setError((e as Error).message);
      setAvailability(null);
      setSearched(false);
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
                <span className="inline-flex items-center gap-1.5"><Clock size={14} className="text-gold" /> 1-hour dining</span>
                <span className="inline-flex items-center gap-1.5"><RefreshCw size={14} className="text-gold" /> 30-minute table reset</span>
                <span className="inline-flex items-center gap-1.5"><UtensilsCrossed size={14} className="text-gold" /> Instant confirmation</span>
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
                      const capped = maxGuests != null && Number(next) > maxGuests ? String(maxGuests) : next;
                      setGuests(capped);
                      clearAvailability();
                    }}
                  />
                  <span className="text-xs text-muted">
                    {time && slotMax != null
                      ? slotMax > 0
                        ? `Max ${slotMax} at ${displayTime(time)}`
                        : `No larger parties at ${displayTime(time)}`
                      : `${settingsMax} max · drops for busy times`}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5 max-[700px]:col-span-full">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                    <UtensilsCrossed size={13} /> Service
                  </Label>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Meal service">
                    {services.map((service) => {
                      const selected = servicePeriod === service.id;
                      return (
                        <button
                          key={service.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`rounded-lg border px-2 py-2.5 text-center transition ${selected ? 'border-navy bg-navy text-white' : 'border-border bg-white text-navy hover:border-navy/30'}`}
                          disabled={busy || checking}
                          onClick={() => {
                            setServicePeriod(service.id);
                            setTime('');
                            clearAvailability();
                          }}
                        >
                          <strong className="block text-sm">{service.label}</strong>
                          <span className={`mt-0.5 block text-[11px] ${selected ? 'text-white/75' : 'text-muted'}`}>
                            {displayTime(service.open)} – {displayTime(service.close)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs text-muted">{SERVICE_LABELS[servicePeriod]} seating · 1-hour dining</span>
                </div>

                <div className="flex flex-col gap-1.5 max-[700px]:col-span-full">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                    <Timer size={13} /> Preferred time
                  </Label>
                  <TimeWheel
                    value={time}
                    options={serviceOptions}
                    unavailable={timeUnavailable}
                    disabled={busy || checking || restaurantSettings.loading || !restaurantSettings.data}
                    onChange={(next) => {
                      setTime(next);
                      clearAvailability();
                    }}
                  />
                  <span className={cn('text-xs', timeUnavailable ? 'font-medium text-danger' : 'text-muted')}>
                    {timeUnavailable
                      ? `Fully booked at ${displayTime(time)}. Choose another time.`
                      : `${activeService.label} times every 30 minutes.`}
                  </span>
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
                Show available times
              </Button>

              {searchError && <ErrorBox message={searchError} />}
              {searched && availability && slot?.available && (
                <div className="mt-5 rounded-xl border border-success/30 bg-success-bg p-4" role="status" aria-live="polite">
                  <p className="m-0 flex items-center gap-2 text-sm font-semibold text-success">
                    <BadgeCheck size={16} /> A table is available
                  </p>
                  <p className="mb-0 mt-1 text-sm text-muted">
                    {freeTables.length} suitable tables for {guestCount} {guestCount === 1 ? 'guest' : 'guests'} on {new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} at {displayTime(time)} ({slot.service_label ?? SERVICE_LABELS[servicePeriod]} service). Dining ends at {displayTime(slot.end_time)}.
                  </p>
                  {preferredTables.length > 0 && (
                    <ul className="mb-0 mt-3 flex flex-wrap gap-2 p-0" aria-label="Sample available tables">
                      {preferredTables.map((table) => (
                        <li
                          key={table.id}
                          className="rounded-full border border-success/40 bg-white px-3 py-1 text-xs font-medium text-navy"
                        >
                          {table.display_label || tableDisplayLabel(table)} · seats {table.capacity}
                        </li>
                      ))}
                      {freeTables.length > preferredTables.length && (
                        <li className="rounded-full border border-border bg-white px-3 py-1 text-xs text-muted">
                          +{freeTables.length - preferredTables.length} more
                        </li>
                      )}
                    </ul>
                  )}
                </div>
              )}
              {searched && availability && !slot?.available && (
                <div className="mt-5 rounded-xl border border-danger/30 bg-danger-bg p-4 text-sm text-danger" role="alert" aria-live="polite">
                  {slot
                    ? `No table for ${guestCount} at ${displayTime(time)}. Choose another ${SERVICE_LABELS[servicePeriod].toLowerCase()} time and check again.`
                    : 'That time is not available for this service. Choose a time inside the selected morning, lunch, or dinner window.'}
                </div>
              )}
              <ErrorBox message={error} />

              {user && slot?.available ? (
                <>
                  <div className="my-7 border-t border-border-soft" />
                  <h2 className="mb-4 flex items-center gap-2 text-2xl font-semibold text-navy">
                    <Contact size={20} className="text-gold" /> Contact details
                  </h2>
                  <form onSubmit={book}>
                    <div className="grid grid-cols-2 gap-4 max-[500px]:grid-cols-1">
                      <ContactFields />
                    </div>
                    <div className="mt-6 flex flex-col items-stretch gap-3">
                      <span className="text-xs text-muted">Your table is confirmed as soon as you reserve. Pay at the restaurant when you arrive.</span>
                      <Button type="submit" className="w-full bg-gold text-white hover:bg-gold-hover" disabled={busy || !slot?.available || !date || !guests}>
                        {busy ? 'Booking your table…' : 'Reserve table'}
                      </Button>
                    </div>
                  </form>
                </>
              ) : !user && slot?.available ? (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                  <Link className="btn-navy no-underline" to="/login" state={{ from: '/dining' }}>
                    Sign in to reserve
                  </Link>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="mt-5 p-6">
            <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold text-navy">
              <Clock size={18} className="text-gold" /> Service windows
            </h2>
            <p className="mb-4 text-sm text-muted">Each seating lasts 1 hour. Tables reset for 30 minutes between bookings.</p>
            <div className="grid grid-cols-3 gap-3 max-[500px]:grid-cols-1">
              {services.map((service) => (
                <div key={service.id} className="rounded-xl border border-border-soft bg-cream px-4 py-3 text-center">
                  <div className="text-sm font-semibold text-navy">{service.label}</div>
                  <div className="mt-0.5 text-sm text-muted">{displayTime(service.open)} – {displayTime(service.close)}</div>
                </div>
              ))}
            </div>
            <p className="mb-0 mt-3 text-xs text-muted">Kitchen is closed between lunch and dinner (3:00 PM – 5:00 PM).</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
