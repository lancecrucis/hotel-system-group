import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { pool } from '../../../config/database.js';
import { requireUser, requireStaff, requireAdmin, tokenHash } from '../../../middleware/auth.js';
import { transaction } from '../../../shared/utils/transaction.js';
import { route, uuid, text, date, time, money, HttpError } from '../../../shared/utils/http.js';
import {
  reservationSelect,
  expireHolds,
  lockedReservation,
  notifyGuest,
  notifyReservationTeam,
  recordStatus,
  audit,
} from '../repositories/reservations.js';
import { allowedActions, canManageType } from '../services/status.js';
import { findInventoryRoom, roomAvailable, validateStay } from '../../hotel-reservations/repositories/rooms.js';
import { calculateHotelTotals } from '../../hotel-reservations/services/billing.js';
import { peakOccupancy, minutes, clock, tableFree, type DiningTable, type TableBooking } from '../../restaurant-reservations/repositories/capacity.js';
import { fitsOperatingHours } from '../../restaurant-reservations/repositories/dining.js';
import { createTerminalRefundTicket } from '../services/refunds.js';
import { hashPassword } from '../../account-management/services/password.js';
import { enqueueEmail, passwordResetEmail } from '../../account-management/services/email.js';
import { loadTransactions } from '../../reports/data.js';
import { assertNoOpenCheckoutQr } from '../../payments/services/checkout-qr.js';

export const trackingRouter = Router();
trackingRouter.use(
  ['/reservations', '/notifications', '/dashboard', '/users', '/activity', '/transactions'],
  requireUser,
);

/** Desk scope for shared staff lists: hotel/restaurant staff only see their side. */
function deskTypeOf(role: string): 'hotel' | 'restaurant' | null {
  if (role === 'hotel_staff') return 'hotel';
  if (role === 'restaurant_staff') return 'restaurant';
  return null;
}

trackingRouter.get(
  '/activity',
  requireStaff,
  route(async (req, res) => {
    const desk = deskTypeOf(req.user!.role);
    const result = await pool.query(
      `SELECT a.id,a.action,a.entity_type,a.entity_id,a.description,a.created_at,
              u.first_name,u.last_name,u.role
       FROM admin_activity_logs a
       JOIN users u ON u.id=a.user_id
       WHERE (
         (a.entity_type IN ('room','hotel_settings') AND ($1::text IS NULL OR $1='hotel'))
         OR (a.entity_type IN ('dining_table','restaurant_settings') AND ($1::text IS NULL OR $1='restaurant'))
         OR (a.entity_type='reservation' AND EXISTS (
           SELECT 1 FROM reservations r
           WHERE (r.id=a.entity_id OR a.description LIKE '%'||r.reservation_reference||'%')
             AND ($1::text IS NULL OR r.reservation_type=$1)
         ))       )
       ORDER BY a.created_at DESC
       LIMIT 200`,
      [desk],
    );
    res.json({ activity: result.rows });
  }),
);

trackingRouter.get(
  '/transactions',
  requireStaff,
  route(async (req, res) => {
    res.json({ transactions: await loadTransactions(req.user!.role) });
  }),
);

trackingRouter.get(
  '/refund-tickets',
  requireStaff,
  route(async (req, res) => {
    const desk = deskTypeOf(req.user!.role);
    const result = await pool.query(
      `SELECT t.id,t.ticket_reference,t.requested_amount,t.status,t.refund_reason,
              t.external_reference,t.requested_at AS created_at,t.processed_at,
              r.id AS reservation_id,r.reservation_reference,r.contact_name,r.reservation_type
       FROM refund_tickets t
       JOIN reservations r ON r.id=t.reservation_id
       WHERE ($1::text IS NULL OR r.reservation_type=$1)
       ORDER BY CASE WHEN t.status IN ('requested','processing') THEN 0 ELSE 1 END,
                t.requested_at DESC
       LIMIT 200`,
      [desk],
    );
    res.json({ refund_tickets: result.rows });
  }),
);

/** One reservation's money state, shared by the list and count queries (aliases `r`). */
const paymentStateSql = `CASE
  WHEN (SELECT coalesce(sum(f.refund_amount),0) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=r.id) > 0 THEN 'refunded'
  WHEN (SELECT coalesce(sum(p.amount),0) FROM payments p WHERE p.reservation_id=r.id) <= 0 THEN 'unpaid'
  WHEN (SELECT coalesce(sum(p.amount),0) FROM payments p WHERE p.reservation_id=r.id) >= r.total_amount THEN 'paid'
  ELSE 'partial' END`;

