import { Link } from 'react-router-dom';
import { staffQuickFilters, type StaffQuickFilterId, boardPath } from '../lib/actions';
import { BTN_PRIMARY_SM } from '../../../lib/ui';

/**
 * Board navigation chips — each opens its own management page (not a local toggle).
 */
export function StaffQuickFilters({
  value,
  counts,
}: {
  value: StaffQuickFilterId;
  counts?: Partial<Record<StaffQuickFilterId, number>>;
}) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Board pages">
      {staffQuickFilters.map((filter) => {
        const selected = value === filter.id;
        const count = counts?.[filter.id];
        return (
          <Link
            key={filter.id}
            to={boardPath(filter.id)}
            title={filter.hint}
            aria-current={selected ? 'page' : undefined}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold no-underline transition ${
              selected
                ? 'border-gold bg-gold text-white shadow-[0_8px_20px_rgba(176,141,87,0.25)]'
                : 'border-border bg-white text-muted hover:border-gold/50 hover:text-navy'
            }`}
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
          </Link>
        );
      })}
      {/* Keep primary CTA available from every board page */}
      <Link to="/walk-in" className={`${BTN_PRIMARY_SM} ml-auto no-underline`}>
        New walk-in
      </Link>
    </nav>
  );
}
