import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import { label } from '../../../utils/format';
import { actionDescriptions, actionLabels, allowedActions } from '../lib/actions';

/**
 * Shared desk action list for reservation status changes.
 * White surface + green primary / red destructive — no navy (navy stays in the navbar).
 */
export function OperationsActions({
  title = 'Operations actions',
  eyebrow,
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

  const renderStatus = (statusKey: string) => {
    const destructive = statusKey === 'cancelled' || statusKey === 'no_show';
    const positive = ['confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed'].includes(statusKey);
    return (
      <Button
        key={statusKey}
        type="button"
        size="lg"
        variant={destructive ? 'outline' : positive ? 'default' : 'secondary'}
        disabled={busy || disabledStatuses.includes(statusKey)}
        className={`w-full justify-start whitespace-normal text-left ${destructive ? 'border-danger text-danger hover:bg-danger-bg' : ''}`}
        onClick={() => onStatus(statusKey)}
      >
        <span>
          <strong className="block text-sm font-semibold">{actionLabels[statusKey] ?? label(statusKey)}</strong>
          <small className={`mt-0.5 block text-xs ${destructive ? 'text-danger' : positive ? 'text-white/90' : 'text-muted'}`}>
            {statusDescriptions[statusKey] ?? actionDescriptions[statusKey] ?? 'Update this reservation status.'}
          </small>
        </span>
      </Button>
    );
  };

  return (
    <section
      aria-label={title}
      className="no-print rounded-xl border border-[#e4dfd7] bg-white p-5 shadow-[0_10px_28px_rgba(84,34,14,.06)]"
    >
      <div className="mb-4 border-b border-[#e8edf5] pb-4">
        <p className="mb-1 text-sm font-medium text-[#5a6578]">
          {eyebrow ?? (role === 'restaurant_staff' ? 'Restaurant desk' : role === 'admin' ? 'Administration' : 'Front desk')}
        </p>
        <h2 className="m-0 !font-sans text-xl !font-semibold tracking-[-.025em] text-[#1e2d4a]">{title}</h2>
        <p className="mb-0 mt-1.5 text-sm leading-relaxed text-[#5a6578]">{intro}</p>
      </div>
      <div className="grid gap-2.5">
        {mainStatuses.map(renderStatus)}
        {(utilityActions.length > 0 || extraStatuses.length > 0) && (
          <div className="grid gap-2.5 border-t border-border-soft pt-3 sm:grid-cols-2">
              {utilityActions.map((action) => (
                <Button
                  key={action.key}
                  type="button"
                  size="lg"
                  variant="outline"
                  className="w-full justify-start whitespace-normal text-left"
                  disabled={busy || action.disabled}
                  onClick={action.onClick}
                >
                  <strong className="block text-sm font-semibold">{action.title}</strong>
                  <small className="mt-0.5 block text-xs text-muted">{action.description}</small>
                </Button>
              ))}
              {extraStatuses.map(renderStatus)}
          </div>
        )}
      </div>
      {footer && <div className="mt-4 border-t border-[#e8edf5] pt-3 text-xs text-[#5a6578]">{footer}</div>}
    </section>
  );
}
