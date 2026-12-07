type ReminderDetails = {
  reminder_type: string;
  reservation_reference: string;
  service_date: string;
  service_time: string;
};

/** Formats guest-facing copy without depending on scheduling or persistence. */
export function reminderMessage(details: ReminderDetails) {
  const hotel = details.reminder_type === 'hotel_arrival_24h';
  const subject = hotel
    ? 'A reminder about your hotel arrival'
    : 'A reminder about your dining reservation';
  const text = `${details.reservation_reference}: ${hotel ? 'Check-in' : 'Dining'} is scheduled for ${details.service_date} at ${String(details.service_time).slice(0, 5)}. Contact the property if your plans have changed.`;
  return { subject, text, html: `<p>${text}</p>` };
}
