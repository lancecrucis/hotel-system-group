import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import { label } from '../../../utils/format';
import { actionDescriptions, actionLabels, allowedActions } from '../lib/actions';

/**
 * Shared desk action list for reservation status changes.
 * White surface + dark-blue primary / red destructive for a calm front-desk workflow.
 */
export function OperationsActions({
  title = 'Operations actions',
  intro = 'Update the reservation as the guest moves through their stay or visit.',
  reservationType,
  status,
  role,
  busy = false,
  footer,
  onStatus,
  utilityActions = [],
  disabledStatuses = [],
  statusDescriptions = {},
}: {
  title?: string;
  eyebrow?: string;
  intro?: string;
  reservationType: string;
  status: string;
  role: string;
  busy?: boolean;
  footer?: ReactNode;
  onStatus: (status: string) => void;
  utilityActions?: Array<{
    key: string;
    title: string;
    description: string;
    onClick: () => void;
    disabled?: boolean;
  }>;
  disabledStatuses?: string[];
  statusDescriptions?: Record<string, string>;
}) {
  const statuses = allowedActions(reservationType, status, role);
  if (!statuses.length && !utilityActions.length) return null;
  const mainStatuses = statuses.filter((statusKey) => statusKey !== 'cancelled' && statusKey !== 'no_show');
  const extraStatuses = statuses.filter((statusKey) => statusKey === 'cancelled' || statusKey === 'no_show');

  const getStatusCopy = (statusKey: string) =>
    statusDescriptions[statusKey] ?? actionDescriptions[statusKey] ?? 'Update this reservation status.';

  const renderStatus = (statusKey: string) => {
    const destructive = statusKey === 'cancelled' || statusKey === 'no_show';
    const positive = ['confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed'].includes(statusKey);
    const actionTitle = actionLabels[statusKey] ?? label(statusKey);
    return (
      <Button
        key={statusKey}
        type="button"
        size="sm"
        variant="outline"
        disabled={busy || disabledStatuses.includes(statusKey)}
        aria-label={`${actionTitle}. ${getStatusCopy(statusKey)}`}
        title={getStatusCopy(statusKey)}
        className={`h-9 min-h-9 w-fit max-w-full justify-between px-3 text-left text-xs sm:text-sm ${
          destructive
            ? 'border-danger bg-danger text-white hover:border-danger hover:bg-danger/90'
            : positive
              ? 'border-[#1e2d4a] bg-[#1e2d4a] text-white hover:border-[#15223a] hover:bg-[#15223a]'
              : 'border-[#c8d6e6] bg-[#edf3fa] text-[#1e2d4a] hover:border-[#aebfd3] hover:bg-[#e2edf8]'
        }`}
        onClick={() => onStatus(statusKey)}
      >
        <span className="truncate text-xs font-semibold sm:text-sm">{actionTitle}</span>
        <span aria-hidden="true" className="ml-3 text-sm opacity-70">→</span>
      </Button>
    );
  };

  return (
    <section
      aria-label={title}
      className="no-print w-fit max-w-full rounded-xl border border-[#e4dfd7] bg-white p-4 shadow-[0_10px_28px_rgba(84,34,14,.06)]"
    >
      <div className="mb-3 border-b border-[#e8edf5] pb-3">
        <h2 className="m-0 !font-sans text-lg !font-semibold tracking-[-.025em] text-[#1e2d4a]">{title}</h2>
        <p className="mb-0 mt-1 text-xs leading-relaxed text-[#5a6578]">{intro}</p>
      </div>
      <div className="grid gap-2">
        {mainStatuses.length > 0 && <p className="mb-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6b7280]">Next step</p>}
        <div className="flex flex-wrap gap-2">
          {mainStatuses.map(renderStatus)}
        </div>
        {(utilityActions.length > 0 || extraStatuses.length > 0) && (
          <div className="border-t border-border-soft pt-3">
            {(utilityActions.length > 0 || extraStatuses.length > 0) && <p className="mb-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6b7280] sm:col-span-2">More actions</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {utilityActions.map((action) => (
                <Button
                  key={action.key}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`${action.title}. ${action.description}`}
                  title={action.description}
                  className="h-9 min-h-9 w-fit max-w-full justify-between border-[#c8d6e6] px-3 text-left text-xs text-[#1e2d4a] hover:border-[#aebfd3] hover:bg-[#edf3fa] sm:text-sm"
                  disabled={busy || action.disabled}
                  onClick={action.onClick}
                >
                  <span className="truncate text-xs font-semibold sm:text-sm">{action.title}</span>
                  <span aria-hidden="true" className="ml-3 text-sm opacity-70">→</span>
                </Button>
              ))}
              {extraStatuses.map(renderStatus)}
            </div>
          </div>
        )}
      </div>
      {footer && <div className="mt-4 border-t border-[#e8edf5] pt-3 text-xs text-[#5a6578]">{footer}</div>}
    </section>
  );
}
