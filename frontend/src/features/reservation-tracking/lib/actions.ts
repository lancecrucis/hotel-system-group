export const transitions: Record<string, Record<string, string[]>> = {
  hotel: {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['checked_in', 'cancelled', 'no_show'],
    checked_in: ['checked_out'],
  },
  restaurant: {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['arrived', 'cancelled', 'no_show'],
    arrived: ['seated', 'cancelled'],
    seated: ['completed'],
  },
};

export function allowedActions(type: string, status: string, role: string) {
  const actions = transitions[type]?.[status] ?? [];
  return role === 'customer' ? actions.filter((a) => a === 'cancelled') : actions;
}

export const actionLabels: Record<string, string> = {
  confirmed: 'Confirm booking',
  checked_in: 'Check in',
  checked_out: 'Check out',
  arrived: 'Mark arrived',
  seated: 'Seat guests',
  completed: 'Complete visit',
  no_show: 'Mark no-show',
  cancelled: 'Cancel reservation',
};

export const actionDescriptions: Record<string, string> = {
  confirmed: 'Approve this booking for the guest.',
  checked_in: 'Record the guest arrival and occupy the room.',
  checked_out: 'Close the stay after the balance is settled.',
  arrived: 'Record that the dining party has arrived.',
  seated: 'Record that the party has been seated.',
  completed: 'Close the dining visit.',
  no_show: 'Record that the guest did not arrive.',
  cancelled: 'Cancel the reservation and capture a reason.',
};

/** The next forward step a desk can take from a reservation (destructive actions stay on the detail page). */
export function primaryAction(type: string, status: string, role: string) {
  return (
    allowedActions(type, status, role).find((a) => a !== 'cancelled' && a !== 'no_show') ?? null
  );
}

/** Mirrors the guest notification the backend writes when this status is saved. */
export function notificationPreview(reference: string, action: string, reason: string) {
  const detail = reason.trim() || `Reservation ${action.replaceAll('_', ' ')}.`;
  return { title: `Reservation ${action.replaceAll('_', ' ')}`, message: `${reference}: ${detail}` };
}

// ---------------------------------------------------------------------------
// Room / housekeeping actions — single place to adjust desk room workflow.
// `next` is the housekeeping_status sent to PATCH /hotel/rooms/:id/housekeeping.
// ---------------------------------------------------------------------------
export type HousekeepingStatus = 'clean' | 'inspected' | 'dirty' | 'cleaning' | 'out_of_order';

export type RoomAction = {
  key: string;
  label: string;
  description: string;
  next: HousekeepingStatus;
  /** Show only when current status is one of these (empty = always). */
  from?: HousekeepingStatus[];
  tone?: 'primary' | 'quiet' | 'danger';
};

/** Ordered list of one-tap room actions on the staff rooms board. */
export const roomActions: RoomAction[] = [
  {
    key: 'start-cleaning',
    label: 'Start cleaning',
    description: 'Mark the room as being cleaned.',
    next: 'cleaning',
    from: ['dirty', 'cleaning', 'out_of_order'],
    tone: 'primary',
  },
  {
    key: 'mark-clean',
    label: 'Mark clean',
    description: 'Turnover done — ready for arrival.',
    next: 'clean',
    from: ['dirty', 'cleaning'],
    tone: 'primary',
  },
  {
    key: 'inspect',
    label: 'Mark inspected',
    description: 'Supervisor check complete — bookable.',
    next: 'inspected',
    from: ['clean', 'cleaning'],
    tone: 'primary',
  },
  {
    key: 'mark-dirty',
    label: 'Needs cleaning',
    description: 'Flag after checkout or mid-stay service.',
    next: 'dirty',
    from: ['clean', 'inspected', 'cleaning'],
    tone: 'quiet',
  },
  {
    key: 'out-of-order',
    label: 'Out of order',
    description: 'Take the room offline for maintenance.',
    next: 'out_of_order',
    from: ['clean', 'inspected', 'dirty', 'cleaning'],
    tone: 'danger',
  },
];

export function roomActionsFor(current: HousekeepingStatus): RoomAction[] {
  return roomActions.filter((action) => !action.from || action.from.includes(current));
}

export const housekeepingLabels: Record<HousekeepingStatus, string> = {
  clean: 'Clean',
  inspected: 'Inspected',
  dirty: 'Dirty',
  cleaning: 'Cleaning',
  out_of_order: 'Out of order',
};
