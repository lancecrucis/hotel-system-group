import type { Reservation } from '../../../types/models';

export type HistoryStageId = 'all' | 'pending' | 'confirmed' | 'upcoming' | 'completed' | 'cancelled';

type Stage = {
  id: HistoryStageId;
  label: string;
  statuses: string[] | null;
};

const stages: Stage[] = [
  { id: 'all', label: 'All', statuses: null },
  { id: 'pending', label: 'Pending', statuses: ['pending'] },
  { id: 'confirmed', label: 'Confirmed', statuses: ['confirmed'] },
  {
    id: 'upcoming',
    label: 'Upcoming',
    statuses: ['pending', 'confirmed', 'checked_in', 'arrived', 'seated'],
  },
  { id: 'completed', label: 'Completed', statuses: ['completed', 'checked_out'] },
  { id: 'cancelled', label: 'Cancelled', statuses: ['cancelled', 'expired', 'no_show'] },
];

export function filterByStage(reservations: Reservation[], stage: HistoryStageId): Reservation[] {
  const config = stages.find((s) => s.id === stage);
  if (!config?.statuses) return reservations;
  return reservations.filter((r) => config.statuses!.includes(r.status));
}

type Props = {
  active: HistoryStageId;
  onChange: (stage: HistoryStageId) => void;
};

export function ReservationStatusHistory({ active, onChange }: Props) {
  return (
    <div className="border-b border-border-soft bg-white" role="tablist" aria-label="Reservation status tabs">
      <div
        className="flex overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="presentation"
      >
        {stages.map((stage) => {
          const selected = active === stage.id;
          return (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(stage.id)}
              className={[
                'relative shrink-0 cursor-pointer whitespace-nowrap px-4 py-3.5 text-sm font-medium transition-colors duration-200',
                selected ? 'text-gold' : 'text-muted hover:text-navy',
              ].join(' ')}
            >
              {stage.label}
              <span
                className={[
                  'absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-gold transition-opacity duration-200',
                  selected ? 'opacity-100' : 'opacity-0',
                ].join(' ')}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
