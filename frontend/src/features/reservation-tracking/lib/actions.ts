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
