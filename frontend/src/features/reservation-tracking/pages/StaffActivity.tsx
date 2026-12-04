import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';

interface ActivityRow {
  id: string;
  action: string;
  entity_type: string;
  description: string;
  created_at: string;
  first_name: string;
  last_name: string;
  role: string;
}

const actionTone: Record<string, string> = {
  status_change: 'border-gold/40 bg-gold/10 text-navy',
  create_walk_in: 'border-success/35 bg-success-bg text-success',
  reschedule: 'border-navy/20 bg-navy/5 text-navy',
  edit_reservation: 'border-border bg-cream text-muted',
  record_payment: 'border-success/35 bg-success-bg text-success',
  record_refund: 'border-danger/30 bg-danger-bg text-danger',
  housekeeping_update: 'border-gold/40 bg-gold/10 text-navy',
  create: 'border-success/35 bg-success-bg text-success',
  update: 'border-border bg-cream text-muted',
};

/**
 * Operational activity history — automatic audit trail from staff actions.
 */
export function StaffActivity() {
  const query = useQuery<{ activity: ActivityRow[] }>('/activity', 30000);
  const rows = query.data?.activity ?? [];

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>History</p>
        <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
          Activity history
        </h1>
        <p className="m-0 max-w-[560px] text-sm text-muted">
          Automatically recorded staff actions — reservations, room and table changes, check-ins,
          payments, and status updates — with time and responsible account.
        </p>
      </header>

      <ErrorBox message={query.error} />

      <div className={PANEL}>
        {query.loading && !query.data ? (
          <div className="px-6 py-8">
            <Loading />
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-8">
            <Empty title="No activity recorded yet" />
          </div>
        ) : (
          <ul className="m-0 list-none divide-y divide-border-soft p-0">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                <span
                  className={`mt-0.5 shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    actionTone[row.action] ?? 'border-border bg-cream text-muted'
                  }`}
                >
                  {row.action.replaceAll('_', ' ')}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="m-0 break-words text-sm font-medium text-navy">{row.description}</p>
                  <p className="mt-1 text-xs text-muted">
                    {row.first_name} {row.last_name}
                    {row.role === 'admin'
                      ? ' · Admin'
                      : row.role === 'hotel_staff'
                        ? ' · Hotel desk'
                        : row.role === 'restaurant_staff'
                          ? ' · Restaurant desk'
                          : ''}{' '}
                    · {new Date(row.created_at).toLocaleString()} ·{' '}
                    <span className="uppercase tracking-wide">{row.entity_type}</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