trackingRouter.get(
  '/reservations',
  route(async (req, res) => {
    await expireHolds();
    const filter = z
      .object({
        search: text(160).default(''),
        guest: text(160).default(''),
        reference: text(40).default(''),
        date: z.string().refine((value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Use YYYY-MM-DD.').default(''),
        // Arrival date range (hotel check-in / restaurant reservation date), inclusive.
        date_from: z.string().refine((value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Use YYYY-MM-DD.').default(''),
        date_to: z.string().refine((value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Use YYYY-MM-DD.').default(''),
        room: text(20).default(''),
        payment: z.enum(['all', 'unpaid', 'partial', 'paid', 'refunded']).default('all'),
        type: z.enum(['hotel', 'restaurant', 'all']).default('all'),
        status: text(40).default('all').refine((value) => value === 'all' || value.split(',').every((status) =>
          ['pending','confirmed','checked_in','checked_out','arrived','seated','completed','cancelled','expired','no_show'].includes(status))),
        sort_status: z.enum(['default','expired','confirmed','checked_in','checked_out','arrival']).default('default'),
        page: z.coerce.number().int().min(1).default(1),
        page_size: z.coerce.number().int().min(1).max(200).default(100),
      })
      .parse(req.query);
    // Each desk only sees its own reservation type; admin chooses via filter.
    const deskType =
      req.user!.role === 'hotel_staff'
        ? 'hotel'
        : req.user!.role === 'restaurant_staff'
          ? 'restaurant'
          : null;
    const type = deskType ?? filter.type;
    const params = [
      req.user!.role === 'customer' ? req.user!.id : null,
      type,
      filter.status,
      filter.search,
      filter.guest,
      filter.reference,
      filter.date,
      filter.room,
      filter.payment,
      filter.date_from,
      filter.date_to,
    ];
    // Shared by the count and the page so the pager always matches the rows.
    const scope = `($1::uuid IS NULL OR r.user_id=$1) AND ($2='all' OR r.reservation_type=$2)
       AND ($3='all' OR r.status=ANY(string_to_array($3,',')))
       AND ($4='' OR r.reservation_reference ILIKE '%'||$4||'%' OR r.contact_name ILIKE '%'||$4||'%' OR r.contact_email ILIKE '%'||$4||'%' OR r.contact_phone ILIKE '%'||$4||'%')
       AND ($5='' OR r.contact_name ILIKE '%'||$5||'%' OR r.contact_email ILIKE '%'||$5||'%' OR r.contact_phone ILIKE '%'||$5||'%')
       AND ($6='' OR r.reservation_reference ILIKE '%'||$6||'%')
       AND ($7='' OR (r.reservation_type='hotel' AND EXISTS (
             SELECT 1 FROM hotel_reservations h WHERE h.reservation_id=r.id AND h.check_in::text=$7))
           OR (r.reservation_type='restaurant' AND EXISTS (
             SELECT 1 FROM restaurant_reservations d WHERE d.reservation_id=r.id AND d.reservation_date::text=$7)))
       AND ($8='' OR (r.reservation_type='hotel' AND EXISTS (
             SELECT 1 FROM hotel_reservations h JOIN rooms rm ON rm.id=h.room_id
             WHERE h.reservation_id=r.id AND rm.room_number ILIKE '%'||$8||'%'))
           OR (r.reservation_type='restaurant' AND EXISTS (
             SELECT 1 FROM restaurant_reservations d JOIN dining_tables t ON t.id=d.table_id
             WHERE d.reservation_id=r.id AND (t.name ILIKE '%'||$8||'%' OR t.table_number::text ILIKE '%'||$8||'%'))))
       AND ($9='all' OR (${paymentStateSql}) = $9)
       AND ($10::text='' AND $11::text='' OR EXISTS (
             SELECT 1 FROM hotel_reservations h WHERE h.reservation_id=r.id
               AND ($10::text='' OR h.check_in>=$10::text::date) AND ($11::text='' OR h.check_in<=$11::text::date))
           OR EXISTS (
             SELECT 1 FROM restaurant_reservations d WHERE d.reservation_id=r.id
               AND ($10::text='' OR d.reservation_date>=$10::text::date) AND ($11::text='' OR d.reservation_date<=$11::text::date)))`;
    const count = await pool.query(
      `SELECT count(*)::int AS total FROM reservations r WHERE ${scope}`,
      params,
    );
    const summary = await pool.query(
      `SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status='pending')::int AS pending,
        count(*) FILTER (WHERE status IN ('confirmed','checked_in','arrived','seated'))::int AS active,
        count(*) FILTER (WHERE status IN ('cancelled','expired','no_show'))::int AS cancelled,
        count(*) FILTER (WHERE reservation_type='hotel')::int AS hotel,
        count(*) FILTER (WHERE reservation_type='restaurant')::int AS dining
       FROM reservations WHERE ($1::uuid IS NULL OR user_id=$1) AND ($2='all' OR reservation_type=$2)`,
      [req.user!.role === 'customer' ? req.user!.id : null, type],
    );
    const sort = req.user!.role === 'customer' ? 'default' : filter.sort_status;
    const result = await pool.query(
      `${reservationSelect} WHERE ${scope}
    ORDER BY CASE WHEN $12 NOT IN ('default','arrival') AND r.status = $12 THEN 0 ELSE 1 END,
      CASE WHEN $12='arrival' THEN coalesce(
        (SELECT h.check_in FROM hotel_reservations h WHERE h.reservation_id=r.id),
        (SELECT d.reservation_date FROM restaurant_reservations d WHERE d.reservation_id=r.id)) END ASC NULLS LAST,
      CASE WHEN $12='arrival' THEN (SELECT d.start_time FROM restaurant_reservations d WHERE d.reservation_id=r.id) END ASC NULLS LAST,
      r.created_at DESC,r.id DESC LIMIT $13 OFFSET $14`,
      [...params, sort, filter.page_size, (filter.page - 1) * filter.page_size],
    );
    res.json({ reservations: result.rows, total: count.rows[0].total, page: filter.page, page_size: filter.page_size, summary: summary.rows[0] });
  }),
);
trackingRouter.get(
  '/reservations/:id',
  route(async (req, res) => {
    await expireHolds();
    const id = uuid.parse(req.params.id);
    const result = await pool.query(
      `${reservationSelect} WHERE r.id=$1 AND ($2::uuid IS NULL OR r.user_id=$2)`,
      [id, req.user!.role === 'customer' ? req.user!.id : null],
    );
    const reservation = result.rows[0];
    if (!reservation) throw new HttpError(404, 'Reservation not found.');
    if (req.user!.role !== 'customer' && !canManageType(req.user!.role, reservation.reservation_type))
      throw new HttpError(404, 'Reservation not found.');
    const [history, payments, refunds, refundTickets, lateCheckout, benefitCard] = await Promise.all([
      pool.query(
        'SELECT h.*,u.first_name AS changed_by_name FROM reservation_status_history h LEFT JOIN users u ON u.id=h.changed_by WHERE reservation_id=$1 ORDER BY changed_at,id',
        [id],
      ),
      pool.query('SELECT * FROM payments WHERE reservation_id=$1 ORDER BY created_at', [id]),
      pool.query(
        'SELECT f.* FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=$1 ORDER BY f.created_at',
        [id],
      ),
      pool.query(
        `SELECT t.*,coalesce(json_agg(json_build_object('payment_id',a.payment_id,'amount',a.amount))
          FILTER (WHERE a.payment_id IS NOT NULL),'[]') AS allocations
         FROM refund_tickets t LEFT JOIN refund_ticket_allocations a ON a.ticket_id=t.id
         WHERE t.reservation_id=$1 GROUP BY t.id ORDER BY t.requested_at`,
        [id],
      ),
      pool.query('SELECT * FROM late_checkout_requests WHERE reservation_id=$1 ORDER BY created_at DESC',[id]),
      pool.query('SELECT kind,status,uploaded_at,reviewed_at FROM hotel_benefit_cards WHERE reservation_id=$1',[id]),
    ]);
    res.json({
      reservation,
      history: history.rows,
      payments: payments.rows,
      refunds: refunds.rows,
      refund_tickets: refundTickets.rows,
      late_checkout_requests: lateCheckout.rows,
      benefit_card: benefitCard.rows[0] ?? null,
      allowed_actions: allowedActions(reservation.reservation_type, reservation.status, req.user!.role),
    });
  }),
);
trackingRouter.get(
  '/reservations/:id/invoice',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const reservation = (await pool.query('SELECT id,user_id,reservation_type FROM reservations WHERE id=$1', [id])).rows[0];
    if (!reservation || (req.user!.role === 'customer' && reservation.user_id !== req.user!.id))
      throw new HttpError(404, 'Invoice not found.');
    if (req.user!.role !== 'customer' && !canManageType(req.user!.role, reservation.reservation_type))
      throw new HttpError(404, 'Invoice not found.');
    const invoice = (await pool.query('SELECT * FROM invoices WHERE reservation_id=$1', [id])).rows[0] ?? null;
    res.json({ invoice });
  }),
);
trackingRouter.patch(
  '/reservations/:id/room-assignment',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z.object({ room_id: uuid, reason: text(500).default('Pre-arrival room assignment') }).parse(req.body);
    const result = await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (r.reservation_type !== 'hotel' || req.user!.role === 'customer' || !canManageType(req.user!.role,'hotel'))
        throw new HttpError(404,'Reservation not found.');
      if (!['confirmed','checked_in'].includes(r.status)) throw new HttpError(409,'Only confirmed or in-house stays can be assigned.');
      const stay = (await c.query('SELECT h.*,rt.name AS room_type FROM hotel_reservations h JOIN room_types rt ON rt.id=h.room_type_id WHERE h.reservation_id=$1 FOR UPDATE OF h',[id])).rows[0];
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[stay.room_type_id]);
      const room = (await c.query('SELECT * FROM rooms WHERE id=$1 FOR UPDATE',[data.room_id])).rows[0];
      if (!room || room.room_type_id!==stay.room_type_id || room.capacity<stay.guest_count || room.status!=='available' || !['clean','inspected'].includes(room.housekeeping_status))
        throw new HttpError(409,'Choose a clean, inspected room in the booked category with enough capacity.');
      if (room.id===stay.room_id) return {room_id:room.id,room_number:room.room_number,unchanged:true};
      if (!(await roomAvailable(c,room.id,stay.check_in,stay.check_out,id))) throw new HttpError(409,'That room is assigned to another stay during these dates.');
      await c.query('UPDATE hotel_room_assignments SET released_at=now() WHERE reservation_id=$1 AND released_at IS NULL',[id]);
      await c.query('INSERT INTO hotel_room_assignments(reservation_id,room_id,assigned_by,reason) VALUES($1,$2,$3,$4)',[id,room.id,req.user!.id,data.reason]);
      if (r.status==='checked_in' && stay.room_id) await c.query("UPDATE rooms SET status='needs_preparation',housekeeping_status='dirty',housekeeping_updated_at=now() WHERE id=$1",[stay.room_id]);
      await c.query('UPDATE hotel_reservations SET room_id=$1,inventory_room_id=$1 WHERE reservation_id=$2',[room.id,id]);
      await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[id,r.status,'room_assigned',`Room ${room.room_number} assigned.`,req.user!.id]);
      await notifyGuest(c,r,r.status==='checked_in'?'Room changed during your stay':'Room assigned',`Your ${stay.room_type} room assignment is ${room.room_number}.`);
      await audit(c,req.user!.id,'assign_room','reservation',id,`${r.reservation_reference}: assigned room ${room.room_number}. ${data.reason}`);
      return {room_id:room.id,room_number:room.room_number,unchanged:false};
    });
    res.json({assignment:result});
  }),
);
trackingRouter.post(
  '/reservations/:id/arrival',
  route(async (req,res)=>{
    const id=uuid.parse(req.params.id);
    const result=await transaction(async(c)=>{
      const r=await lockedReservation(c,id,req.user);
      if(r.reservation_type!=='hotel'||!['customer','hotel_staff','admin'].includes(req.user!.role)||
         (req.user!.role==='customer'&&r.user_id!==req.user!.id)) throw new HttpError(404,'Reservation not found.');
      if(r.status!=='confirmed') throw new HttpError(409,'Only confirmed stays can be marked as arrived.');
      const stay=(await c.query("SELECT check_in::text AS day,arrived_at FROM hotel_reservations WHERE reservation_id=$1 FOR UPDATE",[id])).rows[0];
      const today=(await c.query('SELECT CURRENT_DATE::text AS day')).rows[0].day;
      if(stay.day!==today) throw new HttpError(400,'Arrival can be recorded only on the check-in date.');
      if(!stay.arrived_at){
        await c.query('UPDATE hotel_reservations SET arrived_at=now() WHERE reservation_id=$1',[id]);
        await recordStatus(c,r,'arrival_reported','Guest reported arrival at the property.',req.user!.id,false);
      }
      return (await c.query('SELECT arrived_at FROM hotel_reservations WHERE reservation_id=$1',[id])).rows[0];
    });
    res.json({arrival:result});
  }),
);
trackingRouter.post(
  '/reservations/:id/late-checkout',
  route(async(req,res)=>{
    const id=uuid.parse(req.params.id);
    const data=z.object({hours:z.number().min(0.25).max(24)}).parse(req.body);
    const request=await transaction(async(c)=>{
      const r=await lockedReservation(c,id,req.user);
      if(r.reservation_type!=='hotel'||(req.user!.role!=='customer'&&!canManageType(req.user!.role,'hotel'))) throw new HttpError(404,'Reservation not found.');
      if(r.status!=='checked_in') throw new HttpError(409,'Late checkout can be requested during an active stay.');
      const policy=(await c.query('SELECT * FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0];
      if(!policy.max_late_checkout_hours||!Number(policy.late_checkout_hourly_rate)) throw new HttpError(409,'Late checkout is not currently offered.');
      const roundedHours=Math.ceil(data.hours);
      if(roundedHours>policy.max_late_checkout_hours) throw new HttpError(400,`Extensions are limited to ${policy.max_late_checkout_hours} hour(s).`);
      const prior=await c.query("SELECT 1 FROM late_checkout_requests WHERE reservation_id=$1 AND status IN ('requested','approved') LIMIT 1",[id]);
      if(prior.rowCount) throw new HttpError(409,'A late checkout request is already active.');
      const stay=(await c.query('SELECT h.*,s.check_out_time FROM hotel_reservations h CROSS JOIN hotel_settings s WHERE h.reservation_id=$1',[id])).rows[0];
      if(!stay.room_id) throw new HttpError(409,'Reception must assign a room before requesting an extension.');
      const requested=(await c.query("SELECT ($1::date+$2::time+$3::int*interval '1 hour') AS until",[stay.check_out,stay.check_out_time,roundedHours])).rows[0].until;
      const inserted=await c.query("INSERT INTO late_checkout_requests(reservation_id,requested_hours,requested_until,requested_by,note) VALUES($1,$2,$3,$4,$5) RETURNING *",[id,roundedHours,requested,req.user!.id,`Requested ${roundedHours} additional hour(s).`]);
      await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[id,r.status,'late_checkout_requested',`Late checkout requested for ${roundedHours} hour(s).`,req.user!.id]);
      if(req.user!.role==='customer') await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)',[r.user_id,id,'Late checkout requested',`${r.reservation_reference}: Reception will review your request.`]);
      await audit(c,req.user!.id,'late_checkout_request','reservation',id,`${r.reservation_reference}: requested ${roundedHours} extra hour(s).`);
      return inserted.rows[0];
    });
    res.status(201).json({request});
  }),
);
trackingRouter.patch(
  '/late-checkout/:requestId',
  requireStaff,
  route(async(req,res)=>{
    const requestId=uuid.parse(req.params.requestId);
    const data=z.object({status:z.enum(['approved','declined']),note:text(500).default('')}).parse(req.body);
    const updated=await transaction(async(c)=>{
      const request=(await c.query('SELECT * FROM late_checkout_requests WHERE id=$1 FOR UPDATE',[requestId])).rows[0];
      if(!request) throw new HttpError(404,'Late checkout request not found.');
      const r=await lockedReservation(c,request.reservation_id,req.user);
      if(!canManageType(req.user!.role,'hotel')) throw new HttpError(404,'Late checkout request not found.');
      if(request.status!=='requested') throw new HttpError(409,'This late checkout request was already reviewed.');
      if(data.status==='approved'){
        const stay=(await c.query('SELECT * FROM hotel_reservations WHERE reservation_id=$1 FOR UPDATE',[r.id])).rows[0];
        if(!stay.room_id||r.status!=='checked_in') throw new HttpError(409,'The guest must be checked in and assigned to a room.');
        const conflict=await c.query(`SELECT 1 FROM hotel_reservations h JOIN reservations x ON x.id=h.reservation_id
          WHERE h.room_id=$1 AND h.reservation_id<>$2 AND h.check_in < ($3::timestamptz::date+1)
            AND h.check_out > $4::date AND x.status IN ('confirmed','checked_in') LIMIT 1`,[stay.room_id,r.id,request.requested_until,stay.check_out]);
        if(conflict.rowCount) throw new HttpError(409,'The assigned room has another arrival during this extension. Choose a shorter extension or decline it.');
        const settings=(await c.query('SELECT late_checkout_hourly_rate,tax_rate,service_fee_rate FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0];
        const base=Number(settings.late_checkout_hourly_rate)*Number(request.requested_hours);
        const charge=calculateHotelTotals(base,Number(settings.tax_rate),Number(settings.service_fee_rate));
        await c.query('UPDATE reservations SET subtotal_amount=subtotal_amount+$1,tax_amount=tax_amount+$2,service_fee_amount=service_fee_amount+$3,total_amount=total_amount+$4,updated_at=now() WHERE id=$5',[charge.subtotal,charge.tax,charge.serviceFee,charge.total,r.id]);
        await c.query('UPDATE invoices SET subtotal_amount=subtotal_amount+$1,tax_amount=tax_amount+$2,service_fee_amount=service_fee_amount+$3,total_amount=total_amount+$4,status=\'issued\',paid_at=NULL WHERE reservation_id=$5',[charge.subtotal,charge.tax,charge.serviceFee,charge.total,r.id]);
        await c.query("UPDATE late_checkout_requests SET status='approved',approved_until=requested_until,fee_amount=$1,reviewed_by=$2,note=$3,updated_at=now() WHERE id=$4",[charge.total,req.user!.id,data.note,requestId]);
      } else await c.query("UPDATE late_checkout_requests SET status='declined',reviewed_by=$1,note=$2,updated_at=now() WHERE id=$3",[req.user!.id,data.note,requestId]);
      const message=data.status==='approved'?`Late checkout approved. Additional charge: ${request.requested_until}.`:`Late checkout request declined. ${data.note}`;
      await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[r.id,r.status,`late_checkout_${data.status}`,message,req.user!.id]);
      if(r.user_id) await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)',[r.user_id,r.id,'Late checkout update',`${r.reservation_reference}: ${message}`]);
      await audit(c,req.user!.id,`late_checkout_${data.status}`,'reservation',r.id,`${r.reservation_reference}: ${data.status}. ${data.note}`);
      return (await c.query('SELECT * FROM late_checkout_requests WHERE id=$1',[requestId])).rows[0];
    });
    res.json({request:updated});
  }),
);
trackingRouter.post('/reservations/:id/overdue-charge',requireStaff,route(async(req,res)=>{
  const id=uuid.parse(req.params.id);
  const result=await transaction(async(c)=>{
    const r=await lockedReservation(c,id,req.user);
    if(r.reservation_type!=='hotel'||!canManageType(req.user!.role,'hotel')) throw new HttpError(404,'Reservation not found.');
    if(r.status!=='checked_in') throw new HttpError(409,'Only checked-in stays can incur an overdue checkout charge.');
    const prior=await c.query("SELECT 1 FROM reservation_status_history WHERE reservation_id=$1 AND new_status='overdue_charge' LIMIT 1",[id]);
    if(prior.rowCount) throw new HttpError(409,'The overdue charge was already recorded. Refresh the reservation.');
    const timing=(await c.query(`SELECT greatest(0,ceil(extract(epoch from (timezone('Asia/Manila',now())-greatest(h.check_out+s.check_out_time,coalesce((SELECT timezone('Asia/Manila',max(approved_until)) FROM late_checkout_requests WHERE reservation_id=h.reservation_id AND status='approved'),h.check_out+s.check_out_time))))/3600))::int AS hours,
      s.late_checkout_hourly_rate,s.tax_rate,s.service_fee_rate FROM hotel_reservations h CROSS JOIN hotel_settings s WHERE h.reservation_id=$1`,[id])).rows[0];
    if(!timing||timing.hours<1) throw new HttpError(409,'Checkout time has not passed.');
    if(Number(timing.late_checkout_hourly_rate)<=0) throw new HttpError(409,'Set a late checkout hourly rate before charging an overdue stay.');
    const charge=calculateHotelTotals(Number(timing.late_checkout_hourly_rate)*timing.hours,Number(timing.tax_rate),Number(timing.service_fee_rate));
    await c.query('UPDATE reservations SET subtotal_amount=subtotal_amount+$1,tax_amount=tax_amount+$2,service_fee_amount=service_fee_amount+$3,total_amount=total_amount+$4,updated_at=now() WHERE id=$5',[charge.subtotal,charge.tax,charge.serviceFee,charge.total,id]);
    await c.query("UPDATE invoices SET subtotal_amount=subtotal_amount+$1,tax_amount=tax_amount+$2,service_fee_amount=service_fee_amount+$3,total_amount=total_amount+$4,status='issued',paid_at=NULL WHERE reservation_id=$5",[charge.subtotal,charge.tax,charge.serviceFee,charge.total,id]);
    const reason=`Overdue checkout: ${timing.hours} hour(s) at the configured late checkout rate. Additional amount due: ${charge.total.toFixed(2)} PHP.`;
    await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[id,r.status,'overdue_charge',reason,req.user!.id]);
    await audit(c,req.user!.id,'overdue_charge','reservation',id,reason);
    if(r.user_id) await c.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)',[r.user_id,id,'Overdue checkout charge',reason]);
    return {hours:timing.hours,amount:charge.total};
  });
  res.status(201).json({charge:result});
}));
/** Front desk: add an incidental charge (minibar, damage, extra service) to an in-house stay. */
trackingRouter.post('/reservations/:id/charges',requireStaff,route(async(req,res)=>{
  const id=uuid.parse(req.params.id);
  const data=z.object({description:text(200).min(2),amount:money}).parse(req.body);
  const result=await transaction(async(c)=>{
    const r=await lockedReservation(c,id,req.user);
    if(r.reservation_type!=='hotel'||!canManageType(req.user!.role,'hotel')) throw new HttpError(404,'Reservation not found.');
    if(r.status!=='checked_in') throw new HttpError(409,'Charges can be added only while the guest is checked in.');
    // Same tax and service rates as other room charges (late checkout, overdue checkout).
    const settings=(await c.query('SELECT tax_rate,service_fee_rate FROM hotel_settings WHERE id=1')).rows[0];
    const charge=calculateHotelTotals(data.amount,Number(settings.tax_rate),Number(settings.service_fee_rate));
    await c.query('UPDATE reservations SET subtotal_amount=subtotal_amount+$1,tax_amount=tax_amount+$2,service_fee_amount=service_fee_amount+$3,total_amount=total_amount+$4,updated_at=now() WHERE id=$5',[charge.subtotal,charge.tax,charge.serviceFee,charge.total,id]);
    await c.query("UPDATE invoices SET subtotal_amount=subtotal_amount+$1,tax_amount=tax_amount+$2,service_fee_amount=service_fee_amount+$3,total_amount=total_amount+$4,status='issued',paid_at=NULL WHERE reservation_id=$5",[charge.subtotal,charge.tax,charge.serviceFee,charge.total,id]);
    const reason=`${data.description}: ${charge.total.toFixed(2)} PHP added to the room bill.`;
    await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[id,r.status,'room_charge',reason,req.user!.id]);
    await notifyGuest(c,r,'Charge added to your stay',reason);
    await audit(c,req.user!.id,'room_charge','reservation',id,`${r.reservation_reference}: ${reason}`);
    return {description:data.description,amount:charge.total};
  });
  res.status(201).json({charge:result});
}));
trackingRouter.patch(
  '/reservations/:id/status',
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z.object({ status: text(30).min(1), reason: text(1000).default('') }).parse(req.body);
    await expireHolds();
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (req.user!.role !== 'customer' && !canManageType(req.user!.role, r.reservation_type))
        throw new HttpError(404, 'Reservation not found.');
      if (!allowedActions(r.reservation_type, r.status, req.user!.role).includes(data.status))
        throw new HttpError(409, 'This status change is not allowed. Refresh the reservation.');
      if (r.status === 'pending' && new Date(r.hold_expires_at).getTime() <= Date.now())
        throw new HttpError(409, 'The hold expired. Please book again.');
      if (data.status === 'cancelled' && !data.reason)
        throw new HttpError(400, 'Please provide a cancellation reason.');
      const schedule =
        r.reservation_type === 'hotel'
          ? await c.query('SELECT check_in::text AS day FROM hotel_reservations WHERE reservation_id=$1', [
              id,
            ])
          : await c.query(
              'SELECT reservation_date::text AS day,start_time::text AS time FROM restaurant_reservations WHERE reservation_id=$1',
              [id],
            );
      const current = (
        await c.query("SELECT CURRENT_DATE::text AS day,to_char(LOCALTIME,'HH24:MI:SS') AS time")
      ).rows[0];
      const visit = schedule.rows[0];
      const policy =
        r.reservation_type === 'hotel'
          ? (await c.query('SELECT * FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0]
          : (await c.query('SELECT * FROM restaurant_settings WHERE id=1 FOR UPDATE')).rows[0];
      if (['checked_in', 'arrived', 'seated', 'no_show'].includes(data.status) && visit.day > current.day)
        throw new HttpError(400, 'Arrival and no-show actions are available on the reservation date.');
      if (
        data.status === 'checked_in' &&
        r.reservation_type === 'hotel' &&
        visit.day === current.day &&
        current.time < String(policy.check_in_time)
      ) {
        if (req.user!.role === 'customer')
          throw new HttpError(400, `Hotel check-in starts at ${String(policy.check_in_time).slice(0,5)}. Please contact the front desk for early check-in.`);
        if (!data.reason.trim()) data.reason = 'Early check-in approved by staff at the front desk.';
      }
      if (data.status === 'no_show') {
        const grace = r.reservation_type === 'hotel'
          ? await c.query(
              `SELECT timezone('Asia/Manila',now()) >=
                (h.check_in + s.check_in_time + (s.no_show_grace_minutes * interval '1 minute')) AS passed
               FROM hotel_reservations h CROSS JOIN hotel_settings s WHERE h.reservation_id=$1`,
              [id],
            )
          : await c.query(
              `SELECT timezone('Asia/Manila',now()) >=
                (d.reservation_date + d.start_time + (s.no_show_grace_minutes * interval '1 minute')) AS passed
               FROM restaurant_reservations d CROSS JOIN restaurant_settings s WHERE d.reservation_id=$1`,
              [id],
            );
        if (!grace.rows[0]?.passed)
          throw new HttpError(400, `The no-show grace period has not passed yet (${policy.no_show_grace_minutes} minutes).`);
      }
      if (data.status === 'cancelled' && req.user!.role === 'customer' && r.status !== 'pending' && r.reservation_type === 'restaurant') {
        const cutoff = (
          await c.query(
            `SELECT (d.reservation_date + d.start_time - (s.cancellation_notice_hours * interval '1 hour')) <= timezone('Asia/Manila', now()) AS closed
             FROM restaurant_reservations d CROSS JOIN restaurant_settings s WHERE d.reservation_id=$1`,
            [id],
          )
        ).rows[0];
        if (cutoff?.closed) throw new HttpError(409, 'The cancellation deadline has passed. Please contact the front desk.');
      }
      if (req.user!.role === 'customer' && visit.day < current.day)
        throw new HttpError(400, 'Please contact reception to change a past reservation.');
      if (data.status === 'checked_out') {
        // Being past the checkout time never blocks checkout. The overdue fee is optional:
        // staff apply it themselves through POST /reservations/:id/overdue-charge, and only
        // when the hotel has an hourly late-checkout rate configured.
        const balance = await c.query(
          `SELECT r.total_amount-coalesce((SELECT sum(amount) FROM payments WHERE reservation_id=r.id),0)+coalesce((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=r.id),0) AS due FROM reservations r WHERE r.id=$1`,
          [id],
        );
        if (Number(balance.rows[0].due) > 0)
          throw new HttpError(409, 'Record the outstanding payment before checking out.');
      }
      if (data.status === 'seated') {
        const assigned = (await c.query('SELECT table_id FROM restaurant_reservations WHERE reservation_id=$1 FOR UPDATE',[id])).rows[0];
        if (!assigned?.table_id) throw new HttpError(409,'Assign a table before seating this party.');
        await c.query('SELECT id FROM dining_tables WHERE id=$1 FOR UPDATE',[assigned.table_id]);
        const occupied = await c.query("SELECT 1 FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id WHERE d.table_id=$1 AND r.status='seated' AND r.id<>$2",[assigned.table_id,id]);
        if (occupied.rowCount) throw new HttpError(409,'This table is occupied. Release it or assign another table.');
        await c.query("UPDATE restaurant_reservations SET table_assignment_status='confirmed',table_assigned_by=$2 WHERE reservation_id=$1",[id,req.user!.id]);
      }
      if (data.status === 'completed' && r.reservation_type === 'restaurant') {
        const settled = await c.query(`SELECT i.status,
          i.total_amount-coalesce((SELECT sum(p.amount) FROM payments p WHERE p.reservation_id=$1),0)
          +coalesce((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=$1),0) AS due
          FROM invoices i WHERE i.reservation_id=$1 FOR UPDATE`,[id]);
        if (!settled.rows[0] || settled.rows[0].status !== 'paid' || Number(settled.rows[0].due)>0)
          throw new HttpError(409,'Settle the dining check and record payment before completing the visit.');
      }
      if (data.status==='confirmed' && r.reservation_type==='hotel') {
        const captured=await c.query(`SELECT coalesce((SELECT sum(amount) FROM payments WHERE reservation_id=$1),0)
          -coalesce((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=$1),0) AS paid`,[id]);
        if(Number(captured.rows[0].paid)<Number(r.deposit_amount)) throw new HttpError(409,'A deposit or full payment is required before confirming the room.');
      }
      if (data.status === 'checked_in') {
        const assigned = (await c.query('SELECT room_id,inventory_room_id,check_in::text AS check_in FROM hotel_reservations WHERE reservation_id=$1 FOR UPDATE', [id])).rows[0];
        let roomId = assigned.room_id as string | null;
        if (!roomId && assigned.inventory_room_id) {
          // Every booking already holds a specific room (inventory_room_id). Promote it to the
          // assigned room when it can take the guest, so check-in never asks the desk to assign
          // a room the booking owns. A held room that is dirty, in maintenance, or out of
          // service stays unassigned and the desk picks an equivalent room instead.
          const held = (await c.query('SELECT status,housekeeping_status FROM rooms WHERE id=$1 FOR UPDATE', [assigned.inventory_room_id])).rows[0];
          if (held && held.status === 'available' && ['clean', 'inspected'].includes(held.housekeeping_status)) {
            await c.query('UPDATE hotel_reservations SET room_id=$2 WHERE reservation_id=$1', [id, assigned.inventory_room_id]);
            await c.query('INSERT INTO hotel_room_assignments(reservation_id,room_id,assigned_by,reason) VALUES($1,$2,$3,$4)',
              [id, assigned.inventory_room_id, req.user!.id, 'Held room confirmed at check-in']);
            roomId = assigned.inventory_room_id;
          }
        }
        if (!roomId) throw new HttpError(409, assigned.inventory_room_id
          ? 'The held room is not ready. Assign another clean room or finish housekeeping first.'
          : 'Assign a physical room before check-in.');
        const room = (await c.query('SELECT status,housekeeping_status FROM rooms WHERE id=$1 FOR UPDATE',[roomId])).rows[0];
        if (room.status!=='available'||!['clean','inspected'].includes(room.housekeeping_status))
          throw new HttpError(409,'The assigned room is not ready. Assign another clean room or finish housekeeping first.');
        await c.query('SELECT id FROM rooms WHERE id=$1 FOR UPDATE', [roomId]);
        const roomState = (await c.query('SELECT status,housekeeping_status FROM rooms WHERE id=$1', [roomId])).rows[0];
        if (roomState.status !== 'available' || !['clean', 'inspected'].includes(roomState.housekeeping_status))
          throw new HttpError(409, 'The assigned room is unavailable.');
        const occupied = await c.query(
          "SELECT 1 FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id=$1 AND r.status='checked_in' AND r.id<>$2",
          [roomId, id],
        );
        if (occupied.rowCount)
          throw new HttpError(
            409,
            'The previous guest is still checked in to this room. Check them out first.',
          );
      }
      await c.query(
        `UPDATE reservations SET status=$1,updated_at=now(),hold_expires_at=NULL,cancelled_at=CASE WHEN $1='cancelled' THEN now() ELSE cancelled_at END,cancellation_reason=CASE WHEN $1='cancelled' THEN $2 ELSE cancellation_reason END WHERE id=$3`,
        [data.status, data.reason, id],
      );
      if(r.reservation_type==='hotel'&&['checked_out','cancelled','no_show','expired'].includes(data.status))
        await c.query('UPDATE hotel_room_assignments SET released_at=now() WHERE reservation_id=$1 AND released_at IS NULL',[id]);
      const field: Record<string, string> = {
        checked_in: 'checked_in_at',
        checked_out: 'checked_out_at',
        arrived: 'arrived_at',
        seated: 'seated_at',
        completed: 'completed_at',
      };
      if (field[data.status])
        await c.query(
          `UPDATE ${r.reservation_type === 'hotel' ? 'hotel_reservations' : 'restaurant_reservations'} SET ${field[data.status]}=now() WHERE reservation_id=$1`,
          [id],
        );
      if (data.status === 'checked_out' && r.reservation_type === 'hotel') {
        const roomId = (await c.query('SELECT room_id FROM hotel_reservations WHERE reservation_id=$1', [id])).rows[0].room_id;
        await c.query(
          "UPDATE rooms SET status='needs_preparation',housekeeping_status='dirty',housekeeping_updated_at=now() WHERE id=$1 AND status='available'",
          [roomId],
        );
        const invoice = (await c.query('SELECT id FROM invoices WHERE reservation_id=$1 FOR UPDATE', [id])).rows[0];
        if (invoice) {
          await c.query(
            "UPDATE invoices SET subtotal_amount=$1,tax_amount=$2,service_fee_amount=$3,total_amount=$4,status='paid',paid_at=now() WHERE id=$5",
            [r.subtotal_amount, r.tax_amount, r.service_fee_amount, r.total_amount, invoice.id],
          );
        } else {
          await c.query(
            "INSERT INTO invoices(reservation_id,invoice_number,subtotal_amount,tax_amount,service_fee_amount,total_amount,status,paid_at) VALUES($1,$2,$3,$4,$5,$6,'paid',now())",
            [id, `INV-${randomBytes(6).toString('hex').toUpperCase()}`, r.subtotal_amount, r.tax_amount, r.service_fee_amount, r.total_amount],
          );
        }
      }
      const reason = data.reason || `Reservation ${data.status.replaceAll('_', ' ')}.`;
      await recordStatus(c, r, data.status, reason, req.user!.id);
      if (r.reservation_type === 'hotel' && (data.status === 'cancelled' || data.status === 'no_show'))
        await createTerminalRefundTicket(c, id, req.user!.id, data.status, reason);
      if (req.user!.role !== 'customer')
        await audit(
          c,
          req.user!.id,
          'status_change',
          'reservation',
          id,
          `${r.reservation_reference}: ${r.status} → ${data.status}. ${data.reason}`,
        );
    });
    res.json({ ok: true });
  }),
);
trackingRouter.patch(
  '/reservations/:id/schedule',
  requireUser,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    await expireHolds();
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      const customer = req.user!.role === 'customer';
      if (!customer && !canManageType(req.user!.role, r.reservation_type))
        throw new HttpError(404, 'Reservation not found.');
      if (customer && r.user_id !== req.user!.id) throw new HttpError(404, 'Reservation not found.');
      if (customer && !['confirmed', 'checked_in'].includes(r.status))
        throw new HttpError(409, 'Only confirmed or checked-in bookings can be changed online.');
      if (!['pending', 'confirmed', 'checked_in'].includes(r.status))
        throw new HttpError(409, 'Only pending, confirmed, or checked-in reservations can be rescheduled.');
      if (r.status === 'pending' && (!r.hold_expires_at || new Date(r.hold_expires_at).getTime() <= Date.now()))
        throw new HttpError(409, 'The hold expired. Please confirm the reservation again before rescheduling.');

      if (r.reservation_type === 'hotel') {
        const data = z.object({ check_in: date, check_out: date }).parse(req.body);
        const current = (
          await c.query(
            'SELECT room_id,room_type_id,guest_count,check_in::text AS check_in,check_out::text AS check_out,price_per_night,nightly_rates,quoted_tax_rate,quoted_service_rate FROM hotel_reservations WHERE reservation_id=$1 FOR UPDATE',
            [id],
          )
        ).rows[0];
        const stayNights = await validateStay(c, data.check_in, data.check_out);
        if (!stayNights) throw new HttpError(400, 'Choose a future stay between 1 and 30 nights.');
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[current.room_type_id]);
        const inventoryRoomId = await findInventoryRoom(c,current.room_type_id,data.check_in,data.check_out,current.guest_count,id,current.room_id);
        if (!inventoryRoomId)
          throw new HttpError(409,'No room is available throughout the new dates.');
        if(current.room_id && r.status !== 'checked_in'){
          const room = (await c.query('SELECT id,status,housekeeping_status FROM rooms WHERE id=$1 FOR UPDATE', [current.room_id])).rows[0];
          if (!room || room.status !== 'available' || !['clean', 'inspected'].includes(room.housekeeping_status))
            throw new HttpError(409, 'The assigned room is currently not sellable. Contact the front desk to change rooms.');
          if (!(await roomAvailable(c, current.room_id, data.check_in, data.check_out, id)))
            throw new HttpError(409, 'That room is not available for the new dates. Choose another date range.');
        }
        const billing = (await c.query('SELECT tax_rate,service_fee_rate FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0];
        // Keep the booked rates: the same number of nights costs the same; otherwise the booked average nightly rate.
        const booked: number[] | null = Array.isArray(current.nightly_rates) ? current.nightly_rates.map(Number) : null;
        const roomCharges = booked && booked.length === stayNights
          ? booked.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100
          : Number(current.price_per_night) * stayNights;
        const totals = calculateHotelTotals(roomCharges, Number(current.quoted_tax_rate ?? billing.tax_rate), Number(current.quoted_service_rate ?? billing.service_fee_rate));
        const captured = (await c.query(
          `SELECT coalesce((SELECT sum(amount) FROM payments WHERE reservation_id=$1),0)-coalesce((SELECT sum(f.refund_amount) FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=$1),0) AS amount`, [id],
        )).rows[0];
        if (Number(captured.amount) > totals.total)
          throw new HttpError(409, 'The new total is below the amount already collected. Contact the front desk to arrange the difference or refund.');
        await c.query('UPDATE hotel_reservations SET check_in=$1,check_out=$2,inventory_room_id=$4,nightly_rates=CASE WHEN $5 THEN nightly_rates END WHERE reservation_id=$3', [data.check_in, data.check_out, id, inventoryRoomId, Boolean(booked && booked.length === stayNights)]);
        const deposit = Math.min(totals.total, Number(current.price_per_night));
        await c.query('UPDATE reservations SET subtotal_amount=$1,tax_amount=$2,service_fee_amount=$3,total_amount=$4,deposit_amount=$5,updated_at=now() WHERE id=$6', [totals.subtotal, totals.tax, totals.serviceFee, totals.total, deposit, id]);
        await c.query(
          `UPDATE invoices SET subtotal_amount=$1,tax_amount=$2,service_fee_amount=$3,total_amount=$4,status=$5,
           paid_at=CASE WHEN $5='paid' THEN coalesce(paid_at,now()) ELSE NULL END WHERE reservation_id=$6 AND status<>'void'`,
          [totals.subtotal, totals.tax, totals.serviceFee, totals.total, Math.round(Number(captured.amount) * 100) >= Math.round(totals.total * 100) ? 'paid' : 'issued', id],
        );
        await c.query(
          'INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',
          [id, r.status, 'schedule_changed', `Stay dates changed from ${current.check_in}–${current.check_out} to ${data.check_in}–${data.check_out}. Updated total: ${totals.total.toFixed(2)} PHP.`, req.user!.id],
        );
        const message = `Your hotel stay was moved to ${data.check_in}–${data.check_out}. Updated total: ${totals.total.toFixed(2)} PHP.`;
        if (!customer) await audit(c, req.user!.id, 'reschedule', 'reservation', id, `${r.reservation_reference}: ${message}`);
        await notifyGuest(c, r, 'Stay dates changed', message);
        await notifyReservationTeam(c, r, 'Stay dates changed', message);
      } else {
        const data = z.object({ reservation_date: date, start_time: time }).parse(req.body);
        const currentReservation = (
          await c.query(
            'SELECT reservation_date::text AS reservation_date,start_time::text AS start_time,guest_count,table_id FROM restaurant_reservations WHERE reservation_id=$1 FOR UPDATE',
            [id],
          )
        ).rows[0];
        const settings = (await c.query('SELECT * FROM restaurant_settings WHERE id=1 FOR UPDATE')).rows[0];
        const duration = Number(settings.reservation_duration_minutes);
        const now = (await c.query("SELECT CURRENT_DATE::text AS today,to_char(LOCALTIME,'HH24:MI') AS time")).rows[0];
        const start = minutes(data.start_time);
        const end = clock(start + duration);
        if (
          data.reservation_date < now.today ||
          (data.reservation_date === now.today && data.start_time <= now.time)
        )
          throw new HttpError(400, 'Choose a future dining time.');
        if (!fitsOperatingHours(data.start_time, settings) || start % 30 !== 0)
          throw new HttpError(400, 'Choose a start time inside restaurant operating hours, every 30 minutes.');

        const tables = (
          await c.query<DiningTable>(
            'SELECT * FROM dining_tables WHERE active=true AND capacity >= $1 ORDER BY capacity,name FOR UPDATE',
            [currentReservation.guest_count],
          )
        ).rows;
        const bookings = (
          await c.query<TableBooking>(
            `SELECT d.table_id,d.start_time,d.end_time,to_char(d.completed_at,'HH24:MI') AS completed_time
             FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
             WHERE d.reservation_date=$1 AND r.id<>$2 AND
             (r.status IN ('confirmed','arrived','seated','completed') OR
              (r.status='pending' AND r.hold_expires_at>now()))`,
            [data.reservation_date, id],
          )
        ).rows;
        const table =
          tables.find(
            (candidate) => candidate.id === currentReservation.table_id && tableFree(bookings, candidate.id, start, start + duration),
          ) ?? tables.find((candidate) => tableFree(bookings, candidate.id, start, start + duration));
        if (!table) throw new HttpError(409, 'No table is available at the new time. Choose another time.');
        const occupied = await peakOccupancy(c, data.reservation_date, data.start_time, end, id);
        if (occupied + currentReservation.guest_count > settings.max_capacity)
          throw new HttpError(409, 'That time is at the restaurant capacity limit. Choose another time.');
        await c.query(
          `UPDATE restaurant_reservations SET reservation_date=$1,start_time=$2,end_time=$3,table_id=$4,
             table_assignment_status=CASE WHEN $6::boolean OR table_id<>$4 THEN 'provisional' ELSE table_assignment_status END,
             table_assigned_by=CASE WHEN $6::boolean OR table_id<>$4 THEN NULL ELSE table_assigned_by END WHERE reservation_id=$5`,
          [data.reservation_date, data.start_time, end, table.id, id, customer],
        );
        await c.query('UPDATE reservations SET updated_at=now() WHERE id=$1', [id]);
        await c.query(
          'INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',
          [id, r.status, 'schedule_changed', `Dining time changed from ${currentReservation.reservation_date} at ${currentReservation.start_time.slice(0, 5)} to ${data.reservation_date} at ${data.start_time}.`, req.user!.id],
        );
        const message = `Your dining visit was moved to ${data.reservation_date} at ${data.start_time}.`;
        if (!customer) await audit(c, req.user!.id, 'reschedule', 'reservation', id, `${r.reservation_reference}: ${message}`);
        await notifyGuest(c, r, 'Table booking changed', message);
        await notifyReservationTeam(c, r, 'Table booking changed', message);
      }
    });
    res.json({ ok: true });
  }),
);
trackingRouter.patch(
  '/reservations/:id/edit',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z
      .object({
        contact_name: text(160).min(2),
        contact_email: z.email().max(254),
        contact_phone: text(18).regex(/^\+63[0-9 ]{9,14}$/, 'Use a Philippine number beginning with +63'),
        special_requests: text(2000),
        guest_count: z.number().int().min(1).max(500).optional(),
        room_id: uuid.optional(),
        table_id: uuid.nullable().optional(),
      })
      .parse(req.body);
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (!canManageType(req.user!.role, r.reservation_type))
        throw new HttpError(404, 'Reservation not found.');
      if (['cancelled', 'expired', 'no_show', 'checked_out', 'completed'].includes(r.status))
        throw new HttpError(409, 'This reservation is closed and cannot be edited.');
      let assignmentNotice: { title: string; body: string } | null = null;
      if (r.reservation_type === 'hotel') {
        const current = (
          await c.query(
            'SELECT h.*,h.check_in::text AS arrival_date FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.reservation_id=$1 FOR UPDATE',
            [id],
          )
        ).rows[0];
        const guestCount = data.guest_count ?? current.guest_count;
        const roomId = data.room_id ?? current.room_id;
        if (r.status === 'checked_in' && (roomId !== current.room_id || guestCount !== current.guest_count))
          throw new HttpError(409, 'Room assignment and guest count cannot change after check-in.');
        const type=(await c.query('SELECT capacity FROM room_types WHERE id=$1',[current.room_type_id])).rows[0];
        if(!type||guestCount>type.capacity)throw new HttpError(409,'The booked room category cannot accommodate this party size.');
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[current.room_type_id]);
        const inventoryRoomId = r.status==='checked_in' ? roomId : await findInventoryRoom(c,current.room_type_id,current.check_in,current.check_out,guestCount,id,roomId);
        if (!inventoryRoomId) throw new HttpError(409,'No room is available throughout this stay.');
        const room = roomId ? (await c.query('SELECT * FROM rooms WHERE id=$1 FOR UPDATE', [roomId])).rows[0] : null;
        if(roomId&&(!room||room.room_type_id!==current.room_type_id||room.status!=='available'||room.capacity<guestCount||!['clean','inspected'].includes(room.housekeeping_status)))
          throw new HttpError(409, 'The selected room is unavailable or cannot fit this party.');
        if (r.status !== 'checked_in' && roomId && !(await roomAvailable(c, roomId, current.check_in, current.check_out, id)))
          throw new HttpError(409, 'The selected room is not available for these dates.');
        const billing = (await c.query('SELECT tax_rate,service_fee_rate FROM hotel_settings WHERE id=1 FOR UPDATE')).rows[0];
        const nights = await validateStay(c, current.check_in, current.check_out);
        const totals = r.status === 'checked_in'
          ? { subtotal: Number(r.subtotal_amount), tax: Number(r.tax_amount), serviceFee: Number(r.service_fee_amount), total: Number(r.total_amount) }
          : calculateHotelTotals(
              // Booked nightly rates when recorded, so a stay that spans a rate change keeps its exact price.
              Array.isArray(current.nightly_rates) && current.nightly_rates.length === Number(nights ?? 1)
                ? current.nightly_rates.reduce((sum: number, value: unknown) => sum + Math.round(Number(value) * 100), 0) / 100
                : Number(current.price_per_night) * Number(nights ?? 1),
              Number(current.quoted_tax_rate ?? billing.tax_rate), Number(current.quoted_service_rate ?? billing.service_fee_rate));
        await c.query(
          'UPDATE reservations SET contact_name=$1,contact_email=$2,contact_phone=$3,subtotal_amount=$4,tax_amount=$5,service_fee_amount=$6,total_amount=$7,updated_at=now() WHERE id=$8',
          [data.contact_name, data.contact_email, data.contact_phone, totals.subtotal, totals.tax, totals.serviceFee, totals.total, id],
        );
        await c.query(
          'UPDATE hotel_reservations SET room_id=$1,guest_count=$2,price_per_night=$3,special_requests=$4,inventory_room_id=$6 WHERE reservation_id=$5',
          [roomId, guestCount, current.price_per_night, data.special_requests, id, inventoryRoomId],
        );
        if (roomId !== current.room_id && roomId) {
          await c.query('UPDATE hotel_room_assignments SET released_at=now() WHERE reservation_id=$1 AND released_at IS NULL',[id]);
          await c.query('INSERT INTO hotel_room_assignments(reservation_id,room_id,assigned_by,reason) VALUES($1,$2,$3,$4)',[id,room.id,req.user!.id,'Staff edited room assignment']);
          assignmentNotice = {
            title: 'Room assignment updated',
            body: `Room ${room.room_number} is now assigned to your booking.`,
          };
        }
      } else {
        const current = (
          await c.query('SELECT * FROM restaurant_reservations WHERE reservation_id=$1 FOR UPDATE', [id])
        ).rows[0];
        const settings = (await c.query('SELECT * FROM restaurant_settings WHERE id=1 FOR UPDATE')).rows[0];
        const guestCount = data.guest_count ?? current.guest_count;
        if (guestCount > settings.max_guest_per_booking) throw new HttpError(400, 'Party size exceeds the restaurant limit.');
        const requestedTableId = data.table_id ?? current.table_id;
        const tables = (
          await c.query<DiningTable>(
            'SELECT * FROM dining_tables WHERE active=true AND ($1::uuid IS NULL OR id=$1) AND capacity >= $2 ORDER BY capacity,name FOR UPDATE',
            [requestedTableId ?? null, guestCount],
          )
        ).rows;
        const bookings = (
          await c.query<TableBooking>(
            `SELECT d.table_id,d.start_time,d.end_time,to_char(d.completed_at,'HH24:MI') AS completed_time
             FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id
             WHERE d.reservation_date=$1 AND r.id<>$2 AND
             (r.status IN ('confirmed','arrived','seated','completed') OR
              (r.status='pending' AND r.hold_expires_at>now()))`,
            [current.reservation_date, id],
          )
        ).rows;
        const start = minutes(current.start_time);
        const end = minutes(current.end_time);
        const table = tables.find((candidate) => tableFree(bookings, candidate.id, start, end));
        if (!table) throw new HttpError(409, 'No suitable table is available for the updated party size.');
        await c.query('UPDATE reservations SET contact_name=$1,contact_email=$2,contact_phone=$3,updated_at=now() WHERE id=$4', [data.contact_name, data.contact_email, data.contact_phone, id]);
        await c.query("UPDATE restaurant_reservations SET guest_count=$1,table_id=$2,special_requests=$3,table_assignment_status='confirmed',table_assigned_by=$4 WHERE reservation_id=$5", [guestCount, table.id, data.special_requests,req.user!.id, id]);
        if (table.id !== current.table_id)
          assignmentNotice = {
            title: 'Table assignment updated',
            body: `${table.name} is now assigned to your booking.`,
          };
      }
      await audit(c, req.user!.id, 'edit_reservation', 'reservation', id, `${r.reservation_reference}: reservation details updated.`);
      await notifyGuest(c, r, assignmentNotice?.title ?? 'Reservation updated',
        assignmentNotice?.body ?? 'Your booking details were updated by staff.');
      await notifyReservationTeam(c, r, 'Reservation updated', 'Booking details were updated.');
    });
    res.json({ ok: true });
  }),
);
trackingRouter.post(
  '/reservations/:id/refund-tickets',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z.object({ amount: money, reason: text(500).min(3) }).parse(req.body);
    const ticket = await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (!canManageType(req.user!.role, r.reservation_type)) throw new HttpError(404, 'Reservation not found.');
      if (!['cancelled', 'no_show', 'checked_out', 'completed'].includes(r.status))
        throw new HttpError(409, 'A refund can only be requested after a reservation has ended.');
      const payments = (await c.query(
        `SELECT p.id,p.amount,
          coalesce((SELECT sum(refund_amount) FROM refunds WHERE payment_id=p.id),0) AS returned,
          coalesce((SELECT sum(a.amount) FROM refund_ticket_allocations a JOIN refund_tickets t ON t.id=a.ticket_id
            WHERE a.payment_id=p.id AND t.status IN ('requested','processing')),0) AS reserved
         FROM payments p WHERE p.reservation_id=$1 ORDER BY p.paid_at,p.created_at,p.id FOR UPDATE`, [id],
      )).rows;
      let remaining = Math.round(data.amount * 100);
      const totalAvailable = payments.reduce((sum, payment) => sum + Math.max(0,
        Math.round((Number(payment.amount) - Number(payment.returned) - Number(payment.reserved)) * 100)), 0);
      if (remaining > totalAvailable) throw new HttpError(409, 'The refund exceeds the amount collected and not already refunded or reserved.');
      const ticketReference = `RFT-${randomBytes(6).toString('hex').toUpperCase()}`;
      const created = (await c.query(
        `INSERT INTO refund_tickets(reservation_id,ticket_reference,requested_amount,refund_reason,requested_by)
         VALUES($1,$2,$3,$4,$5) RETURNING *`, [id, ticketReference, data.amount, data.reason, req.user!.id],
      )).rows[0];
      for (const payment of payments) {
        if (!remaining) break;
        const available = Math.max(0, Math.round((Number(payment.amount) - Number(payment.returned) - Number(payment.reserved)) * 100));
        const allocation = Math.min(remaining, available);
        if (allocation > 0) {
          await c.query('INSERT INTO refund_ticket_allocations(ticket_id,payment_id,amount) VALUES($1,$2,$3)', [created.id, payment.id, allocation / 100]);
          remaining -= allocation;
        }
      }
      await notifyGuest(c, r, 'Refund request received', `${ticketReference}: ${data.amount.toFixed(2)} PHP is being reviewed.`);
      await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[id,r.status,'refund_requested',`${ticketReference}: ${data.amount.toFixed(2)} PHP requested.`,req.user!.id]);
      await audit(c, req.user!.id, 'refund_ticket_create', 'reservation', id, `${ticketReference}: ${data.amount} PHP requested. ${data.reason}`);
      return created;
    });
    res.status(201).json({ ticket });
  }),
);
trackingRouter.post(
  '/reservations/:id/dining-check',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z.object({
      external_reference: text(100).min(3),
      subtotal: z.number().min(0).max(1000000).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001),
      note: text(1000).default(''),
      benefit: z.object({
        kind: z.enum(['senior','pwd']),
        eligible_count: z.number().int().min(1).max(12),
        tax_amount: z.number().min(0).max(1000000),
        service_fee_amount: z.number().min(0).max(1000000),
        discount_amount: z.number().min(0).max(1000000),
        vat_exempt_amount: z.number().min(0).max(1000000),
      }).optional(),
    }).parse(req.body);
    const check = await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (r.reservation_type !== 'restaurant' || !canManageType(req.user!.role, r.reservation_type))
        throw new HttpError(404, 'Dining reservation not found.');
      if (!['confirmed', 'arrived', 'seated', 'completed'].includes(r.status))
        throw new HttpError(409, 'A dining check can be opened after the reservation is confirmed.');
      const party=(await c.query('SELECT guest_count FROM restaurant_reservations WHERE reservation_id=$1 FOR UPDATE', [id])).rows[0];
      const priorPayments = (await c.query('SELECT coalesce(sum(amount),0) AS amount FROM payments WHERE reservation_id=$1', [id])).rows[0];
      const refunded = (await c.query('SELECT coalesce(sum(f.refund_amount),0) AS amount FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=$1', [id])).rows[0];
      const captured = Number(priorPayments.amount) - Number(refunded.amount);
      const settings = (await c.query('SELECT tax_rate,service_fee_rate FROM restaurant_settings WHERE id=1')).rows[0];
      const ordinary = calculateHotelTotals(data.subtotal, Number(settings.tax_rate), Number(settings.service_fee_rate));
      if(data.benefit && (data.benefit.eligible_count>party.guest_count || data.benefit.discount_amount<=0 ||
        Math.round(data.benefit.discount_amount*100)>Math.round(data.subtotal*20) ||
        data.benefit.tax_amount>ordinary.tax || data.benefit.vat_exempt_amount>ordinary.tax ||
        data.benefit.service_fee_amount>ordinary.serviceFee ||
        [data.benefit.tax_amount,data.benefit.service_fee_amount,data.benefit.discount_amount,data.benefit.vat_exempt_amount].some(value=>Math.abs(value*100-Math.round(value*100))>0.00001)))
        throw new HttpError(400,'The POS benefit breakdown is invalid for this party and subtotal.');
      const totals=data.benefit ? {
        subtotal:data.subtotal,tax:data.benefit.tax_amount,serviceFee:data.benefit.service_fee_amount,
        total:Math.round((data.subtotal+data.benefit.tax_amount+data.benefit.service_fee_amount-data.benefit.discount_amount)*100)/100,
      } : ordinary;
      if(totals.total<0) throw new HttpError(400,'The POS total cannot be negative.');
      if (Math.round(totals.total * 100) < Math.round(captured * 100))
        throw new HttpError(409, 'The check total cannot be lower than the amount already collected.');
      const lockedInvoice = (await c.query('SELECT status FROM invoices WHERE reservation_id=$1 FOR UPDATE', [id])).rows[0];
      if (lockedInvoice?.status === 'paid')
        throw new HttpError(409, 'A settled dining check cannot be changed. Record an adjustment or refund through the authorized POS.');
      await c.query(
        `UPDATE reservations SET subtotal_amount=$1,tax_amount=$2,service_fee_amount=$3,total_amount=$4,benefit=$6,updated_at=now() WHERE id=$5`,
        [totals.subtotal, totals.tax, totals.serviceFee, totals.total, id,data.benefit?JSON.stringify({kind:data.benefit.kind,eligible_count:data.benefit.eligible_count,discount_amount:data.benefit.discount_amount,vat_exempt_amount:data.benefit.vat_exempt_amount,source:'external_pos',external_reference:data.external_reference}):null],
      );
      await c.query(
        `UPDATE restaurant_reservations SET check_note=$1,check_updated_by=$2,check_updated_at=now() WHERE reservation_id=$3`,
        [data.note, req.user!.id, id],
      );
      await c.query('UPDATE restaurant_reservations SET external_check_reference=$2 WHERE reservation_id=$1',[id,data.external_reference]);
      const invoiceNumber = `DIN-${randomBytes(6).toString('hex').toUpperCase()}`;
      const invoice = (await c.query(
        `INSERT INTO invoices(reservation_id,invoice_number,subtotal_amount,tax_amount,service_fee_amount,total_amount,status,paid_at)
         VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $6::numeric=0 THEN 'paid' ELSE 'issued' END,CASE WHEN $6::numeric=0 THEN now() ELSE NULL END)
         ON CONFLICT(reservation_id) DO UPDATE SET subtotal_amount=EXCLUDED.subtotal_amount,tax_amount=EXCLUDED.tax_amount,
           service_fee_amount=EXCLUDED.service_fee_amount,total_amount=EXCLUDED.total_amount,
           status=CASE WHEN EXCLUDED.total_amount=0 OR invoices.status='paid' THEN 'paid' ELSE 'issued' END,
           paid_at=CASE WHEN EXCLUDED.total_amount=0 THEN now() WHEN invoices.status='paid' THEN invoices.paid_at ELSE NULL END
         RETURNING *`,
        [id, invoiceNumber, totals.subtotal, totals.tax, totals.serviceFee, totals.total],
      )).rows[0];
      await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[id,r.status,'dining_check_updated',`Dining check updated. Total: ${totals.total.toFixed(2)} PHP.`,req.user!.id]);
      await audit(c, req.user!.id, 'dining_check_update', 'reservation', id,
        `${r.reservation_reference}: dining check set to ${totals.total} PHP.`);
      return { subtotal: totals.subtotal, tax: totals.tax, service_fee: totals.serviceFee, total: totals.total, note: data.note, invoice };
    });
    res.json({ check });
  }),
);
trackingRouter.post(
  '/reservations/:id/payments',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z
      .object({
        amount: money,
        payment_method: z.enum(['cash', 'bank_transfer', 'external_card']),
        transaction_reference: text(100).min(3),
      })
      .parse(req.body);
    await transaction(async (c) => {
      const r = await lockedReservation(c, id, req.user);
      if (!canManageType(req.user!.role, r.reservation_type))
        throw new HttpError(404, 'Reservation not found.');
      if (!['confirmed', 'checked_in', 'arrived', 'seated', 'completed'].includes(r.status))
        throw new HttpError(409, 'Payments are accepted only for active hotel stays or confirmed dining checks.');
      const paid = await c.query(
        'SELECT coalesce(sum(amount),0) AS n FROM payments WHERE reservation_id=$1',
        [id],
      );
      const refunds = await c.query(
        'SELECT coalesce(sum(f.refund_amount),0) AS amount FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.reservation_id=$1',
        [id],
      );
      const paidNet = Number(paid.rows[0].n) - Number(refunds.rows[0].amount);
      if (r.reservation_type === 'restaurant' && !await c.query('SELECT 1 FROM invoices WHERE reservation_id=$1', [id]).then((q) => q.rowCount))
        throw new HttpError(409, 'Create a dining check before recording a payment.');
      if (Math.round(data.amount * 100) > Math.round((Number(r.total_amount) - paidNet) * 100))
        throw new HttpError(409, 'Payment exceeds the outstanding balance.');
      // A guest could otherwise pay the open QR Ph code and the desk collect the same balance.
      await assertNoOpenCheckoutQr(c, id);
      await c.query(
        'INSERT INTO payments(reservation_id,amount,payment_method,transaction_reference) VALUES($1,$2,$3,$4)',
        [id, data.amount, data.payment_method, data.transaction_reference],
      );
      await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[id,r.status,'payment_recorded',`${data.amount.toFixed(2)} PHP received via ${data.payment_method.replaceAll('_',' ')}.`,req.user!.id]);
      await notifyGuest(c, r, 'Payment received', `${data.amount.toFixed(2)} PHP was recorded for your booking.`);
      await notifyReservationTeam(c, r, 'Payment recorded', `${data.amount.toFixed(2)} PHP was received.`);
      if (r.reservation_type === 'restaurant') {
        const updatedPaid = paidNet + data.amount;
        if (Math.round(updatedPaid * 100) >= Math.round(Number(r.total_amount) * 100))
          await c.query("UPDATE invoices SET status='paid',paid_at=now() WHERE reservation_id=$1", [id]);
      }
      await audit(
        c,
        req.user!.id,
        'record_payment',
        'reservation',
        id,
        `Recorded ${data.amount} via ${data.payment_method}.`,
      );
    });
    res.status(201).json({ ok: true });
  }),
);
trackingRouter.patch(
  '/refund-tickets/:id',
  requireStaff,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = z
      .object({ status: z.enum(['processing', 'completed', 'declined']), external_reference: text(120).default(''), note: text(1000).default('') })
      .parse(req.body);
    const ticket = await transaction(async (c) => {
      const current = (await c.query('SELECT * FROM refund_tickets WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!current) throw new HttpError(404, 'Refund ticket not found.');
      const r = await lockedReservation(c, current.reservation_id, req.user);
      if (!canManageType(req.user!.role, r.reservation_type))
        throw new HttpError(404, 'Reservation not found.');
      if (!['requested', 'processing'].includes(current.status))
        throw new HttpError(409, 'This refund ticket has already been closed.');
      if (data.status === 'processing' && current.status !== 'requested')
        throw new HttpError(409, 'This ticket is already being processed.');
      if (data.status === 'completed' && data.external_reference.trim().length < 3)
        throw new HttpError(400, 'Enter the bank or payment-provider refund reference.');
      if (data.status === 'declined' && data.note.trim().length < 3)
        throw new HttpError(400, 'Add a short reason for declining this refund ticket.');

      if (data.status === 'completed') {
        const allocations = (await c.query(
          `SELECT a.payment_id,a.amount,p.amount AS paid FROM refund_ticket_allocations a
           JOIN payments p ON p.id=a.payment_id WHERE a.ticket_id=$1 FOR UPDATE OF p`, [id],
        )).rows;
        for (const [index, allocation] of allocations.entries()) {
          const prior = (await c.query('SELECT coalesce(sum(refund_amount),0) AS amount FROM refunds WHERE payment_id=$1', [allocation.payment_id])).rows[0];
          if (Math.round((Number(prior.amount) + Number(allocation.amount)) * 100) > Math.round(Number(allocation.paid) * 100))
            throw new HttpError(409, 'This ticket exceeds the payment amount still refundable.');
          await c.query(
            `INSERT INTO refunds(payment_id,refund_amount,refund_reason,refund_reference,processed_by)
             VALUES($1,$2,$3,$4,$5)`,
            [allocation.payment_id, allocation.amount, current.refund_reason, `${current.ticket_reference}-${index + 1}`, req.user!.id],
          );
          const newRefunded = Number(prior.amount) + Number(allocation.amount);
          await c.query('UPDATE payments SET payment_status=$1,updated_at=now() WHERE id=$2', [
            Math.round(newRefunded * 100) >= Math.round(Number(allocation.paid) * 100) ? 'refunded' : 'partially_refunded',
            allocation.payment_id,
          ]);
        }
      }
      const updated = (await c.query(
        `UPDATE refund_tickets SET status=$1,reviewed_by=$2,external_reference=$3,review_note=$4,
         processed_at=CASE WHEN $1='completed' THEN now() ELSE processed_at END,
         processing_started_at=CASE WHEN $1='processing' THEN now() ELSE processing_started_at END,updated_at=now()
         WHERE id=$5 RETURNING *`,
        [data.status, req.user!.id, data.external_reference, data.note, id],
      )).rows[0];
      await c.query('INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)',[r.id,r.status,`refund_${data.status}`,`${current.ticket_reference}: ${data.status}. ${data.note}`,req.user!.id]);
      const message = data.status === 'completed'
        ? `Refund ${current.ticket_reference} has been returned. Reference: ${data.external_reference}.`
        : data.status === 'declined'
          ? `Refund ${current.ticket_reference} was declined. ${data.note}`
          : `Refund ${current.ticket_reference} is being processed. The receiving bank determines when the credit appears.`;
      if (r.user_id) await c.query(
        'INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)',
        [r.user_id, r.id, data.status === 'completed' ? 'Refund completed' : data.status === 'declined' ? 'Refund request update' : 'Refund processing', message],
      );
      await audit(c, req.user!.id, 'refund_ticket_update', 'reservation', r.id, `${current.ticket_reference}: ${data.status}. ${data.note}`);
      return updated;
    });
    res.json({ ticket });
  }),
);
trackingRouter.get(
  '/notifications',
  route(async (req, res) => {
    res.json({
      notifications: (
        await pool.query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 200', [
          req.user!.id,
        ])
      ).rows,
    });
  }),
);
trackingRouter.patch(
  '/notifications/read',
  route(async (req, res) => {
    await pool.query('UPDATE notifications SET is_read=true WHERE user_id=$1', [req.user!.id]);
    res.json({ ok: true });
  }),
);
trackingRouter.patch(
  '/notifications/:id/read',
  route(async (req, res) => {
    await pool.query(
      'UPDATE notifications SET is_read=true WHERE id=$1 AND user_id=$2',
      [req.params.id, req.user!.id],
    );
    res.json({ ok: true });
  }),
);
trackingRouter.get(
  '/dashboard',
  requireStaff,
  route(async (req, res) => {
    await expireHolds();
    // Each desk only sees its own numbers; admin sees the whole property.
    const desk =
      req.user!.role === 'hotel_staff'
        ? 'hotel'
        : req.user!.role === 'restaurant_staff'
          ? 'restaurant'
          : null;
    const result = await pool.query(
      `SELECT
    (SELECT count(*) FROM reservations WHERE status='pending' AND ($1::text IS NULL OR reservation_type=$1))::integer AS pending,
    (CASE WHEN $1::text IS NULL OR $1='hotel' THEN (SELECT count(*) FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.check_in=CURRENT_DATE AND r.status='confirmed') ELSE 0 END)::integer AS arrivals,
    (CASE WHEN $1::text IS NULL OR $1='hotel' THEN (SELECT count(*) FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.check_out<=CURRENT_DATE AND r.status='checked_in') ELSE 0 END)::integer AS departures,
    (CASE WHEN $1::text IS NULL OR $1='hotel' THEN (SELECT count(*) FROM reservations WHERE status='checked_in') ELSE 0 END)::integer AS in_house,
    (CASE WHEN $1::text IS NULL OR $1='restaurant' THEN (SELECT coalesce(sum(d.guest_count),0) FROM restaurant_reservations d JOIN reservations r ON r.id=d.reservation_id WHERE d.reservation_date=CURRENT_DATE AND r.status IN ('confirmed','arrived','seated')) ELSE 0 END)::integer AS diners,
    ((SELECT coalesce(sum(p.amount),0) FROM payments p JOIN reservations pr ON pr.id=p.reservation_id WHERE p.paid_at::date=CURRENT_DATE AND ($1::text IS NULL OR pr.reservation_type=$1))
     -(SELECT coalesce(sum(f.refund_amount),0) FROM refunds f JOIN payments p ON p.id=f.payment_id JOIN reservations pr ON pr.id=p.reservation_id WHERE f.processed_at::date=CURRENT_DATE AND ($1::text IS NULL OR pr.reservation_type=$1))) AS receipts,
    CURRENT_DATE::text AS today`,
      [desk],
    );
    res.json({ summary: result.rows[0] });
  }),
);
/**
 * Sidebar badge counts: only records waiting on staff action. Each filter matches
 * the page the badge links to; a desk never gets counts for the other desk.
 */
