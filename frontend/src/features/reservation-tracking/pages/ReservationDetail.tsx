import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Printer, Check, Clock, CalendarDays, Phone } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send, downloadPdf } from '../../../services/client';
import type { Detail, HotelSettings, Invoice } from '../../../types/models';
import type { Room } from '../../../types/models';
import { tableDisplayLabel } from '../../../types/models';
import { PageHeader, Badge, ErrorBox, Loading, Modal } from '../../../components/ui/common';
import { notify } from '../../../lib/toast';
import { money, dateLabel, timestamp, label, day } from '../../../utils/format';
import { printReceipt } from '../../../utils/print';
import { actionLabels } from '../lib/actions';
import { OperationsActions } from '../components/OperationsActions';
import { ChatWidget } from '../../landing/components/ChatWidget';
import { PaymentCountdown } from '../../hotel-reservations/components/PaymentCountdown';
function timeLabel(value: string) {
  const [hourText, minute] = value.slice(0, 5).split(':');
  const hour = Number(hourText);
  return `${hour % 12 || 12}:${minute} ${hour >= 12 ? 'PM' : 'AM'}`;
}
const cancellationReasons = [
  'Guest changed travel plans',
  'Guest found another property',
  'Dates no longer available',
  'Payment was not completed',
  'Duplicate reservation',
  'Other',
] as const;
type ProgressStage = {
  key: string;
  name: string;
  event?: { changed_at: string };
  done: boolean;
  detail?: string;
};
export function ReservationDetail() {
  const { user } = useAuth();
  const { id } = useParams(),
    query = useQuery<Detail>(`/reservations/${id}`, 15000),
    invoiceQuery = useQuery<{ invoice: Invoice | null }>(`/reservations/${id}/invoice`, 30000),
    hotelSettingsQuery = useQuery<{ settings: HotelSettings }>('/hotel/settings', 30000),
    roomsQuery = useQuery<{ rooms: Room[] }>(`/hotel/rooms?include_unavailable=true${id ? `&reservation_id=${id}` : ''}`, 30000),
    diningTablesQuery = useQuery<{tables:Array<{id:string;name:string;table_number:string;capacity:number;location_category:string;active:boolean}>}>(user?.role==='customer'?'/restaurant/settings':'/restaurant/tables',30000),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [action, setAction] = useState<string | null>(null),
    [rescheduling, setRescheduling] = useState(false),
    [contactOpen, setContactOpen] = useState(false),
    [scheduleAccepted, setScheduleAccepted] = useState(false),
    [financial, setFinancial] = useState(false),
    [overdueConfirm, setOverdueConfirm] = useState(false),
    [note, setNote] = useState(''),
    [schedule, setSchedule] = useState({ check_in: '', check_out: '', reservation_date: '', start_time: '' }),
    [payAmount, setPayAmount] = useState(''),
    [checkSubtotal, setCheckSubtotal] = useState(''),
    [checkNote, setCheckNote] = useState('');
  const [assignmentRoomId, setAssignmentRoomId] = useState('');
  const [assignmentTableId, setAssignmentTableId] = useState('');
  const [refundForm,setRefundForm]=useState<{mode:'request'|'completed'|'declined';ticketId?:string;amount:number}|null>(null);
  const [benefitKind,setBenefitKind]=useState('');
  const [cardPreview,setCardPreview]=useState('');
  const [cardLoading,setCardLoading]=useState(false);
  const location = useLocation();
  useEffect(() => {
    const target = location.hash.replace('#', '');
    if (!target) return;
    const element = document.getElementById(target);
    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, query.data]);
  async function mutate(path: string, method: string, data: unknown, message: string) {
    setBusy(true);
    setError('');
    try {
      await api(path, send(method, data));
      setAction(null);
      setFinancial(false);
      setRefundForm(null);
      notify.success(message);
      query.reload();
      invoiceQuery.reload();
      roomsQuery.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function viewCard() {
    setCardLoading(true);setError('');
    try { const result=await api<{image_data:string}>(`/hotel/reservations/${id}/benefit-card`);setCardPreview(result.image_data); }
    catch(cause){setError((cause as Error).message);}
    finally{setCardLoading(false);}
  }
  if (!query.data)
    return (
      <>
        <ErrorBox message={query.error} />
        {query.loading && <Loading />}
        <Link to="/reservations">Back to reservations</Link>
      </>
    );
  const { reservation: r, history, payments, refunds } = query.data,
    staff = user!.role !== 'customer';
  const lateCheckoutRequests = query.data.late_checkout_requests ?? [];
  const activeLateCheckout = lateCheckoutRequests.find((request)=>['requested','approved'].includes(request.status));
  const grossPaid = Number(r.paid_amount),
    refunded = Number(r.refunded_amount),
    paid = grossPaid - refunded,
    refundPending = query.data.refund_tickets.filter((ticket) => ['requested', 'processing'].includes(ticket.status)).reduce((sum, ticket) => sum + Number(ticket.requested_amount), 0),
    balance = Math.max(0, Number(r.total_amount) - paid);
  const stopped = ['cancelled', 'expired', 'no_show'].includes(r.status);
  const canReschedule = staff
    ? ['pending', 'confirmed', 'checked_in'].includes(r.status) && (user?.role === 'admin' || (r.reservation_type === 'hotel' ? user?.role === 'hotel_staff' : user?.role === 'restaurant_staff'))
    : user?.id === r.user_id && ['confirmed', 'checked_in'].includes(r.status);
  const noShowAvailableAt = r.hotel && hotelSettingsQuery.data?.settings
    ? new Date(`${r.hotel.check_in}T${hotelSettingsQuery.data.settings.check_in_time.slice(0, 5)}:00+08:00`).getTime() + Number(hotelSettingsQuery.data.settings.no_show_grace_minutes) * 60000
    : null;
  const hotelNoShowReady = noShowAvailableAt !== null && Date.now() >= noShowAvailableAt;
  const checkoutDeadline = r.hotel && hotelSettingsQuery.data?.settings.check_out_time
    ? new Date(`${r.hotel.check_out}T${hotelSettingsQuery.data.settings.check_out_time.slice(0,5)}:00+08:00`).getTime() : null;
  const approvedUntil = lateCheckoutRequests.filter(request=>request.status==='approved').reduce((latest,request)=>Math.max(latest,new Date(request.requested_until).getTime()),0);
  const effectiveCheckoutDeadline = checkoutDeadline ? Math.max(checkoutDeadline,approvedUntil) : null;
  const overdueHours = r.status==='checked_in' && effectiveCheckoutDeadline && Date.now()>effectiveCheckoutDeadline ? Math.ceil((Date.now()-effectiveCheckoutDeadline)/3_600_000) : 0;
  const overdueCharged = history.some(h=>h.new_status==='overdue_charge');
  const lateFeeRate = Number(hotelSettingsQuery.data?.settings.late_checkout_hourly_rate ?? 0);
  // A room the guest already booked is never re-asked for. Staff only pick a different room
  // when nothing is attached or the attached room cannot take the stay.
  // Bookings hold a specific room (inventory_room_id) before the desk confirms it, so that
  // room counts as assigned: the control only appears when nothing is held or the held room
  // is unusable.
  const assignedRoomId = r.hotel ? (r.hotel.room_id ?? r.hotel.inventory_room_id ?? null) : null;
  const assignedRoom = Boolean(assignedRoomId);
  const assignedRoomStatus = r.hotel?.room_status;
  // `occupied` on a stay that is not itself in-house means another guest has the room, which
  // is exactly the case check-in would refuse — offer the move control instead.
  const assignedRoomBlocked = assignedRoom && (['maintenance','inactive','needs_preparation'].includes(String(assignedRoomStatus))
    || (assignedRoomStatus === 'occupied' && r.status !== 'checked_in'));
  const showRoomControl = !assignedRoom || assignedRoomBlocked;
  const noShowDescription = noShowAvailableAt === null
    ? 'Waiting for the hotel grace-period setting.'
    : `Available after ${new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(noShowAvailableAt)}.`;
  const latestPayment = payments.at(-1),
    latestRefund = refunds.at(-1);
  const currentNights = r.hotel ? Math.max(1, Math.round((Date.parse(r.hotel.check_out) - Date.parse(r.hotel.check_in)) / 86400000)) : 0;
  const proposedNights = r.hotel && schedule.check_in && schedule.check_out ? Math.max(1, Math.round((Date.parse(schedule.check_out) - Date.parse(schedule.check_in)) / 86400000)) : currentNights;
  const estimatedRescheduleTotal = r.hotel ? Math.round((Number(r.total_amount) / currentNights) * proposedNights * 100) / 100 : Number(r.total_amount);
  const estimatedDifference = estimatedRescheduleTotal - Number(r.total_amount);
  const stages: ProgressStage[] = r.reservation_type === 'hotel'
    ? [
        { key: 'pending', name: 'Booking submitted', event: history.find((h) => h.new_status === 'pending'), done: history.some((h) => h.new_status === 'pending') },
        { key: 'payment', name: 'Deposit received', event: latestPayment ? { changed_at: latestPayment.paid_at } : undefined, done: grossPaid >= Number(r.deposit_amount || r.total_amount) },
        { key: 'confirmed', name: 'Reservation confirmed', event: history.find((h) => h.new_status === 'confirmed'), done: ['confirmed', 'checked_in', 'checked_out'].includes(r.status) },
        { key: 'arrival_reported', name: 'Arrived at the property', event: history.find((h)=>h.new_status==='arrival_reported'), done: Boolean(r.hotel?.arrived_at) },
        { key: 'checked_in', name: 'Checked in', event: history.find((h) => h.new_status === 'checked_in'), done: ['checked_in', 'checked_out'].includes(r.status) },
        { key: 'checked_out', name: 'Checked out', event: history.find((h) => h.new_status === 'checked_out'), done: r.status === 'checked_out' },
        { key: 'completed', name: 'Completed', event: history.find((h) => h.new_status === 'checked_out'), done: r.status === 'checked_out' },
      ]
    : [
        { key: 'pending', name: 'Booking submitted', event: history.find((h) => h.new_status === 'pending'), done: history.some((h) => h.new_status === 'pending') },
        { key: 'confirmed', name: 'Reservation confirmed', event: history.find((h) => h.new_status === 'confirmed'), done: ['confirmed', 'arrived', 'seated', 'completed'].includes(r.status) },
        { key: 'arrived', name: 'Arrived', event: history.find((h) => h.new_status === 'arrived'), done: ['arrived', 'seated', 'completed'].includes(r.status) },
        { key: 'seated', name: 'Seated', event: history.find((h) => h.new_status === 'seated'), done: ['seated', 'completed'].includes(r.status) },
        { key: 'completed', name: 'Visit completed', event: history.find((h) => h.new_status === 'completed'), done: r.status === 'completed' },
      ];
  if (refunded > 0)
    stages.push({
      key: 'refund',
      name: refunded >= grossPaid ? 'Refunded' : 'Partially refunded',
      event: latestRefund ? { changed_at: latestRefund.processed_at } : undefined,
      done: true,
      detail: `${money(refunded)} returned`,
    });
  function financialSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    void mutate(
      `/reservations/${id}/payments`,
      'POST',
      { ...data, amount: Number(data.amount) },
      'Payment recorded.',
    );
  }
  function diningCheckSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields=new FormData(e.currentTarget);
    void mutate(`/reservations/${id}/dining-check`, 'POST', {
      subtotal: Number(checkSubtotal || r.subtotal_amount || 0),
      note: checkNote,
      external_reference: fields.get('external_reference'),
      benefit: benefitKind ? {kind:benefitKind,eligible_count:Number(fields.get('eligible_count')),
        tax_amount:Number(fields.get('pos_tax')),service_fee_amount:Number(fields.get('pos_service')),
        discount_amount:Number(fields.get('pos_discount')),vat_exempt_amount:Number(fields.get('pos_vat_exempt'))} : undefined,
    }, 'Dining check saved.');
  }
  async function updateRefundTicket(ticketId: string, status: 'processing' | 'completed' | 'declined') {
    if(status==='processing') {
      await mutate('/refund-tickets/'+ticketId,'PATCH',{status},'Refund processing started.');
      return;
    }
    const ticket=query.data?.refund_tickets.find(t=>t.id===ticketId);
    if(ticket) setRefundForm({mode:status,ticketId,amount:Number(ticket.requested_amount)});
  }
  function requestRefund() {
    setRefundForm({mode:'request',amount:Math.max(0,grossPaid-refunded-refundPending)});
  }
  function submitRefund(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!refundForm) return;
    const data=Object.fromEntries(new FormData(e.currentTarget));
    if(refundForm.mode==='request') void mutate('/reservations/'+id+'/refund-tickets','POST',{amount:Number(data.amount),reason:data.reason},'Refund request recorded.');
    else void mutate('/refund-tickets/'+refundForm.ticketId,'PATCH',{status:refundForm.mode,external_reference:data.reference,note:data.reason},'Refund ticket updated.');
  }
  async function rescheduleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!staff && !scheduleAccepted) {
      setError('Please confirm the updated amount before continuing.');
      return;
    }
    if (r.hotel && schedule.check_out <= schedule.check_in) {
      setError('Check-out must be after check-in.');
      return;
    }
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api(`/reservations/${id}/schedule`, send('PATCH', data));
      setRescheduling(false);
      setScheduleAccepted(false);
      notify.success('Reservation rescheduled.');
      query.reload();
      invoiceQuery.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link className="print:hidden mb-4 inline-flex items-center gap-1.5 font-sans text-sm text-[#1e2d4a]" to="/reservations">
        <ArrowLeft size={16} />
        {staff ? 'Back to reservations' : 'Back to my reservations'}
      </Link>
      <PageHeader
        title={r.reservation_reference}
        action={staff ?
          <Button size="sm" variant="outline" className="print:hidden" onClick={() => window.print()}>
            <Printer size={17} />
            Print details
          </Button>
        : undefined}
      />
      <ErrorBox message={query.error || error} />
      {r.status === 'pending' && r.payment_deadline_at && (
        <div className="mb-5">
          <PaymentCountdown deadline={r.payment_deadline_at} graceUntil={r.payment_grace_until}
            paymentLink={staff ? null : r.online_payment_link} onElapsed={() => query.reload()} />
        </div>
      )}
      {r.status === 'pending' && !r.payment_deadline_at && (
        <div className="mb-5 flex items-start gap-2.5 border border-dashed border-[#b08d57] bg-[#f4f1ec] px-[15px] py-[13px] text-[13px] text-[#1e2d4a]">
          <Clock size={20} />
          <div>
            <strong>Confirm by {timestamp(r.hold_expires_at!)}</strong>
          </div>
        </div>
      )}
      {staff && (
        <div className="print:hidden mb-5">
          <OperationsActions
            reservationType={r.reservation_type}
            status={r.status}
            role={user!.role}
            disabledStatuses={r.reservation_type === 'hotel' ? [...(!hotelNoShowReady?['no_show']:[]),...(!r.hotel?.room_id?['checked_in']:[])] : r.reservation_type === 'restaurant' && (r.dining_check_status!=='paid' || balance>0) ? ['completed'] : []}
            statusDescriptions={r.reservation_type === 'hotel' ? { no_show: noShowDescription, ...(!r.hotel?.room_id?{checked_in:'Assign a clean physical room before checking in.'}:{}),...(overdueHours&&!overdueCharged?{checked_out:'Past the checkout time — the late fee is optional. Check out now or apply the fee first.'}:{}) } : { completed:'Settle the dining check and record payment before completing the visit.' }}
            busy={busy}
            utilityActions={[
              ...(canReschedule
                ? [{
                    key: 'reschedule',
                    title: 'Reschedule reservation',
                    description: 'Change the stay dates or dining time.',
                    onClick: () => {
                      setError(''); setScheduleAccepted(false);
                      setSchedule(
                        r.hotel
                          ? { check_in: r.hotel.check_in, check_out: r.hotel.check_out, reservation_date: '', start_time: '' }
                          : {
                              check_in: '',
                              check_out: '',
                              reservation_date: r.restaurant!.reservation_date,
                              start_time: r.restaurant!.start_time.slice(0, 5),
                            },
                      );
                      setRescheduling(true);
                    },
                  }]
                : []),
            ]}
            onStatus={(next) => {
              setError('');
              setNote('');
              setAction(next);
            }}
          />
        </div>
      )}
      {staff && overdueHours>0 && r.hotel && <section className="print:hidden mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/40 bg-gold/10 p-4">
        <div><strong className="block text-sm text-navy">Overdue checkout · {overdueHours} hour{overdueHours===1?'':'s'}</strong><p className="mb-0 mt-1 text-xs text-muted">{overdueCharged ? 'Late fee recorded. Collect the outstanding balance, then check out.' : lateFeeRate > 0 ? `Checkout is not blocked. Apply the optional late fee of ${money(lateFeeRate)} per hour, or check out without it.` : 'No late-checkout rate is configured, so no fee applies. Check out as usual.'}</p></div>
        {!overdueCharged && lateFeeRate > 0 && <Button size="sm" disabled={busy} onClick={()=>setOverdueConfirm(true)}>Apply late fee</Button>}
      </section>}
      {!staff && canReschedule && (
        <div className="print:hidden mb-5 flex justify-end">
          <Button variant="outline" onClick={() => {
            setError(''); setScheduleAccepted(false);
            setSchedule(r.hotel
              ? { check_in: r.hotel.check_in, check_out: r.hotel.check_out, reservation_date: '', start_time: '' }
              : { check_in: '', check_out: '', reservation_date: r.restaurant!.reservation_date, start_time: r.restaurant!.start_time.slice(0, 5) });
            setRescheduling(true);
          }}>Change booking</Button>
          <Button variant="outline" onClick={() => setContactOpen(true)}><Phone size={15} aria-hidden="true" />Contact front desk</Button>
        </div>
      )}
      {staff && r.hotel && assignedRoomId && r.hotel.room_status === 'needs_preparation' && (
        <section className="print:hidden mb-5 flex flex-wrap items-center justify-between gap-3 border border-gold/40 bg-white p-4">
          <div><strong className="block text-sm text-navy">Room {r.hotel.room_number} · {label(r.hotel.housekeeping_status ?? 'unknown')}</strong><span className="text-xs text-muted">Move the room through cleaning, then inspect it before release.</span></div>
          {(['dirty', 'cleaning', 'clean'] as const).includes(r.hotel.housekeeping_status as 'dirty' | 'cleaning' | 'clean') && <Button disabled={busy} onClick={() => {
            const next = r.hotel!.housekeeping_status === 'dirty' ? 'cleaning' : r.hotel!.housekeeping_status === 'cleaning' ? 'clean' : 'inspected';
            const title = next === 'cleaning' ? 'Cleaning started.' : next === 'clean' ? 'Room marked clean.' : 'Room inspected and released.';
            if (assignedRoomId) void mutate(`/hotel/rooms/${assignedRoomId}/housekeeping`, 'PATCH', { housekeeping_status: next }, title);
          }}>{r.hotel.housekeeping_status === 'dirty' ? 'Start cleaning' : r.hotel.housekeeping_status === 'cleaning' ? 'Mark cleaned' : 'Inspect & release'}</Button>}
        </section>
      )}
      {staff && r.hotel && ['confirmed','checked_in'].includes(r.status) && (
        <section className="print:hidden mb-5 flex flex-wrap items-end gap-3 border border-gold/40 bg-white p-4">
          {showRoomControl ? (
            <>
              <div className="min-w-[220px] flex-1">
                <label className="mb-1 block text-xs font-semibold text-navy" htmlFor="room-assignment">{assignedRoom ? 'Move to an equivalent room' : 'Physical room assignment'}</label>
                <select id="room-assignment" className="h-10 w-full rounded-md border border-border bg-white px-3 text-sm" value={assignmentRoomId || (assignedRoomBlocked ? '' : assignedRoomId ?? '')} onChange={(e)=>setAssignmentRoomId(e.target.value)}>
                  <option value="">{assignedRoom ? 'Choose another room…' : 'Choose a room…'}</option>
                  {roomsQuery.data?.rooms.filter((room)=>room.room_type_id===r.hotel!.room_type_id&&room.capacity>=r.hotel!.guest_count&&room.status==='available'&&['clean','inspected'].includes(room.housekeeping_status??'')&&room.available!==false).map((room)=><option key={room.id} value={room.id}>{room.room_number} · {room.room_type}</option>)}
                </select>
              </div>
              <Button disabled={busy||!assignmentRoomId} onClick={()=>void mutate(`/reservations/${id}/room-assignment`,'PATCH',{room_id:assignmentRoomId,reason:'Assigned or changed by front desk'},'Room assignment saved.')}>{assignedRoom ? 'Change room' : 'Assign room'}</Button>
              {assignedRoom && <span className="text-xs text-muted">Room {r.hotel.room_number} is {label(String(assignedRoomStatus))} — move the guest to an equivalent room.</span>}
              {!assignedRoom && <span className="text-xs text-danger">Assign a room before check-in.</span>}
            </>
          ) : (
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-xs font-semibold uppercase tracking-[0.08em] text-gold">Assigned room</span>
                <strong className="mt-1 block text-sm text-navy">Room {r.hotel.room_number} · {r.hotel.room_type}</strong>
                <span className="mt-0.5 block text-xs text-muted">{r.status === 'checked_in' ? 'Occupied by this guest — no re-assignment needed.' : r.hotel.room_id ? 'Booked by the guest and ready — no re-assignment needed.' : 'Held for this stay and ready — no re-assignment needed.'}</span>
              </div>
            </div>
          )}
        </section>
      )}
      {r.hotel && r.status==='checked_in' && hotelSettingsQuery.data && Number(hotelSettingsQuery.data.settings.max_late_checkout_hours)>0 && (lateFeeRate>0 || Boolean(activeLateCheckout)) && (
        <section className="print:hidden mb-5 flex flex-wrap items-center justify-between gap-3 border border-border bg-white p-4">
          <div>
            <strong className="block text-sm text-navy">Late checkout</strong>
            <span className="text-xs text-muted">{activeLateCheckout ? `${label(activeLateCheckout.status)} · ${activeLateCheckout.requested_hours} hour(s)` : `Up to ${hotelSettingsQuery.data.settings.max_late_checkout_hours} hour(s) · ${money(hotelSettingsQuery.data.settings.late_checkout_hourly_rate)} per hour, rounded up`}</span>
          </div>
          {!staff && !activeLateCheckout && <form className="flex items-end gap-2" onSubmit={e=>{e.preventDefault();void mutate('/reservations/'+id+'/late-checkout','POST',{hours:Number(new FormData(e.currentTarget).get('hours'))},'Request sent to reception.');}}>
            <label className="booking-field">Extra hours<input name="hours" type="number" defaultValue={1} min={1} required max={hotelSettingsQuery.data.settings.max_late_checkout_hours}/></label><Button disabled={busy}>Request extension</Button></form>}
          {staff && activeLateCheckout?.status==='requested' && <div className="flex gap-2">
            <Button disabled={busy} onClick={()=>void mutate(`/late-checkout/${activeLateCheckout.id}`,'PATCH',{status:'approved',note:'Approved by reception'},'Late checkout approved and charge added to the balance.')}>Approve · {money(Number(hotelSettingsQuery.data.settings.late_checkout_hourly_rate)*activeLateCheckout.requested_hours)}</Button>
            <Button variant="outline" disabled={busy} onClick={()=>void mutate(`/late-checkout/${activeLateCheckout.id}`,'PATCH',{status:'declined',note:'Unavailable due to room schedule'},'Late checkout declined.')}>Decline</Button>
          </div>}
        </section>
      )}
      {!staff && r.hotel && r.status==='confirmed' && r.hotel.check_in===day(0) && (
        <section className="print:hidden mb-5 flex items-center justify-between gap-3 border border-gold/40 bg-white p-4">
          <div><strong className="block text-sm text-navy">At the property?</strong><span className="text-xs text-muted">Tell reception you have arrived. Your room may still be getting prepared.</span></div>
          {r.hotel.arrived_at?<span className="text-sm font-semibold text-success">Arrival recorded · {timestamp(r.hotel.arrived_at)}</span>:<Button disabled={busy} onClick={()=>void mutate(`/reservations/${id}/arrival`,'POST',{},'Reception has been notified that you arrived.')}>I have arrived</Button>}
        </section>
      )}
      {staff && r.restaurant && ['confirmed','arrived','seated'].includes(r.status) && (
        <section className="print:hidden mb-5 flex flex-wrap items-end gap-3 border border-gold/40 bg-white p-4">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs font-semibold text-navy" htmlFor="table-assignment">Dining table assignment</label>
            <select id="table-assignment" className="h-10 w-full rounded-md border border-border bg-white px-3 text-sm" value={assignmentTableId} onChange={(e)=>setAssignmentTableId(e.target.value)}>
              <option value="">Choose a table…</option>
              {diningTablesQuery.data?.tables.filter((table)=>table.active&&table.capacity>=r.restaurant!.guest_count).map((table)=><option key={table.id} value={table.id}>{table.table_number||table.name} · seats {table.capacity}</option>)}
            </select>
          </div>
          <Button disabled={busy||!assignmentTableId} onClick={()=>void mutate(`/restaurant/reservations/${id}/table-assignment`,'PATCH',{table_id:assignmentTableId,note:'Assigned by restaurant staff'},'Dining table assigned.')}>Assign table</Button>
          {r.restaurant.table_assignment_status!=='confirmed'&&<span className="text-xs text-muted">System holds suitable capacity until staff confirms seating.</span>}
        </section>
      )}
      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(290px,.75fr)] items-start gap-[18px] max-[1200px]:grid-cols-1">
        <div className="flex flex-col gap-3">
          <section className="border border-[#e4dfd7] bg-white p-[26px] shadow-[0_8px_24px_rgba(84,34,14,.04)]">
            <div className="flex items-center justify-between gap-4">
              <h2 className="mb-2 text-lg font-semibold tracking-tight text-navy">Reservation details</h2>
              <Badge status={r.status} />
            </div>
            <dl className="space-y-0 [&>div]:grid [&>div]:grid-cols-[.8fr_1.2fr] [&>div]:gap-3 [&>div]:border-b [&>div]:border-[#d4c4b0] [&>div]:py-3 [&>dt]:text-xs [&>dt]:text-[#5a6578] [&>dd]:m-0 [&>dd]:text-right [&>dd]:text-xs max-[500px]:[&>div]:grid-cols-[1fr_1.3fr]">
              {r.hotel ? (
                <>
                  <div>
                    <dt>Room</dt>
                    <dd>
                      {r.hotel.room_type} · {r.hotel.room_number || 'Not assigned'}
                      <span className="ml-2 inline-flex"><Badge status={r.hotel.room_status} /></span>
                    </dd>
                  </div>
                  <div>
                    <dt>Check-in</dt>
                      <dd>{dateLabel(r.hotel.check_in)} · from {hotelSettingsQuery.data ? timeLabel(hotelSettingsQuery.data.settings.check_in_time) : '3:00 PM'}</dd>
                  </div>
                  <div>
                    <dt>Check-out</dt>
                    <dd>{dateLabel(r.hotel.check_out)} · by {hotelSettingsQuery.data ? timeLabel(hotelSettingsQuery.data.settings.check_out_time) : '11:00 AM'}</dd>
                  </div>
                  <div>
                    <dt>Nightly rate</dt>
                    <dd>{money(r.hotel.price_per_night)}</dd>
                  </div>
                  {r.hotel.checked_in_at && (
                    <div>
                      <dt>Actual check-in</dt>
                      <dd>{timestamp(r.hotel.checked_in_at)}</dd>
                    </div>
                  )}
                  {r.hotel.checked_out_at && (
                    <div>
                      <dt>Actual check-out</dt>
                      <dd>{timestamp(r.hotel.checked_out_at)}</dd>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <dt>Dining date</dt>
                    <dd>{dateLabel(r.restaurant!.reservation_date)}</dd>
                  </div>
                  <div>
                    <dt>Time</dt>
                    <dd>
                      {r.restaurant!.start_time.slice(0, 5)}–{r.restaurant!.end_time.slice(0, 5)}
                    </dd>
                  </div>
                  {r.restaurant!.table_name && (
                    <div>
                      <dt>Table</dt>
                      <dd>
                        {tableDisplayLabel({
                          table_number: r.restaurant!.table_number,
                          name: r.restaurant!.table_name,
                          location_category: r.restaurant!.location_category,
                        })}
                      </dd>
                    </div>
                  )}
                  {r.restaurant!.arrived_at && (
                    <div>
                      <dt>Arrived</dt>
                      <dd>{timestamp(r.restaurant!.arrived_at)}</dd>
                    </div>
                  )}
                  {r.restaurant!.seated_at && (
                    <div>
                      <dt>Seated</dt>
                      <dd>{timestamp(r.restaurant!.seated_at)}</dd>
                    </div>
                  )}
                  {r.restaurant!.completed_at && (
                    <div>
                      <dt>Visit completed</dt>
                      <dd>{timestamp(r.restaurant!.completed_at)}</dd>
                    </div>
                  )}
                </>
              )}
              <div>
                <dt>Guests</dt>
                <dd>{r.hotel?.guest_count ?? r.restaurant!.guest_count}</dd>
              </div>
              <div>
                <dt>Contact email</dt>
                <dd>{r.contact_email}</dd>
              </div>
              <div>
                <dt>Contact phone</dt>
                <dd>{r.contact_phone}</dd>
              </div>
              <div>
                <dt>Special requests</dt>
                <dd className="whitespace-pre-wrap break-words">
                  {r.hotel?.special_requests || r.restaurant?.special_requests || 'None'}
                </dd>
              </div>
              {r.cancellation_reason && (
                <div>
                  <dt>Cancellation reason</dt>
                  <dd>{r.cancellation_reason}</dd>
                </div>
              )}
            </dl>
          </section>
          {r.hotel && query.data.benefit_card && <section className="rounded-xl border border-border-soft bg-white p-5">
            <h2 className="mb-2 text-lg font-semibold text-navy">Senior or PWD card</h2>
            <p className="mb-1 text-sm text-navy">{query.data.benefit_card.kind==='senior'?'Senior citizen':'PWD'} card uploaded</p>
            <p className="mb-3 text-sm text-muted">{query.data.benefit_card.status==='pending'?'Waiting for reception to review the card.':'Card image reviewed by reception.'} {r.benefit?.source==='uploaded_card'?'The senior discount is included in the booked price.':'Check the payment summary for the booked price.'}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={cardLoading} onClick={viewCard}>{cardLoading?'Loading photo…':'View card photo'}</Button>
              {staff && query.data.benefit_card.status==='pending' && <Button type="button" variant="outline" disabled={busy} onClick={()=>mutate(`/hotel/reservations/${id}/benefit-card`,'PATCH',{},'Card image marked as reviewed.')}>Mark image reviewed</Button>}
            </div>
            {cardPreview && <img src={cardPreview} alt="Uploaded senior or PWD card" className="mt-4 max-h-80 max-w-full rounded-lg border border-border-soft object-contain"/>}
          </section>}
          <section className="border border-[#d4c4b0] bg-[#ffffff] p-[26px]">
            <h2 className="mb-2 text-lg font-semibold tracking-tight text-navy">Status timeline</h2>
            <ol className="relative ml-1 list-none space-y-5 border-l-2 border-[#ddd] pl-7">
              {history.map((h) => (
                <li key={h.id}>
              <span className="absolute -left-[15px] grid h-7 w-7 place-items-center rounded-full border-2 border-[#1f7a4d] bg-[#1f7a4d] text-white">
                    <Check size={12} />
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <strong>{({schedule_changed:'Dates or time changed',overdue_charge:'Overdue checkout charge',payment_recorded:'Payment recorded',payment_received:'Online payment received',room_assigned:'Room assigned',late_checkout_requested:'Late checkout requested',late_checkout_approved:'Late checkout approved',late_checkout_declined:'Late checkout declined',dining_check_updated:'Dining check updated',refund_requested:'Refund requested',refund_processing:'Refund processing',refund_completed:'Refund returned',refund_declined:'Refund declined'} as Record<string,string>)[h.new_status] ?? label(h.new_status)}</strong>
                    <small>{timestamp(h.changed_at)}</small>
                  </div>
                  <p>{h.reason}</p>
                  <small>{h.changed_by_name ?? 'System'}</small>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <div className="flex flex-col gap-3">
          <section id="reservation-progress" className={`scroll-mt-24 border border-[#d4c4b0] bg-[#ffffff] p-5 ${stopped ? 'opacity-80' : ''}`} aria-label="Reservation progress">
            <div className="flex items-start justify-between gap-4"><div><h2 className="m-0 text-xl font-semibold">Reservation progress</h2></div><Badge status={r.status} /></div>
            <ol className="mt-[17px] list-none space-y-3 p-0">
              {stages.map((stage, index) => {
                const current = !stopped && !stage.done && !stages.slice(index + 1).some((later) => later.done);
                return <li key={stage.key} className="flex items-start gap-3" aria-current={current ? 'step' : undefined}>
                  <span className={`relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-[11px] font-bold ${stage.done || current ? 'border-[#1f7a4d] bg-[#1f7a4d] text-white' : 'border-[#d4c4b0] bg-white text-[#5a6578]'}`}>{stage.done ? <Check size={15} /> : index + 1}</span>
                  <div className="flex flex-col"><strong className={stage.done || current ? 'text-[#1e2d4a]' : 'text-[#9b8064]'}>{stage.name}</strong>{stage.detail && <small className="font-semibold text-[#1e2d4a]">{stage.detail}</small>}{stage.event && <small>{timestamp(stage.event.changed_at)}</small>}{current && !stage.event && <small>Up next</small>}</div>
                </li>;
              })}
            </ol>
            {stopped && <p className="mt-4 text-xs text-[#5a6578]">Reservation {label(r.status).toLowerCase()}.</p>}
          </section>
          <section id="payment-summary" className="scroll-mt-24 border border-[#d4c4b0] bg-[#ffffff] p-[26px]">
            <h2 className="mb-2 text-lg font-semibold tracking-tight text-navy">
              {r.reservation_type === 'hotel' ? 'Payment summary' : 'Dining check'}
            </h2>
            <dl className="space-y-0 [&>div]:grid [&>div]:grid-cols-[.8fr_1.2fr] [&>div]:gap-3 [&>div]:border-b [&>div]:border-[#d4c4b0] [&>div]:py-3 [&>dt]:text-xs [&>dt]:text-[#5a6578] [&>dd]:m-0 [&>dd]:text-right [&>dd]:text-xs">
              {r.hotel && <>
                <div>
                  <dt>Room charges</dt>
                  <dd>{money(r.subtotal_amount)}</dd>
                </div>
                <div>
                  <dt>Tax</dt>
                  <dd>{money(r.tax_amount)}</dd>
                </div>
                <div>
                  <dt>Service fee</dt>
                  <dd>{money(r.service_fee_amount)}</dd>
                </div>
                {r.benefit&&<div><dt>{r.benefit.kind==='senior'?'Senior':'PWD'} benefit discount</dt><dd>−{money(r.benefit.discount_amount)}</dd></div>}
              </>}
              {r.restaurant && Number(r.subtotal_amount)>0 && <>
                <div><dt>POS subtotal</dt><dd>{money(r.subtotal_amount)}</dd></div>
                <div><dt>Tax</dt><dd>{money(r.tax_amount)}</dd></div>
                <div><dt>Service charge</dt><dd>{money(r.service_fee_amount)}</dd></div>
                {r.benefit&&<div><dt>{r.benefit.kind==='senior'?'Senior':'PWD'} benefit discount</dt><dd>−{money(r.benefit.discount_amount)}</dd></div>}
              </>}
              <div>
                <dt>Total</dt>
                <dd>{money(r.total_amount)}</dd>
              </div>
              <div>
                <dt>Payments recorded</dt>
                <dd>{money(r.paid_amount)}</dd>
              </div>
              <div>
                <dt>Refunds recorded</dt>
                <dd>{money(r.refunded_amount)}</dd>
              </div>
              {refundPending > 0 && <div><dt>Refund in progress</dt><dd>{money(refundPending)}</dd></div>}
              <div className="border-b-0 pt-4 font-semibold">
                <dt>{['cancelled', 'no_show'].includes(r.status) ? 'Net retained' : 'Balance due'}</dt>
                <dd>{money(['cancelled', 'no_show'].includes(r.status) ? Math.max(0, paid - refundPending) : balance)}</dd>
              </div>
            </dl>
            <p className="text-xs text-[#5a6578]">
              {r.hotel && !['cancelled', 'no_show'].includes(r.status) ? `One-night deposit: ${money(r.deposit_amount)}. Remaining amount is due at the property before checkout.` : r.reservation_type === 'hotel' ? 'Hotel stay payment summary.' : 'Meal billed at the restaurant.'}
            </p>
            {r.hotel?.cancellation_cutoff && <p>Full-return cutoff: {timestamp(r.hotel.cancellation_cutoff)} (Manila).</p>}
            {r.restaurant?.external_check_reference && <p>Restaurant check: {r.restaurant.external_check_reference}</p>}
            {r.hotel && ['cancelled', 'no_show'].includes(r.status) && paid > 0 && refundPending === 0 && <p className="rounded-lg border border-gold/30 bg-cream px-3 py-2 text-xs leading-relaxed text-navy">No refund is pending. Under the cancellation policy, up to one night’s room charge is retained for a late cancellation or no-show.</p>}
            {r.reservation_type === 'restaurant' && (user?.role === 'restaurant_staff' || user?.role === 'admin') && ['confirmed', 'arrived', 'seated', 'completed'].includes(r.status) && (
              <form className="mt-4 grid gap-3 border-t border-[#d4c4b0] pt-4 print:hidden" onSubmit={diningCheckSubmit}>
                <label className="booking-field">POS check or authorized invoice reference<input required name="external_reference" maxLength={100} defaultValue={r.restaurant?.external_check_reference ?? ''}/></label>
                <label className="text-sm font-semibold text-navy">Check subtotal (PHP)
                  <input className="mt-1 w-full" type="number" min="0" max="1000000" step="0.01" required value={checkSubtotal || Number(r.subtotal_amount || 0).toFixed(2)} onChange={(e) => setCheckSubtotal(e.target.value)} />
                </label>
                <label className="text-sm font-semibold text-navy">Staff note
                  <textarea className="mt-1 w-full" maxLength={1000} value={checkNote} onChange={(e) => setCheckNote(e.target.value)} />
                </label>
                <p className="m-0 text-xs text-muted">Without a statutory benefit, tax and service use restaurant settings. For a benefit, copy the verified amounts from the external POS.</p>
                <label className="booking-field">Statutory benefit shown on POS<select value={benefitKind} onChange={e=>setBenefitKind(e.target.value)}><option value="">None</option><option value="senior">Senior citizen</option><option value="pwd">Person with disability</option></select></label>
                {benefitKind&&<div className="grid gap-3 sm:grid-cols-2">
                  <p className="sm:col-span-2 text-xs text-muted">Verify the eligible person's share and ID in the authorized POS. Copy its final tax, service, and discount amounts here. Do not type ID numbers into this app.</p>
                  <label className="booking-field">Eligible guests<input name="eligible_count" type="number" required min="1" max={r.restaurant?.guest_count??12} defaultValue="1"/></label>
                  <label className="booking-field">POS tax amount (PHP)<input name="pos_tax" type="number" required min="0" step="0.01"/></label>
                  <label className="booking-field">POS service charge (PHP)<input name="pos_service" type="number" required min="0" step="0.01"/></label>
                  <label className="booking-field">POS statutory discount (PHP)<input name="pos_discount" type="number" required min="0" step="0.01"/></label>
                  <label className="booking-field">POS VAT exemption (PHP)<input name="pos_vat_exempt" type="number" required min="0" step="0.01"/></label>
                </div>}
                <Button disabled={busy}>{busy ? 'Saving…' : 'Save dining check'}</Button>
              </form>
            )}
            {invoiceQuery.data?.invoice && (
              <div className="mt-4 border-t border-[#d4c4b0] pt-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <strong className="block text-sm">Internal statement {invoiceQuery.data.invoice.invoice_number}</strong>
                    <small className="text-xs text-[#5a6578]">Booking record only. Ask the property for its authorized tax invoice.</small>
                  </div>
                  {['confirmed', 'checked_in', 'checked_out', 'arrived', 'seated', 'completed'].includes(r.status) &&
                    <Button size="sm" variant="outline" className="print:hidden" onClick={() => void downloadPdf(`/reservations/${r.id}/confirmation.pdf`, `confirmation-${r.reservation_reference}.pdf`)}>Download confirmation</Button>}
                </div>
              </div>
            )}
            {staff &&
              (r.reservation_type === 'hotel' ? ['confirmed', 'checked_in'].includes(r.status) : ['confirmed', 'arrived', 'seated', 'completed'].includes(r.status)) &&
              (user?.role === 'admin' || (r.reservation_type === 'hotel' ? user?.role === 'hotel_staff' : user?.role === 'restaurant_staff')) &&
              balance > 0 && (
                <Button
                  size="sm"
                  className="print:hidden w-full"
                  onClick={() => {
                    setError('');
                    setPayAmount(balance.toFixed(2));
                    setFinancial(true);
                  }}
                >
                  Record {r.reservation_type === 'hotel' ? 'payment' : 'dining payment'}
                </Button>
              )}
            {staff && ['cancelled', 'no_show', 'checked_out', 'completed'].includes(r.status) && grossPaid - refunded - refundPending > 0 &&
              (user?.role === 'admin' || (r.reservation_type === 'hotel' ? user?.role === 'hotel_staff' : user?.role === 'restaurant_staff')) && (
                <Button size="sm" variant="outline" className="print:hidden mt-2 w-full" disabled={busy} onClick={() => void requestRefund()}>
                  Review / request refund
                </Button>
              )}
            {(payments.length > 0 || refunds.length > 0 || query.data.refund_tickets.length > 0) && (
              <div className="mt-4 space-y-3 border-t border-[#d4c4b0] pt-4">
                {payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div><strong className="block">{money(p.amount)} · {label(p.payment_method)}</strong><small>{p.transaction_reference} · {timestamp(p.paid_at)}</small><Badge status={p.payment_status} /></div>
                    <Button size="sm" variant="outline" className="print:hidden" onClick={() => void downloadPdf(`/payments/${p.id}/receipt.pdf`, `payment-${p.transaction_reference}.pdf`)}>Download payment receipt</Button>
                  </div>
                ))}
                {refunds.map((f) => (
                  <div key={f.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div><strong className="block">Refund returned · {money(f.refund_amount)}</strong><small>{f.refund_reference} · {f.processed_at ? timestamp(f.processed_at) : 'Recorded'}</small><p>{f.refund_reason}</p></div>
                    {staff && <Button size="sm" variant="outline" className="print:hidden" onClick={() => printReceipt('Refund record', [['Refund reference', f.refund_reference], ['Reservation', r.reservation_reference], ['Guest', r.contact_name], ['Refund date', f.processed_at ? timestamp(f.processed_at) : ''], ['Amount returned', money(f.refund_amount)], ['Reason', f.refund_reason]])}>Print refund record</Button>}
                  </div>
                ))}
                {query.data.refund_tickets.map((ticket) => <article key={ticket.id} className="rounded-lg border border-gold/30 bg-cream/50 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div><strong className="block">Refund ticket {ticket.ticket_reference}</strong><small>Requested {timestamp(ticket.requested_at)} · {money(ticket.requested_amount)}</small></div><Badge status={ticket.status} text={ticket.status==='requested'?'Refund pending':ticket.status==='processing'?'Refund processing':ticket.status==='completed'?'Refunded':undefined} /></div>
                  <p className="mb-1 mt-2 text-xs text-muted">{ticket.refund_reason}</p>
                  <p className="m-0 text-xs text-muted">Return through the original payment method: {ticket.allocations.map((allocation) => { const source = payments.find((payment) => payment.id === allocation.payment_id); return `${money(allocation.amount)} ${source ? label(source.payment_method) : 'payment'}`; }).join(' · ')}</p>
                  {ticket.status !== 'completed' && ticket.status !== 'declined' && <p className="m-0 text-xs text-muted">Reception will record the return reference when the money is sent. Bank credit times vary.</p>}
                  {ticket.status === 'completed' && <p className="m-0 text-xs text-success">Refund returned. Reference: {ticket.external_reference}</p>}
                  {ticket.status === 'declined' && ticket.review_note && <p className="m-0 text-xs text-danger">{ticket.review_note}</p>}
                  {staff && ticket.status === 'completed' && <Button size="sm" variant="outline" className="print:hidden mt-2" onClick={() => printReceipt('Refund record', [['Ticket', ticket.ticket_reference], ['Reservation', r.reservation_reference], ['Guest', r.contact_name], ['Refund date', ticket.processed_at ? timestamp(ticket.processed_at) : ''], ['Amount returned', money(ticket.requested_amount)], ['Return reference', ticket.external_reference], ['Reason', ticket.refund_reason]])}>Print refund record</Button>}
                  {staff && ticket.status === 'requested' && <div className="print:hidden mt-3 flex flex-wrap gap-2"><Button size="sm" variant="secondary" disabled={busy} onClick={() => void updateRefundTicket(ticket.id, 'processing')}>Start processing</Button><Button size="sm" variant="success" disabled={busy} onClick={() => void updateRefundTicket(ticket.id, 'completed')}>Mark refund returned</Button><Button size="sm" variant="destructive" disabled={busy} onClick={() => void updateRefundTicket(ticket.id, 'declined')}>Decline</Button></div>}
                  {staff && ticket.status === 'processing' && <div className="print:hidden mt-3 flex gap-2"><Button size="sm" variant="success" disabled={busy} onClick={() => void updateRefundTicket(ticket.id, 'completed')}>Mark refund returned</Button><Button size="sm" variant="destructive" disabled={busy} onClick={() => void updateRefundTicket(ticket.id, 'declined')}>Decline</Button></div>}
                </article>)}
              </div>
            )}
          </section>
        </div>
      </div>
      {rescheduling && (
        <Modal
          title="Reschedule reservation"
          onClose={() => {
            if (!busy) setRescheduling(false);
          }}
        >
          <ErrorBox message={error} />
          <form className="flex flex-col gap-5" onSubmit={rescheduleSubmit}>
            <div className="rounded-xl border border-border-soft bg-surface p-4">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted"><CalendarDays size={15} aria-hidden="true" />Current booking</p>
              <p className="mt-2 text-sm font-semibold text-navy">{r.hotel ? `${dateLabel(r.hotel.check_in)} – ${dateLabel(r.hotel.check_out)}` : `${dateLabel(r.restaurant!.reservation_date)} at ${timeLabel(r.restaurant!.start_time)}`}</p>
              <p className="mt-1 text-xs text-muted">{r.hotel ? r.hotel.room_type : `${r.restaurant!.guest_count} guests`}</p>
            </div>
            <p className="text-sm leading-relaxed text-muted">Choose the new {r.hotel ? 'stay dates' : 'dining date and time'}. {staff ? 'The guest will be notified when you save.' : 'Review and confirm the updated amount before the reservation changes.'}</p>
            {r.hotel ? (
              <div className="grid grid-cols-2 gap-3 max-[500px]:grid-cols-1">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
                  Check-in
                  <input className="!min-h-11 !rounded-lg !border-border !bg-white text-sm focus:!border-navy focus:!ring-2 focus:!ring-navy/15" type="date" name="check_in" min={day()} value={schedule.check_in} onChange={(e) => setSchedule({ ...schedule, check_in: e.target.value })} required />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
                  Check-out
                  <input className="!min-h-11 !rounded-lg !border-border !bg-white text-sm focus:!border-navy focus:!ring-2 focus:!ring-navy/15" type="date" name="check_out" min={schedule.check_in || day()} value={schedule.check_out} onChange={(e) => setSchedule({ ...schedule, check_out: e.target.value })} required />
                </label>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 max-[500px]:grid-cols-1">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
                  Dining date
                  <input className="!min-h-11 !rounded-lg !border-border !bg-white text-sm focus:!border-navy focus:!ring-2 focus:!ring-navy/15" type="date" name="reservation_date" min={day()} value={schedule.reservation_date} onChange={(e) => setSchedule({ ...schedule, reservation_date: e.target.value })} required />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-navy">
                  Start time
                  <input className="!min-h-11 !rounded-lg !border-border !bg-white text-sm focus:!border-navy focus:!ring-2 focus:!ring-navy/15" type="time" name="start_time" value={schedule.start_time} onChange={(e) => setSchedule({ ...schedule, start_time: e.target.value })} required />
                </label>
              </div>
            )}
            {r.hotel && schedule.check_in && schedule.check_out && schedule.check_out <= schedule.check_in && <p className="text-sm text-danger">Check-out must be after check-in.</p>}
            {r.hotel && schedule.check_in && schedule.check_out && schedule.check_out > schedule.check_in && <div className="rounded-xl border border-gold/35 bg-gold/10 p-4"><div className="flex justify-between gap-3 text-sm"><span>Estimated new total</span><strong className="tabular-nums">{money(estimatedRescheduleTotal)}</strong></div><div className="mt-2 flex justify-between gap-3 text-sm"><span>{estimatedDifference >= 0 ? 'Additional amount due' : 'Estimated credit'}</span><strong className="tabular-nums">{money(Math.abs(estimatedDifference))}</strong></div>{!staff && <label className="mt-4 flex items-start gap-2 border-t border-gold/25 pt-3 text-xs leading-relaxed text-navy"><input type="checkbox" className="mt-0.5" checked={scheduleAccepted} onChange={(event) => setScheduleAccepted(event.target.checked)} /><span>I confirm the new dates and understand that the final amount will be recalculated by the system.</span></label>}</div>}
            <div className="flex flex-wrap justify-end gap-2 border-t border-border-soft pt-4"><Button type="button" variant="outline" disabled={busy} onClick={() => setRescheduling(false)}>Cancel</Button><Button disabled={busy || Boolean(r.hotel && schedule.check_in && schedule.check_out && schedule.check_out <= schedule.check_in)}>
              {busy ? 'Saving new schedule…' : staff ? 'Save new schedule' : 'Confirm new schedule'}
            </Button></div>
          </form>
        </Modal>
      )}
      {contactOpen && <Modal title="Contact the front desk" onClose={() => setContactOpen(false)}>
        <div className="space-y-4">
          <p className="m-0 text-sm leading-relaxed text-muted">For changes after check-in, room moves, refunds, or any issue with your reservation, contact the property directly.</p>
          <div className="divide-y divide-border-soft rounded-xl border border-border-soft bg-surface px-4">
            <a className="flex items-center justify-between gap-4 py-4 text-navy no-underline" href="tel:+63281234567"><span><span className="block text-xs text-muted">Front desk</span><strong>+63 2 8123 4567</strong></span><Phone size={18} aria-hidden="true" /></a>
            <a className="flex items-center justify-between gap-4 py-4 text-navy no-underline" href="tel:+639171234567"><span><span className="block text-xs text-muted">Mobile</span><strong>+63 917 123 4567</strong></span><Phone size={18} aria-hidden="true" /></a>
          </div>
          <Button type="button" variant="outline" className="w-full" onClick={() => setContactOpen(false)}>Close</Button>
        </div>
      </Modal>}
      {refundForm && <Modal title={refundForm.mode==='request'?'Request a refund':refundForm.mode==='declined'?'Decline refund':'Record returned payment'} onClose={()=>{if(!busy)setRefundForm(null);}}>
        <form onSubmit={submitRefund} className="grid gap-4"><p>{r.reservation_reference} · {money(refundForm.amount)} {refundForm.mode==='request'?'available to return':'on this ticket'}</p>
          {refundForm.mode==='request' && <label className="booking-field">Amount to return<input required type="number" name="amount" min=".01" max={refundForm.amount} step=".01" defaultValue={refundForm.amount}/></label>}
          {refundForm.mode==='completed'?<label className="booking-field">Bank or provider return reference<input required name="reference" minLength={3}/></label>:<label className="booking-field">Reason<textarea required name="reason" minLength={3}/></label>}
          <p className="text-muted">{refundForm.mode==='completed'?'Confirm that the funds have been sent through the original payment channel.':refundForm.mode==='request'?'This creates a ticket for staff to review.':'The guest will see the decision.'}</p>
          <ErrorBox message={error}/><Button disabled={busy}>Confirm {refundForm.mode==='request'?'request':refundForm.mode==='completed'?'return':'decision'}</Button>
        </form></Modal>}
      {overdueConfirm && <Modal title="Apply late-checkout fee" onClose={()=>{if(!busy)setOverdueConfirm(false);}}>
        <div className="space-y-4 text-sm text-navy">
          <p className="m-0">{r.contact_name} · {r.reservation_reference}</p>
          <p className="m-0 rounded-lg bg-surface p-3">{overdueHours} billable hour{overdueHours===1?'':'s'} at {money(lateFeeRate)} per hour, plus applicable tax and service charge. The system calculates the final amount when you confirm.</p>
          <p className="m-0 text-xs text-muted">This fee is optional — close this dialog to check out without it. Any balance must be collected before checkout, and the guest will be notified.</p>
          <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>setOverdueConfirm(false)}>Not now</Button><Button type="button" size="sm" disabled={busy} onClick={async()=>{await mutate(`/reservations/${id}/overdue-charge`,'POST',{},'Late-checkout fee applied to the bill.');setOverdueConfirm(false);}}>Apply fee</Button></div>
        </div>
      </Modal>}
      {action && (
        <Modal
          title={actionLabels[action] ?? label(action)}
          onClose={() => {
            if (!busy) setAction(null);
          }}
        >
          <ErrorBox message={error} />
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              const reason = data.reason === 'Other' ? String(data.other_reason || '') : String(data.reason || '');
              void mutate(
                `/reservations/${id}/status`,
                'PATCH',
                { status: action, reason },
                'Reservation updated.',
              );
            }}
          >
            <div className="rounded-lg border border-[#c8d6e6] bg-[#edf3fa] px-3.5 py-3 text-sm text-[#1e2d4a]">
              <strong className="block text-sm">{r.contact_name}</strong>
              <span className="mt-0.5 block text-xs text-[#5a6578]">{r.reservation_reference}</span>
              <p className="mb-0 mt-2 leading-relaxed">
                {action === 'confirmed'
                  ? 'Confirm this reservation? The guest will see the booking as confirmed.'
                  : action === 'checked_out'
                    ? `Check out from ${r.hotel?.room_number ? `Room ${r.hotel.room_number}` : 'the assigned room'}? The room will move to Needs cleaning.`
                    : `Change status to ${label(action).toLowerCase()}? The guest will see this update on their booking.`}
              </p>
            </div>
            {action === 'checked_out' && <p className="m-0 text-xs leading-relaxed text-[#5a6578]">Confirm the balance is settled before continuing. The room will become available for housekeeping after checkout.</p>}
            {action === 'cancelled' ? <fieldset className="grid gap-2">
              <legend className="text-sm font-semibold text-navy">Cancellation reason</legend>
              {cancellationReasons.map((reason) => <label key={reason} className="!flex !flex-row items-center gap-3 rounded-lg border border-border-soft bg-surface px-3 py-2.5 text-sm font-normal text-navy"><input type="radio" name="reason" value={reason} required checked={note === reason} onChange={(e) => setNote(e.target.value)} />{reason}</label>)}
              {note === 'Other' && <label className="booking-field">Tell us more<textarea name="other_reason" required minLength={3} maxLength={1000} placeholder="Briefly explain the cancellation." /></label>}
            </fieldset> : null}
            <Button size="sm" className="bg-[#1e2d4a] text-white hover:bg-[#15223a]" disabled={busy}>{busy ? 'Updating…' : actionLabels[action]}</Button>
          </form>
        </Modal>
      )}
      {financial && (
        <Modal
          title="Record a payment"
          onClose={() => {
            if (!busy) setFinancial(false);
          }}
        >
          <ErrorBox message={error} />
          <div className="mb-5 flex items-start gap-2.5 rounded-[7px] border border-dashed border-[#b8b8b8] bg-[#f5f5f5] px-[15px] py-[13px] text-[13px] text-[#424242]">
            Record a payment already collected at the property. This action does not move money.
          </div>
          <form className="flex flex-col gap-[18px]" onSubmit={financialSubmit}>
            <>
                <label>
                  Amount (PHP)
                  <input
                    name="amount"
                    type="number"
                    min="0.01"
                    max={balance}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Method
                  <select name="payment_method">
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank transfer</option>
                    <option value="external_card">External card terminal</option>
                  </select>
                </label>
                <label>
                  Receipt / transaction reference
                  <input
                    name="transaction_reference"
                    required
                    minLength={3}
                    maxLength={100}
                    defaultValue={`CASH-${crypto.randomUUID().slice(0, 8).toUpperCase()}`}
                  />
                </label>
            </>
            <Button disabled={busy}>
              {busy ? 'Recording…' : 'Record payment'}
            </Button>
          </form>
        </Modal>
      )}
      {!staff && <ChatWidget />}
    </>
  );
}
