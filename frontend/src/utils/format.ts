export const BUSINESS_TIMEZONE = 'Asia/Manila';
export const money = (value: string | number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value));
export const label = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const dateLabel = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
export const timestamp = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: BUSINESS_TIMEZONE,
  }).format(new Date(value));
export function day(offset = 0) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export const nights = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / 86400000);

export type PaymentState = 'paid' | 'partial' | 'unpaid' | 'refunded';
/** Money owed on a booking. Mirrors the server's payment filter: any refund wins, then paid vs total. */
export function paymentState(reservation: {
  total_amount: string | number;
  paid_amount: string | number;
  refunded_amount: string | number;
}): PaymentState {
  const total = Number(reservation.total_amount);
  const paid = Number(reservation.paid_amount);
  const refunded = Number(reservation.refunded_amount);
  if (refunded > 0) return 'refunded';
  if (paid <= 0) return 'unpaid';
  if (paid >= total) return 'paid';
  return 'partial';
}
export const paymentStateLabel: Record<PaymentState, string> = {
  paid: 'Paid',
  partial: 'Partially paid',
  unpaid: 'Unpaid',
  refunded: 'Refunded',
};
