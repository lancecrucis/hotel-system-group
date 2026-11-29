import { useState } from 'react';
import { format } from 'date-fns';
import { CalendarRange, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';

export type StayRange = {
  checkIn?: Date;
  checkOut?: Date;
};

type Props = {
  value: StayRange;
  onChange: (value: StayRange) => void;
  disabledBefore?: Date;
  /** Close only when both ends are set (hotel style) */
  closeWhenComplete?: boolean;
  className?: string;
  tone?: 'light' | 'navy';
};

/**
 * One calendar for check-in and check-out (Booking/Airbnb style).
 * Replaces two separate single-date popovers.
 */
export function StayRangePicker({
  value,
  onChange,
  disabledBefore,
  closeWhenComplete = true,
  className,
  tone = 'light',
}: Props) {
  const [open, setOpen] = useState(false);
  const todayStart = disabledBefore ?? new Date(new Date().setHours(0, 0, 0, 0));

  function handleSelect(range: { from?: Date; to?: Date } | undefined) {
    const next: StayRange = {
      checkIn: range?.from,
      checkOut: range?.to,
    };
    onChange(next);
    if (closeWhenComplete && next.checkIn && next.checkOut) {
      setOpen(false);
    }
  }

  const fieldClass = cn(
    'flex min-h-[64px] w-full flex-col items-start justify-center gap-1 rounded-xl border px-4 text-left transition',
    tone === 'navy'
      ? 'border-white/15 bg-white hover:border-navy/30'
      : 'border-border/80 bg-white hover:border-navy/30',
    className,
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={fieldClass} aria-label="Choose check-in and check-out dates">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <CalendarRange size={13} /> Dates
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-navy">
            {value.checkIn ? format(value.checkIn, 'MMM d') : 'Add dates'}
            <span className="text-muted">→</span>
            {value.checkOut ? format(value.checkOut, 'MMM d') : 'Add dates'}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="z-[100] w-auto p-0" align="start">
        <div className="flex items-center justify-between gap-3 border-b border-border-soft px-4 py-3">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
            <CalendarDays size={13} /> Select your stay
          </span>
          {(value.checkIn || value.checkOut) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => onChange({ checkIn: undefined, checkOut: undefined })}
            >
              Clear
            </Button>
          )}
        </div>
        <Calendar
          mode="range"
          defaultMonth={value.checkIn ?? todayStart}
          selected={{ from: value.checkIn, to: value.checkOut }}
          onSelect={handleSelect}
          numberOfMonths={2}
          disabled={(date) => date < todayStart}
          className="p-2"
          classNames={{
            months: 'flex flex-col sm:flex-row gap-2',
            day: 'relative h-9 w-9 p-0 text-center',
            day_button:
              'relative z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg border-0 bg-transparent p-0 text-sm font-normal text-navy transition hover:bg-cream disabled:opacity-40',
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft px-4 py-3 text-xs text-muted">
          <span>
            {value.checkIn && value.checkOut
              ? 'Dates look good. Search when ready.'
              : 'Pick check-in first, then check-out.'}
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
