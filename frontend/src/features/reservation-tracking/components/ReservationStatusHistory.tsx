import type { ComponentType } from 'react';
import {
  CalendarCheck,
  CircleCheckBig,
  LayoutList,
  Star,
  Timer,
  XCircle,
} from 'lucide-react';
import type { Reservation } from '../../../types/models';
import { cn } from '@/lib/utils';

export type HistoryStageId = 'all' | 'booked' | 'progress' | 'completed' | 'cancelled';

type Stage = {
  id: HistoryStageId;
  label: string;
  hint: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  statuses: string[] | null;
};

const stages: Stage[] = [
  {
    id: 'all',
    label: 'All',
    hint: 'Everything',
    icon: LayoutList,
    statuses: null,
  },
  {
    id: 'booked',
    label: 'Booked',
    hint: 'Waiting to start',
    icon: CalendarCheck,
    statuses: ['pending', 'confirmed'],
  },
  {
    id: 'progress',
    label: 'In progress',
    hint: 'Checked in or dining',
    icon: Timer,
    statuses: ['checked_in', 'arrived', 'seated'],
  },
  {
    id: 'completed',
    label: 'Completed',
    hint: 'Finished · ready to rate',
    icon: CircleCheckBig,
    statuses: ['completed', 'checked_out'],
  },
  {
    id: 'cancelled',
    label: 'Cancelled',
    hint: 'Called off or expired',
    icon: XCircle,
    statuses: ['cancelled', 'expired', 'no_show'],
  },
];

export function filterByStage(reservations: Reservation[], stage: HistoryStageId): Reservation[] {
  const config = stages.find((s) => s.id === stage);
  if (!config?.statuses) return reservations;
  return reservations.filter((r) => config.statuses!.includes(r.status));
}

export function countByStage(reservations: Reservation[], stage: HistoryStageId): number {
  return filterByStage(reservations, stage).length;
}

type Props = {
  reservations: Reservation[];
  active: HistoryStageId;
  onChange: (stage: HistoryStageId) => void;
};

export function ReservationStatusHistory({ reservations, active, onChange }: Props) {
  return (
    <div className="rounded-2xl border border-border-soft bg-white p-3 shadow-sm">
      <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted">
        History
      </p>
      <div className="grid grid-cols-5 gap-2 max-[720px]:grid-cols-3 max-[420px]:grid-cols-2" role="tablist" aria-label="Reservation history filters">
        {stages.map((stage) => {
          const count = countByStage(reservations, stage.id);
          const selected = active === stage.id;
          const Icon = stage.icon;
          return (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(stage.id)}
              className={cn(
                'flex min-h-[92px] flex-col items-start justify-between rounded-xl border p-3 text-left transition',
                selected
                  ? 'border-navy bg-navy text-white shadow-md'
                  : 'border-border-soft bg-surface text-navy hover:border-gold/60 hover:bg-cream',
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span
                  className={cn(
                    'grid h-9 w-9 place-items-center rounded-lg',
                    selected ? 'bg-gold text-white' : 'bg-white text-gold',
                  )}
                >
                  <Icon size={17} />
                </span>
                <span
                  className={cn(
                    'inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold',
                    selected ? 'bg-white/20 text-white' : 'bg-navy/10 text-navy',
                  )}
                >
                  {count}
                </span>
              </div>
              <div className="mt-2 w-full">
                <span className={cn('block text-sm font-semibold leading-tight', selected ? 'text-white' : 'text-navy')}>
                  {stage.id === 'completed' && count > 0 ? (
                    <span className="inline-flex items-center gap-1">
                      <Star size={12} className="fill-gold text-gold" />
                      {stage.label}
                    </span>
                  ) : (
                    stage.label
                  )}
                </span>
                <span className={cn('mt-0.5 block text-[11px] leading-snug', selected ? 'text-cream/80' : 'text-muted')}>
                  {stage.hint}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
