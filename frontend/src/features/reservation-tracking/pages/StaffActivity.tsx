import { useQuery } from '../../../hooks/useQuery';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { PANEL } from '../../../lib/ui';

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

/**
 * Operational activity history — automatic audit trail from staff actions.
 */
export function StaffActivity() {
  const query = useQuery<{ activity: ActivityRow[] }>('/activity', 30000);
  const rows = query.data?.activity ?? [];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="mb-2 mt-0 text-[32px] font-semibold tracking-tight text-navy">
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
              <li key={row.id} className="grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6">
                <div className="min-w-0">
                  <p className="m-0 text-xs font-semibold text-muted">{row.action.replaceAll('_', ' ')} · {row.entity_type}</p>
                  <p className="mb-0 mt-1 break-words text-sm font-medium leading-relaxed text-navy">{row.description}</p>
                  <p className="mb-0 mt-1 text-xs text-muted">
                    {row.first_name} {row.last_name}
                    {row.role === 'admin'
                      ? ' · Admin'
                      : row.role === 'hotel_staff'
                        ? ' · Hotel desk'
                        : row.role === 'restaurant_staff'
                          ? ' · Restaurant desk'
                          : ''}
                  </p>
                </div>
                <time className="text-xs tabular-nums text-muted sm:whitespace-nowrap" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
