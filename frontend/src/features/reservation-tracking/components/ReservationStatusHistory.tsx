import type { Reservation } from '../../../types/models';

export type HistoryStageId = 'all' | 'confirmed' | 'checked_in' | 'seated' | 'completed' | 'cancelled';
export type HistoryTypeId = 'all' | 'hotel' | 'restaurant';
export type HistorySortId = 'newest' | 'oldest' | 'earliest' | 'latest';

type Stage = {
  id: HistoryStageId;
  label: string;
  statuses: string[] | null;
};

const statusStages: Stage[] = [
  { id: 'all', label: 'All', statuses: null },
  { id: 'confirmed', label: 'Confirmed', statuses: ['confirmed'] },
  { id: 'checked_in', label: 'Checked-in', statuses: ['checked_in'] },
  { id: 'seated', label: 'Seated', statuses: ['arrived', 'seated'] },
  { id: 'completed', label: 'Completed', statuses: ['completed', 'checked_out'] },
  { id: 'cancelled', label: 'Cancelled', statuses: ['cancelled', 'expired', 'no_show'] },
];

const typeOptions: { id: HistoryTypeId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'hotel', label: 'Hotel' },
  { id: 'restaurant', label: 'Restaurant' },
];

export const sortOptions: { id: HistorySortId; label: string }[] = [
  { id: 'newest', label: 'Newest First' },
  { id: 'oldest', label: 'Oldest First' },
  { id: 'earliest', label: 'Earliest Date' },
  { id: 'latest', label: 'Latest Date' },
];

export function statusTabsFor(type: HistoryTypeId): Stage[] {
  if (type === 'hotel') return statusStages.filter((stage) => stage.id !== 'seated');
  if (type === 'restaurant') return statusStages.filter((stage) => stage.id !== 'checked_in');
  return statusStages;
}

export function filterByType(reservations: Reservation[], type: HistoryTypeId): Reservation[] {
  if (type === 'all') return reservations;
  return reservations.filter((reservation) => reservation.reservation_type === type);
}

export function filterByStage(reservations: Reservation[], stage: HistoryStageId): Reservation[] {
  const config = statusStages.find((s) => s.id === stage);
  if (!config?.statuses) return reservations;
  return reservations.filter((r) => config.statuses!.includes(r.status));
}

function startDate(reservation: Reservation): string {
  return reservation.reservation_type === 'hotel'
    ? (reservation.hotel?.check_in ?? '')
    : (reservation.restaurant?.reservation_date ?? '');
}

export function sortReservations(reservations: Reservation[], sort: HistorySortId): Reservation[] {
  const list = [...reservations];
  switch (sort) {
    case 'oldest':
      return list.sort((a, b) => a.created_at.localeCompare(b.created_at));
    case 'earliest':
      return list.sort((a, b) => startDate(a).localeCompare(startDate(b)));
    case 'latest':
      return list.sort((a, b) => startDate(b).localeCompare(startDate(a)));
    case 'newest':
    default:
      return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
}

type TypeProps = {
  active: HistoryTypeId;
  onChange: (type: HistoryTypeId) => void;
};

export function ReservationTypeFilters({ active, onChange }: TypeProps) {
  return (
    <div className="flex items-center gap-2 border-b border-border-soft px-4 py-3" role="group" aria-label="Reservation type filters">
      {typeOptions.map((option) => {
        const selected = active === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.id)}
            className={[
              'inline-flex min-h-9 cursor-pointer items-center rounded-full border px-4 text-sm font-medium transition-colors duration-200',
              selected
                ? 'border-gold bg-gold text-white'
                : 'border-border bg-white text-muted hover:border-navy/30 hover:text-navy',
            ].join(' ')}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

type StatusProps = {
  type: HistoryTypeId;
  active: HistoryStageId;
  onChange: (stage: HistoryStageId) => void;
};

export function ReservationStatusHistory({ type, active, onChange }: StatusProps) {
  const tabs = statusTabsFor(type);
  return (
    <div className="border-b border-border-soft bg-white" role="tablist" aria-label="Reservation status tabs">
      <div
        className="flex overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="presentation"
      >
        {tabs.map((stage) => {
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
