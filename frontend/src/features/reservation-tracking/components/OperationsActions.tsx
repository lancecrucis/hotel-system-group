import type { ReactNode } from 'react';
import { label } from '../../../utils/format';
import { actionDescriptions, actionLabels, allowedActions } from '../lib/actions';

/**
 * Shared desk action list for reservation status changes.
 * Detail page wires utility buttons (edit/reschedule) and status steps through here
 * so hotel and restaurant workflows stay in one place.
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
}) {
  const statuses = allowedActions(reservationType, status, role);
  if (!statuses.length && !utilityActions.length) return null;

  return (
    <section
      aria-label={title}
      className="no-print rounded-xl border border-[#d4c4b0] bg-[#faf9f7] p-5 shadow-[0_10px_28px_rgba(84,34,14,.06)]"
    >
      <div className="mb-4 border-b border-[#e8edf5] pb-4">
        <p className="mb-1 text-sm font-medium text-[#5a6578]">
          {eyebrow ?? (role === 'restaurant_staff' ? 'Restaurant desk' : 'Front desk')}
        </p>
        <h2 className="m-0 !font-sans text-xl !font-semibold tracking-[-.025em] text-[#1e2d4a]">{title}</h2>
        <p className="mb-0 mt-1.5 text-sm leading-relaxed text-[#5a6578]">{intro}</p>
      </div>
      <div className="grid gap-2.5">
        {utilityActions.map((action) => (
          <button
            key={action.key}
            type="button"
            className="flex min-h-12 items-center justify-start rounded-lg border border-[#d4c4b0] bg-[#faf9f7] px-4 py-2.5 text-left text-[#1e2d4a] transition-colors hover:border-[#b08d57] hover:bg-[#f4f1ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={busy || action.disabled}
            onClick={action.onClick}
          >
            <span>
              <strong className="block text-sm font-semibold">{action.title}</strong>
              <small className="mt-0.5 block text-xs text-[#5a6578]">{action.description}</small>
            </span>
          </button>
        ))}
        {statuses.map((statusKey) => {
          const destructive = statusKey === 'cancelled' || statusKey === 'no_show';
          return (
            <button
              key={statusKey}
              type="button"
              disabled={busy}
              className={`flex min-h-12 items-center justify-start rounded-lg border px-4 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57] disabled:cursor-not-allowed disabled:opacity-50 ${
                destructive
                  ? 'border-[#b54724] bg-[#fff0e7] text-[#782c18] hover:bg-[#ffe4d7]'
                  : 'border-[#1e2d4a] bg-[#1e2d4a] text-[#ffffff] hover:bg-[#1e2d4a]'
              }`}
              onClick={() => onStatus(statusKey)}
            >
              <span>
                <strong className="block text-sm font-semibold">
                  {actionLabels[statusKey] ?? label(statusKey)}
                </strong>
                <small className={`mt-0.5 block text-xs ${destructive ? 'text-[#9b4b32]' : 'text-[#f1dfc6]'}`}>
                  {actionDescriptions[statusKey] ?? 'Update this reservation status.'}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      {footer && <div className="mt-4 border-t border-[#e8edf5] pt-3 text-xs text-[#5a6578]">{footer}</div>}
    </section>
  );
}
