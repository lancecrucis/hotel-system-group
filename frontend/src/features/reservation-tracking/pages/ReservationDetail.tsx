import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Printer, Check, Clock, CalendarDays } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { Detail, HotelSettings, Invoice } from '../../../types/models';
import type { Room } from '../../../types/models';
import { tableDisplayLabel } from '../../../types/models';
import { PageHeader, Badge, ErrorBox, Success, Loading, Modal } from '../../../components/ui/common';
import { money, dateLabel, timestamp, label, day } from '../../../utils/format';
import { printReceipt } from '../../../utils/print';
import { actionLabels } from '../lib/actions';
import { OperationsActions } from '../components/OperationsActions';
import { ChatWidget } from '../../landing/components/ChatWidget';
function timeLabel(value: string) {
  const [hourText, minute] = value.slice(0, 5).split(':');
  const hour = Number(hourText);
  return `${hour % 12 || 12}:${minute} ${hour >= 12 ? 'PM' : 'AM'}`;
}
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
    roomsQuery = useQuery<{ rooms: Room[] }>('/hotel/rooms?include_unavailable=true', 30000),
    diningTablesQuery = useQuery<{tables:Array<{id:string;name:string;table_number:string;capacity:number;location_category:string;active:boolean}>}>(user?.role==='customer'?'/restaurant/settings':'/restaurant/tables',30000),
    [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [busy, setBusy] = useState(false),
    [action, setAction] = useState<string | null>(null),
    [rescheduling, setRescheduling] = useState(false),
    [financial, setFinancial] = useState(false),
    [note, setNote] = useState(''),
    [schedule, setSchedule] = useState({ check_in: '', check_out: '', reservation_date: '', start_time: '' }),
    [payAmount, setPayAmount] = useState(''),
    [checkSubtotal, setCheckSubtotal] = useState(''),
    [checkNote, setCheckNote] = useState('');
  const [assignmentRoomId, setAssignmentRoomId] = useState('');
  const [assignmentTableId, setAssignmentTableId] = useState('');
  const [refundForm,setRefundForm]=useState<{mode:'request'|'completed'|'declined';ticketId?:string;amount:number}|null>(null);
  const [benefitKind,setBenefitKind]=useState('');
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
    setSuccess('');
    try {
      await api(path, send(method, data));
      setAction(null);
      setFinancial(false);
      setRefundForm(null);
      setSuccess(message);
      query.reload();
      invoiceQuery.reload();
      roomsQuery.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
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
    ? ['pending', 'confirmed'].includes(r.status) && (user?.role === 'admin' || (r.reservation_type === 'hotel' ? user?.role === 'hotel_staff' : user?.role === 'restaurant_staff'))
    : user?.id === r.user_id && r.status === 'confirmed';
  const noShowAvailableAt = r.hotel && hotelSettingsQuery.data?.settings
    ? new Date(`${r.hotel.check_in}T${hotelSettingsQuery.data.settings.check_in_time.slice(0, 5)}:00+08:00`).getTime() + Number(hotelSettingsQuery.data.settings.no_show_grace_minutes) * 60000
    : null;
  const hotelNoShowReady = noShowAvailableAt !== null && Date.now() >= noShowAvailableAt;
  const noShowDescription = noShowAvailableAt === null
    ? 'Waiting for the hotel grace-period setting.'
    : `Available after ${new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(noShowAvailableAt)}.`;
  const latestPayment = payments.at(-1),
    latestRefund = refunds.at(-1);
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
    if (r.hotel && schedule.check_out <= schedule.check_in) {
      setError('Check-out must be after check-in.');
      return;
    }
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api(`/reservations/${id}/schedule`, send('PATCH', data));
      setRescheduling(false);
      setSuccess('Reservation rescheduled.');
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
      <Success message={success} />
      {r.status === 'pending' && (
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
            disabledStatuses={r.reservation_type === 'hotel' ? [...(!hotelNoShowReady?['no_show']:[]),...(!r.hotel?.room_id?['checked_in']:[])] : []}
            statusDescriptions={r.reservation_type === 'hotel' ? { no_show: noShowDescription, ...(!r.hotel?.room_id?{checked_in:'Assign a clean physical room before checking in.'}:{}) } : {}}
            busy={busy}
            utilityActions={[
              ...(canReschedule
                ? [{
                    key: 'reschedule',
                    title: 'Reschedule reservation',
                    description: 'Change the stay dates or dining time.',
                    onClick: () => {
                      setError('');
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
      {!staff && canReschedule && (
        <div className="print:hidden mb-5 flex justify-end">
          <Button variant="outline" onClick={() => {
            setError('');
            setSchedule(r.hotel
              ? { check_in: r.hotel.check_in, check_out: r.hotel.check_out, reservation_date: '', start_time: '' }
              : { check_in: '', check_out: '', reservation_date: r.restaurant!.reservation_date, start_time: r.restaurant!.start_time.slice(0, 5) });
            setRescheduling(true);
          }}>Change booking</Button>
        </div>
      )}
      {staff && r.hotel?.room_id && r.hotel.room_status === 'needs_preparation' && (
        <section className="print:hidden mb-5 flex flex-wrap items-center justify-between gap-3 border border-gold/40 bg-white p-4">
          <div><strong className="block text-sm text-navy">Room {r.hotel.room_number} · {label(r.hotel.housekeeping_status ?? 'unknown')}</strong><span className="text-xs text-muted">Move the room through cleaning, then inspect it before release.</span></div>
          {(['dirty', 'cleaning', 'clean'] as const).includes(r.hotel.housekeeping_status as 'dirty' | 'cleaning' | 'clean') && <Button disabled={busy} onClick={() => {
            const next = r.hotel!.housekeeping_status === 'dirty' ? 'cleaning' : r.hotel!.housekeeping_status === 'cleaning' ? 'clean' : 'inspected';
            const title = next === 'cleaning' ? 'Cleaning started.' : next === 'clean' ? 'Room marked clean.' : 'Room inspected and released.';
            if (r.hotel!.room_id) void mutate(`/hotel/rooms/${r.hotel!.room_id}/housekeeping`, 'PATCH', { housekeeping_status: next }, title);
          }}>{r.hotel.housekeeping_status === 'dirty' ? 'Start cleaning' : r.hotel.housekeeping_status === 'cleaning' ? 'Mark cleaned' : 'Inspect & release'}</Button>}
        </section>
      )}
      {staff && r.hotel && ['confirmed','checked_in'].includes(r.status) && (
        <section className="print:hidden mb-5 flex flex-wrap items-end gap-3 border border-gold/40 bg-white p-4">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs font-semibold text-navy" htmlFor="room-assignment">Physical room assignment</label>
            <select id="room-assignment" className="h-10 w-full rounded-md border border-border bg-white px-3 text-sm" value={assignmentRoomId || r.hotel.room_id || ''} onChange={(e)=>setAssignmentRoomId(e.target.value)}>
              <option value="">Choose a room…</option>
              {roomsQuery.data?.rooms.filter((room)=>room.room_type_id===r.hotel!.room_type_id&&room.capacity>=r.hotel!.guest_count&&room.status==='available'&&['clean','inspected'].includes(room.housekeeping_status??'')).map((room)=><option key={room.id} value={room.id}>{room.room_number} · {room.room_type}</option>)}
            </select>
          </div>
          <Button disabled={busy||!(assignmentRoomId||r.hotel.room_id)} onClick={()=>void mutate(`/reservations/${id}/room-assignment`,'PATCH',{room_id:assignmentRoomId||r.hotel!.room_id,reason:'Assigned or changed by front desk'},'Room assignment saved.')}>Assign room</Button>
          {!r.hotel.room_id&&<span className="text-xs text-danger">Assign a room before check-in.</span>}
        </section>
      )}
      {r.hotel && r.status==='checked_in' && hotelSettingsQuery.data && Number(hotelSettingsQuery.data.settings.max_late_checkout_hours)>0 && (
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
          <section className="border border-[#d4c4b0] bg-[#ffffff] p-[26px]">
            <h2 className="mb-2 text-lg font-semibold tracking-tight text-navy">Status timeline</h2>
            <ol className="relative ml-1 list-none space-y-5 border-l-2 border-[#ddd] pl-7">
              {history.map((h) => (
                <li key={h.id}>
              <span className="absolute -left-[15px] grid h-7 w-7 place-items-center rounded-full border-2 border-[#1f7a4d] bg-[#1f7a4d] text-white">
                    <Check size={12} />
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <strong>{label(h.new_status)}</strong>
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
          <section className="border border-[#d4c4b0] bg-[#ffffff] p-[26px]">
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
                  {staff && <Button size="sm" variant="outline" className="print:hidden" onClick={() => {
                    const rows: [string, string][] = [['Reservation', r.reservation_reference], ['Guest', r.contact_name]];
                    if (r.hotel) rows.push(['Stay', `${dateLabel(r.hotel.check_in)} – ${dateLabel(r.hotel.check_out)}`], ['Room', `${r.hotel.room_type} · ${r.hotel.room_number||'Not assigned'}`]);
                    else rows.push(['Dining date', dateLabel(r.restaurant!.reservation_date)], ['Table', r.restaurant!.table_name ?? 'Unassigned']);
                    rows.push(['Internal statement reference', invoiceQuery.data!.invoice!.invoice_number], ['Subtotal', money(r.subtotal_amount)], ['Tax', money(r.tax_amount)], ['Service fee', money(r.service_fee_amount)]);
                    if(r.benefit)rows.push(['POS benefit discount',money(r.benefit.discount_amount)],['Eligible guests',String(r.benefit.eligible_count)],['POS reference',r.benefit.external_reference]);
                    rows.push(['Total', money(r.total_amount)]);
                    printReceipt(r.hotel ? 'Room booking statement' : 'Dining booking statement', rows);
                  }}>Print statement</Button>}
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
                  Request external refund
                </Button>
              )}
            {(payments.length > 0 || refunds.length > 0 || query.data.refund_tickets.length > 0) && (
              <div className="mt-4 space-y-3 border-t border-[#d4c4b0] pt-4">
                {payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div><strong className="block">{money(p.amount)} · {label(p.payment_method)}</strong><small>{p.transaction_reference} · {timestamp(p.paid_at)}</small><Badge status={p.payment_status} /></div>
                    <Button size="sm" variant="outline" className="print:hidden" onClick={() => printReceipt('Payment record', [['Payment reference', p.transaction_reference], ['Reservation', r.reservation_reference], ['Guest', r.contact_name], ['Payment date', timestamp(p.paid_at)], ['Payment method', label(p.payment_method)], ['Amount received', money(p.amount)]])}>Print payment record</Button>
                  </div>
                ))}
                {refunds.map((f) => (
                  <div key={f.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div><strong className="block">Refund returned · {money(f.refund_amount)}</strong><small>{f.refund_reference} · {f.processed_at ? timestamp(f.processed_at) : 'Recorded'}</small><p>{f.refund_reason}</p></div>
                    {staff && <Button size="sm" variant="outline" className="print:hidden" onClick={() => printReceipt('Refund record', [['Refund reference', f.refund_reference], ['Reservation', r.reservation_reference], ['Guest', r.contact_name], ['Refund date', f.processed_at ? timestamp(f.processed_at) : ''], ['Amount returned', money(f.refund_amount)], ['Reason', f.refund_reason]])}>Print refund record</Button>}
                  </div>
                ))}
                {query.data.refund_tickets.map((ticket) => <article key={ticket.id} className="rounded-lg border border-gold/30 bg-cream/50 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div><strong className="block">Refund ticket {ticket.ticket_reference}</strong><small>Requested {timestamp(ticket.requested_at)} · {money(ticket.requested_amount)}</small></div><Badge status={ticket.status} /></div>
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
            <p className="text-sm leading-relaxed text-muted">Choose the new {r.hotel ? 'stay dates' : 'dining date and time'}. {staff ? 'The guest will be notified when you save.' : 'Your reservation will update when you save.'}</p>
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
            <div className="flex flex-wrap justify-end gap-2 border-t border-border-soft pt-4"><Button type="button" variant="outline" disabled={busy} onClick={() => setRescheduling(false)}>Cancel</Button><Button disabled={busy || Boolean(r.hotel && schedule.check_in && schedule.check_out && schedule.check_out <= schedule.check_in)}>
              {busy ? 'Saving new schedule…' : 'Save new schedule'}
            </Button></div>
          </form>
        </Modal>
      )}
      {refundForm && <Modal title={refundForm.mode==='request'?'Request a refund':refundForm.mode==='declined'?'Decline refund':'Record returned payment'} onClose={()=>{if(!busy)setRefundForm(null);}}>
        <form onSubmit={submitRefund} className="grid gap-4"><p>{r.reservation_reference} · {money(refundForm.amount)} {refundForm.mode==='request'?'available to return':'on this ticket'}</p>
          {refundForm.mode==='request' && <label className="booking-field">Amount to return<input required type="number" name="amount" min=".01" max={refundForm.amount} step=".01" defaultValue={refundForm.amount}/></label>}
          {refundForm.mode==='completed'?<label className="booking-field">Bank or provider return reference<input required name="reference" minLength={3}/></label>:<label className="booking-field">Reason<textarea required name="reason" minLength={3}/></label>}
          <p className="text-muted">{refundForm.mode==='completed'?'Confirm that the funds have been sent through the original payment channel.':refundForm.mode==='request'?'This creates a ticket for staff to review.':'The guest will see the decision.'}</p>
          <ErrorBox message={error}/><Button disabled={busy}>Confirm {refundForm.mode==='request'?'request':refundForm.mode==='completed'?'return':'decision'}</Button>
        </form></Modal>}
      {action && (
        <Modal
          title={actionLabels[action] ?? label(action)}
          onClose={() => {
            if (!busy) setAction(null);
          }}
        >
          <ErrorBox message={error} />
          <form
            className="flex flex-col gap-[18px]"
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              void mutate(
                `/reservations/${id}/status`,
                'PATCH',
                { status: action, reason: data.reason || '' },
                'Reservation updated.',
              );
            }}
          >
            <p>
              {action === 'confirmed'
                ? 'Confirm this reservation? The guest will see the booking as confirmed.'
                : `Change status to ${label(action).toLowerCase()}? The guest will see this update on their booking.`}
            </p>
            <label>
              {action === 'cancelled' ? 'Cancellation reason' : 'Note (optional)'}
              <textarea
                name="reason"
                required={action === 'cancelled'}
                maxLength={1000}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <Button disabled={busy}>{busy ? 'Updating…' : actionLabels[action]}</Button>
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
