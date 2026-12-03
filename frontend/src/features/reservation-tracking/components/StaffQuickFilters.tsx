import { staffQuickFilters, type StaffQuickFilterId } from '../lib/actions';

/**
 * Organized desk action filters (Active, Completed, Cancelled, Cleaning…).
 * Matches landing chip styling: white surface, gold active state.
 */
export function StaffQuickFilters({
  value,
  onChange,
  counts,
}: {
  value: StaffQuickFilterId;
  onChange: (next: StaffQuickFilterId) => void;
  counts?: Partial<Record<StaffQuickFilterId, number>>;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Filter by activity">
      {staffQuickFilters.map((filter) => {
        const selected = value === filter.id;
        const count = counts?.[filter.id];
        return (
          <button
            key={filter.id}
            type="button"
            role="radio"
            aria-checked={selected}
            title={filter.hint}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
              selected
                ? 'border-gold bg-gold text-white shadow-[0_8px_20px_rgba(176,141,87,.25)]'
                : 'border-border bg-white text-muted hover:border-gold/50 hover:text-navy'
            }`}
            onClick={() => onChange(filter.id)}
          >
            {filter.label}
            {typeof count === 'number' && (
              <span
                className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] ${
                  selected ? 'bg-white/20 text-white' : 'bg-cream text-navy'
                }`}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