trackingRouter.get(
  '/staff/nav-counts',
  requireUser,
  requireStaff,
  route(async (req, res) => {
    await expireHolds();
    const desk = deskTypeOf(req.user!.role);
    const result = await pool.query(
      `SELECT
    (CASE WHEN $1::text IS NULL OR $1='hotel' THEN (SELECT count(*) FROM reservations WHERE reservation_type='hotel' AND status='pending') ELSE 0 END)::integer AS hotel_pending,
    (CASE WHEN $1::text IS NULL OR $1='hotel' THEN (SELECT count(*) FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE r.reservation_type='hotel' AND r.status='confirmed' AND h.check_in=CURRENT_DATE) ELSE 0 END)::integer AS arrivals,
    (CASE WHEN $1::text IS NULL OR $1='hotel' THEN (SELECT count(*) FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE r.reservation_type='hotel' AND r.status='checked_in' AND h.check_out<=CURRENT_DATE) ELSE 0 END)::integer AS departures,
    (CASE WHEN $1::text IS NULL OR $1='hotel' THEN (SELECT count(*) FROM rooms WHERE status='needs_preparation') ELSE 0 END)::integer AS needs_cleaning,
    (CASE WHEN $1::text IS NULL OR $1='restaurant' THEN (SELECT count(*) FROM reservations WHERE reservation_type='restaurant' AND status='pending') ELSE 0 END)::integer AS restaurant_pending,
    (CASE WHEN $1::text IS NULL OR $1='restaurant' THEN (SELECT count(*) FROM reservations WHERE reservation_type='restaurant' AND status='confirmed') ELSE 0 END)::integer AS restaurant_arrivals,
    (CASE WHEN $1::text IS NULL OR $1='restaurant' THEN (SELECT count(*) FROM reservations WHERE reservation_type='restaurant' AND status='arrived') ELSE 0 END)::integer AS restaurant_seating,
    (CASE WHEN $1::text IS NULL OR $1='restaurant' THEN (SELECT count(*) FROM reservations WHERE reservation_type='restaurant' AND status='seated') ELSE 0 END)::integer AS restaurant_checkout,
    (CASE WHEN $1::text IS NULL OR $1='hotel' THEN (SELECT count(*) FROM refund_tickets t JOIN reservations r ON r.id=t.reservation_id WHERE r.reservation_type='hotel' AND t.status IN ('requested','processing')) ELSE 0 END)::integer AS hotel_refunds,
    (CASE WHEN $1::text IS NULL OR $1='restaurant' THEN (SELECT count(*) FROM refund_tickets t JOIN reservations r ON r.id=t.reservation_id WHERE r.reservation_type='restaurant' AND t.status IN ('requested','processing')) ELSE 0 END)::integer AS restaurant_refunds`,
      [desk],
    );
    res.json({ counts: result.rows[0] });
  }),
);
trackingRouter.get(
  '/users',
  requireAdmin,
  route(async (_req, res) => {
    res.json({
      users: (
        await pool.query(
          "SELECT id,role,first_name,last_name,email,phone_number,email_verified_at,is_active,created_at FROM users WHERE role IN ('admin','hotel_staff','restaurant_staff') ORDER BY created_at DESC LIMIT 500",
        )
      ).rows,
    });
  }),
);
trackingRouter.post(
  '/users/invitations',
  requireAdmin,
  route(async (req, res) => {
    const data = z.object({
      first_name: text(80).min(1),
      last_name: text(80).min(1),
      email: z.email().max(254).transform((v) => v.toLowerCase()),
      phone_number: text(18).regex(/^\+63[0-9 ]{9,14}$/),
      role: z.enum(['hotel_staff', 'restaurant_staff', 'admin']),
    }).parse(req.body);
    const token = randomBytes(32).toString('hex');
    const result = await transaction(async (c) => {
      const exists = await c.query('SELECT 1 FROM users WHERE email=$1', [data.email]);
      if (exists.rowCount) throw new HttpError(409, 'An account with this email already exists.');
      const temporaryPassword = randomBytes(32).toString('base64url');
      const user = (await c.query(
        `INSERT INTO users(role,first_name,last_name,email,password_hash,phone_number,email_verified_at)
         VALUES($1,$2,$3,$4,$5,$6,now()) RETURNING id,email`,
        [data.role, data.first_name, data.last_name, data.email, await hashPassword(temporaryPassword), data.phone_number],
      )).rows[0];
      await c.query(
        "INSERT INTO password_reset_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '15 minutes')",
        [tokenHash(token), user.id],
      );
      await enqueueEmail(c, passwordResetEmail(data.email, token));
      await audit(c, req.user!.id, 'invite_user', 'user', user.id, `Invited ${data.email} as ${data.role}.`);
      return user;
    });
    res.status(201).json({ user: result, message: 'Invitation queued by email.' });
  }),
);
trackingRouter.patch(
  '/users/:id/role',
  requireAdmin,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id),
      data = z
        .object({ role: z.enum(['hotel_staff', 'restaurant_staff', 'admin']) })
        .parse(req.body);
    if (id === req.user!.id) throw new HttpError(400, 'You cannot change your own role.');
    await transaction(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(822601)');
      const current = (await c.query('SELECT role,is_active FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!current) throw new HttpError(404, 'User not found.');
      if (current.role === 'admin' && current.is_active && data.role !== 'admin') {
        const admins = await c.query("SELECT count(*)::int AS count FROM users WHERE role='admin' AND is_active=true");
        if (admins.rows[0].count <= 1) throw new HttpError(409, 'The last active administrator cannot be demoted.');
      }
      const result = await c.query('UPDATE users SET role=$1,updated_at=now() WHERE id=$2 RETURNING id', [
        data.role,
        id,
      ]);
      if (!result.rowCount) throw new HttpError(404, 'User not found.');
      await c.query('DELETE FROM auth_sessions WHERE user_id=$1', [id]);
      await audit(
        c,
        req.user!.id,
        'change_role',
        'user',
        id,
        `Assigned role ${data.role}. Existing sessions revoked.`,
      );
    });
    res.json({ ok: true });
  }),
);
trackingRouter.patch(
  '/users/:id/active',
  requireAdmin,
  route(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const { is_active } = z.object({ is_active: z.boolean() }).parse(req.body);
    if (id === req.user!.id && !is_active) throw new HttpError(400, 'You cannot deactivate your own account.');
    await transaction(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(822601)');
      const current = (await c.query('SELECT role,is_active FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!current) throw new HttpError(404, 'User not found.');
      if (!is_active && current.role === 'admin' && current.is_active) {
        const admins = await c.query("SELECT count(*)::int AS count FROM users WHERE role='admin' AND is_active=true");
        if (admins.rows[0].count <= 1) throw new HttpError(409, 'The last active administrator cannot be deactivated.');
      }
      await c.query('UPDATE users SET is_active=$1,updated_at=now() WHERE id=$2', [is_active, id]);
      if (!is_active) await c.query('DELETE FROM auth_sessions WHERE user_id=$1', [id]);
      await audit(c, req.user!.id, is_active ? 'activate_user' : 'deactivate_user', 'user', id,
        `${is_active ? 'Activated' : 'Deactivated'} ${current.role} account.`);
    });
    res.json({ ok: true });
  }),
);
