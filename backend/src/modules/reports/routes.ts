import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/database.js';
import { requireStaff, requireUser } from '../../middleware/auth.js';
import { HttpError, route, uuid } from '../../shared/utils/http.js';
import { canManageType } from '../reservation-tracking/services/status.js';
import { loadTransactions } from './data.js';
import { php, sendPdf } from './pdf.js';

export const reportsRouter = Router();
reportsRouter.use(requireUser);

function checkAccess(user: NonNullable<Express.Request['user']>, reservation: { user_id: string | null; reservation_type: string }) {
  if (user.role === 'customer' ? reservation.user_id !== user.id : !canManageType(user.role, reservation.reservation_type))
    throw new HttpError(404, 'Document not found.');
}
const author = (user: NonNullable<Express.Request['user']>) => `${user.first_name} ${user.last_name} (${user.email})`;

reportsRouter.get('/transactions/pdf', requireStaff, route(async (req, res) => {
  const { search } = z.object({ search: z.string().trim().max(160).default('') }).parse(req.query);
  const needle = search.toLowerCase();
  const rows = (await loadTransactions(req.user!.role)).filter(row => !needle ||
    [row.transaction_reference, row.reservation_reference, row.contact_name, row.payment_method]
      .join(' ').toLowerCase().includes(needle));
  const total = rows.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100) - Math.round(Number(row.refunded_amount) * 100), 0) / 100;
  await sendPdf(res, {
    title: 'Transaction History', generatedBy: author(req.user!),
    filters: [`Desk: ${req.user!.role === 'admin' ? 'All' : req.user!.role === 'hotel_staff' ? 'Hotel' : 'Restaurant'}`, `Search: ${search || 'All'}`, 'Most recent 200 payments'],
    metrics: [['Payments shown', String(rows.length)], ['Net amount shown', php(total)], ['With refunds', String(rows.filter(row => Number(row.refunded_amount) > 0).length)]],
    sections: [{ title: 'Recorded transactions', columns: ['Date', 'Reference', 'Reservation', 'Guest', 'Method', 'Paid', 'Refunded'], rows: rows.map(row => [
      row.paid_at ? new Date(row.paid_at).toISOString().slice(0, 10) : '—', row.transaction_reference,
      row.reservation_reference, row.contact_name, row.payment_method.replaceAll('_', ' '), php(row.amount), php(row.refunded_amount),
    ]) }],
    note: 'Internal transaction history. Net amount shown is recorded payments less recorded refunds; this is not a tax invoice.',
  }, 'transaction-history.pdf');
}));

reportsRouter.get('/reservations/:id/confirmation.pdf', route(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const result = await pool.query(
    `SELECT r.*,h.check_in,h.check_out,h.guest_count AS hotel_guests,rt.name AS room_type,
            d.reservation_date,d.start_time,d.guest_count AS dining_guests,t.name AS table_name,
            i.invoice_number
     FROM reservations r LEFT JOIN hotel_reservations h ON h.reservation_id=r.id
     LEFT JOIN room_types rt ON rt.id=h.room_type_id
     LEFT JOIN restaurant_reservations d ON d.reservation_id=r.id
     LEFT JOIN dining_tables t ON t.id=d.table_id
     LEFT JOIN invoices i ON i.reservation_id=r.id
     WHERE r.id=$1`, [id],
  );
  const booking = result.rows[0];
  if (!booking) throw new HttpError(404, 'Document not found.');
  checkAccess(req.user!, booking);
  if (!['confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed'].includes(booking.status))
    throw new HttpError(409, 'A confirmation is available only after the booking is confirmed.');
  const details = booking.reservation_type === 'hotel'
    ? [['Stay dates', `${String(booking.check_in).slice(0, 10)} to ${String(booking.check_out).slice(0, 10)}`], ['Room category', booking.room_type], ['Guests', booking.hotel_guests]]
    : [['Dining date', String(booking.reservation_date).slice(0, 10)], ['Time', String(booking.start_time).slice(0, 5)], ['Guests', booking.dining_guests], ['Table', booking.table_name ?? 'To be assigned']];
  const paid = (await pool.query('SELECT coalesce(sum(amount),0) AS amount FROM payments WHERE reservation_id=$1', [id])).rows[0].amount;
  const financialRows = [
    ['Subtotal', php(booking.subtotal_amount)], ['Tax', php(booking.tax_amount)],
    ['Service charge', php(booking.service_fee_amount)],
    ...(booking.benefit?.discount_amount ? [[`${booking.benefit.kind === 'senior' ? 'Senior' : 'PWD'} discount`, `-${php(booking.benefit.discount_amount)}`]] : []),
    ['Booking total', php(booking.total_amount)], ['Payments recorded', php(paid)],
  ];
  await sendPdf(res, {
    title: 'Reservation Confirmation', generatedBy: author(req.user!),
    filters: [`Booking: ${booking.reservation_reference}`, `Type: ${booking.reservation_type}`],
    metrics: [['Booking total', php(booking.total_amount)], ['Recorded payments', php(paid)]],
    sections: [{ title: 'Booking details', columns: ['Field', 'Value'], rows: [
      ['Reservation reference', booking.reservation_reference],
      ...(booking.invoice_number ? [['Internal statement', booking.invoice_number]] : []),
      ['Guest', booking.contact_name],
      ['Status', booking.status.replaceAll('_', ' ')], ...details,
    ] }, { title: 'Financial summary', columns: ['Item', 'Amount'], rows: financialRows }],
    note: 'Booking confirmation only. This is not a tax invoice or official receipt.',
  }, `confirmation-${booking.reservation_reference}.pdf`);
}));

reportsRouter.get('/payments/:id/receipt.pdf', route(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const result = await pool.query(
    `SELECT p.*,r.user_id,r.reservation_type,r.reservation_reference,r.contact_name,r.total_amount,r.booking_source,
            coalesce((SELECT sum(f.refund_amount) FROM refunds f WHERE f.payment_id=p.id),0) AS refunded_amount
     FROM payments p JOIN reservations r ON r.id=p.reservation_id WHERE p.id=$1`, [id],
  );
  const payment = result.rows[0];
  if (!payment) throw new HttpError(404, 'Document not found.');
  checkAccess(req.user!, payment);
  if (!payment.paid_at || (payment.booking_source === 'online' && payment.reservation_type === 'hotel'
    && ['gcash', 'maya', 'qr_ph', 'card', 'online'].includes(payment.payment_method) && !(await pool.query(
    "SELECT 1 FROM payment_sessions WHERE reservation_id=$1 AND status='paid'", [payment.reservation_id],
  )).rowCount)) throw new HttpError(409, 'A receipt is available only for a confirmed payment.');
  await sendPdf(res, {
    title: 'Payment Receipt', generatedBy: author(req.user!),
    filters: [`Booking: ${payment.reservation_reference}`, `Payment reference: ${payment.transaction_reference}`],
    metrics: [['Amount received', php(payment.amount)], ['Refunded afterward', php(payment.refunded_amount)]],
    sections: [{ title: 'Payment details', columns: ['Field', 'Value'], rows: [
      ['Payment reference', payment.transaction_reference], ['Reservation', payment.reservation_reference],
      ['Guest', payment.contact_name], ['Date paid', new Date(payment.paid_at).toISOString()],
      ['Method', payment.payment_method.replaceAll('_', ' ')], ['Payment status', payment.payment_status],
    ] }],
    note: 'Internal payment acknowledgement. This document is not a BIR tax invoice or official receipt; request the property’s authorized invoice for tax purposes.',
  }, `payment-${payment.transaction_reference}.pdf`);
}));
