import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge, ErrorBox, Loading, Modal, Success } from '../../../components/ui/common';
import { CheckoutQrPayment } from './CheckoutQrPayment';
import { api, send } from '../../../services/client';
import { notify } from '../../../lib/toast';
import { dateLabel, label, money } from '../../../utils/format';
import type { HotelSettings, Reservation, Room } from '../../../types/models';

/* ---------- time helpers (all hotel times are Asia/Manila) ---------- */

/** "2026-12-11T14:00" (Manila local) → epoch ms. */
export const localMs = (value: string) => Date.parse(`${value}:00+08:00`);
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
export const timeLabel = (value: string) => timeFormat.format(new Date(`${value}:00Z`));
function span(ms: number) {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d`;
}
export const balanceDue = (r: Reservation) =>
  Math.max(0, Math.round((Number(r.total_amount) - Number(r.paid_amount) + Number(r.refunded_amount)) * 100) / 100);

/** Live hold countdown; calls onExpired once when the hold runs out. */
export function HoldCountdown({ expiresAt, onExpired }: { expiresAt: string; onExpired?: () => void }) {
  const [now, setNow] = useState(Date.now());
  const remaining = Date.parse(expiresAt) - now;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (remaining > 0) return;
    // Give the server's hold-expiry worker a moment, then refresh so the row disappears.
    const timer = window.setTimeout(() => onExpired?.(), 5_000);
    return () => window.clearTimeout(timer);
  }, [remaining <= 0]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className={`mt-1 block text-xs font-semibold tabular-nums ${remaining <= 5 * 60_000 ? 'text-danger' : 'text-navy'}`} role="timer">
      {remaining > 0 ? `Expires in ${span(remaining)}` : 'Hold expired · releasing room'}
    </span>
  );
}

/* ---------- filters ---------- */

export type StayKind = 'arrivals' | 'occupied' | 'departures';
type Filter = 'all' | 'today' | 'upcoming' | 'overdue';
const filterOptions: Record<StayKind, Filter[]> = {
  arrivals: ['today', 'upcoming', 'overdue'],
  occupied: ['all', 'today', 'upcoming', 'overdue'],
  departures: ['today', 'upcoming', 'overdue'],
};
const filterNames: Record<Filter, string> = { all: 'All', today: 'Today', upcoming: 'Upcoming', overdue: 'Overdue' };

function matches(kind: StayKind, filter: Filter, r: Reservation, today: string, now: number) {
  if (!r.hotel) return false;
  const day = kind === 'arrivals' ? r.hotel.check_in : r.hotel.check_out;
  const expected = kind === 'arrivals' ? r.schedule?.expected_check_in : r.schedule?.expected_check_out;
  if (filter === 'all') return true;
  if (filter === 'today') return day === today;
  if (filter === 'upcoming') return day > today;
  return Boolean(expected && localMs(expected) < now);
}

/* ---------- action rows for Arrivals / In-house / Departures ---------- */

type Dialog = { type: 'check_in' | 'check_out' | 'charge' | 'details' | 'manage'; reservation: Reservation } | null;

export function StayRows({ kind, reservations, today, onDone }: {
  kind: StayKind;
  reservations: Reservation[];
  today: string;
  onDone: () => void;
}) {
  const [filter, setFilter] = useState<Filter>(filterOptions[kind][0]);
  const [now, setNow] = useState(Date.now());
  const [dialog, setDialog] = useState<Dialog>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const visible = reservations.filter((r) => matches(kind, filter, r, today, now));
  const showBalance = kind !== 'arrivals';
  const close = () => setDialog(null);
  const done = () => { setDialog(null); onDone(); };
  const empty = {
    arrivals: { today: 'No paid arrivals due today', upcoming: 'No arrivals in the next 7 days', overdue: 'No missed arrivals', all: '' },
    occupied: { all: 'No guests are checked in', today: 'No in-house guests leave today', upcoming: 'No later departures', overdue: 'No overdue checkouts' },
    departures: { today: 'No departures due today', upcoming: 'No later departures', overdue: 'No overdue checkouts', all: '' },
  }[kind][filter];

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter by schedule">
        {filterOptions[kind].map((option) => {
          const count = reservations.filter((r) => matches(kind, option, r, today, now)).length;
          return (
            <Button key={option} type="button" size="sm" variant={filter === option ? 'default' : 'outline'} aria-pressed={filter === option} onClick={() => setFilter(option)}>
              {filterNames[option]} <span className={`ml-1 tabular-nums ${option === 'overdue' && count ? 'font-bold' : 'opacity-70'}`}>{count}</span>
            </Button>
          );
        })}
      </div>
      {visible.length === 0 ? (
        <p className="m-0 rounded-lg border border-dashed border-border-soft px-4 py-6 text-center text-sm text-muted">{empty}</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse bg-white text-left text-xs">
            <thead>
              <tr>
                {['Guest', 'Room', 'Guests', 'Check-in', 'Check-out', ...(showBalance ? ['Balance'] : [])].map((heading) => (
                  <th key={heading} className="whitespace-nowrap border-b border-[#e8edf5] bg-[#faf9f7] px-4 py-3 text-xs font-semibold text-[#1e2d4a]">{heading}</th>
                ))}
                <th className="border-b border-[#e8edf5] bg-[#faf9f7] px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const stay = r.hotel!;
                const due = balanceDue(r);
                const inMs = r.schedule ? localMs(r.schedule.expected_check_in) - now : 0;
                const outMs = r.schedule ? localMs(r.schedule.expected_check_out) - now : 0;
                return (
                  <tr key={r.id} className="border-b border-[#e8edf5] last:border-b-0">
                    <td className="px-4 py-3 align-top text-[#1e2d4a]">
                      <button type="button" className="text-left font-semibold text-navy underline-offset-2 hover:underline" onClick={() => setDialog({ type: 'details', reservation: r })}>
                        {r.contact_name}
                      </button>
                      <small className="mt-1 block text-xs text-[#5a6578]">{r.reservation_reference}</small>
                    </td>
                    <td className="px-4 py-3 align-top text-[#1e2d4a]">
                      {stay.room_number ? `Room ${stay.room_number}` : <span className="text-[#9d421c]">Not assigned</span>}
                      <small className="mt-1 block text-xs text-[#5a6578]">{stay.room_type}</small>
                    </td>
                    <td className="px-4 py-3 align-top tabular-nums text-[#1e2d4a]">{stay.guest_count}</td>
                    <td className="px-4 py-3 align-top text-[#1e2d4a]">
                      {dateLabel(stay.check_in)}
                      {r.schedule && <small className="mt-1 block text-xs text-[#5a6578]">{kind === 'arrivals' ? 'Expected' : 'Arrived by'} {timeLabel(r.schedule.expected_check_in)}</small>}
                      {kind === 'arrivals' && r.schedule && inMs < 0 && <small className="mt-1 block text-xs font-semibold text-danger">Overdue · {span(inMs)} late</small>}
                    </td>
                    <td className="px-4 py-3 align-top text-[#1e2d4a]">
                      {dateLabel(stay.check_out)}
                      {r.schedule && <small className="mt-1 block text-xs text-[#5a6578]">By {timeLabel(r.schedule.expected_check_out)}</small>}
                      {kind !== 'arrivals' && r.schedule && (
                        <small className={`mt-1 block text-xs font-semibold tabular-nums ${outMs <= 0 ? 'text-danger' : 'text-navy'}`}>
                          {outMs <= 0 ? `Overdue · ${span(outMs)} past checkout` : `${span(outMs)} left`}
                        </small>
                      )}
                    </td>
                    {showBalance && (
                      <td className={`px-4 py-3 align-top font-semibold tabular-nums ${due > 0 ? 'text-danger' : 'text-success'}`}>
                        {due > 0 ? money(due) : 'Paid'}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right align-top">
                      <span className="flex flex-wrap items-center justify-end gap-2">
                        {kind === 'arrivals' && <Button type="button" size="sm" onClick={() => setDialog({ type: 'check_in', reservation: r })}>Check in</Button>}
                        {kind === 'occupied' && <>
                          <Button type="button" size="sm" variant="outline" onClick={() => setDialog({ type: 'manage', reservation: r })}>Manage stay</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setDialog({ type: 'charge', reservation: r })}>Add charge</Button>
                        </>}
                        {kind !== 'arrivals' && <Button type="button" size="sm" onClick={() => setDialog({ type: 'check_out', reservation: r })}>Check out</Button>}
                        {kind !== 'occupied' && <Button type="button" size="sm" variant="ghost" onClick={() => setDialog({ type: 'details', reservation: r })}>Details</Button>}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {dialog?.type === 'check_in' && <CheckInDialog reservation={dialog.reservation} today={today} onClose={close} onDone={done} />}
      {dialog?.type === 'check_out' && <CheckOutDialog reservationId={dialog.reservation.id} onClose={close} onDone={done} />}
      {dialog?.type === 'charge' && <AddChargeDialog reservation={dialog.reservation} onClose={close} onDone={done} />}
      {(dialog?.type === 'details' || dialog?.type === 'manage') && (
        <ReservationQuickPanel reservationId={dialog.reservation.id} manage={dialog.type === 'manage'} onClose={close} onChanged={onDone}
          onCheckOut={() => setDialog({ type: 'check_out', reservation: dialog.reservation })}
          onAddCharge={() => setDialog({ type: 'charge', reservation: dialog.reservation })} />
      )}
    </div>
  );
}

/* ---------- dialogs ---------- */

function GuestSummary({ r, children }: { r: Reservation; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-[#c8d6e6] bg-[#edf3fa] px-3.5 py-3 text-sm text-[#1e2d4a]">
      <strong className="block text-sm">{r.contact_name}</strong>
      <span className="mt-0.5 block text-xs text-[#5a6578]">
        {r.reservation_reference}{r.hotel ? ` · ${r.hotel.room_type} · ${r.hotel.guest_count} guest${r.hotel.guest_count === 1 ? '' : 's'}` : ''}
      </span>
      {children}
    </div>
  );
}

const fieldClass = 'mt-1 block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-navy';

/** The room a booking already holds, and whether it can take the guest right now. */
type HeldRoom = { number: string; blocked: string | null; ready: boolean };

export function CheckInDialog({ reservation: r, today, onClose, onDone }: { reservation: Reservation; today: string; onClose: () => void; onDone: () => void }) {
  const stay = r.hotel!;
  // Every booking already holds a specific room: `inventory_room_id` when the guest booked a
  // category, `room_id` once the desk confirmed one. Staff only pick a room when nothing usable
  // is held — the held room's condition is unknown until we load it, or it is dirty, in
  // maintenance, or out of service.
  const heldRoomId = stay.room_id ?? stay.inventory_room_id ?? null;
  // `occupied` here always means another guest: this dialog only ever runs for a stay that is
  // not yet in-house.
  const heldConfirmed = Boolean(stay.room_id) && !['maintenance', 'inactive', 'needs_preparation', 'occupied'].includes(String(stay.room_status));
  const needsList = !heldConfirmed;
  const [rooms, setRooms] = useState<Room[] | null>(needsList ? null : []);
  const [roomId, setRoomId] = useState('');
  const [heldRoom, setHeldRoom] = useState<HeldRoom | null>(
    heldConfirmed ? { number: stay.room_number ?? '', blocked: null, ready: true } : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!needsList) return;
    const from = stay.check_in < today ? today : stay.check_in;
    if (stay.check_out <= from) { setRooms([]); setHeldRoom(null); return; }
    const query = new URLSearchParams({ check_in: from, check_out: stay.check_out, guests: String(stay.guest_count), include_unavailable: 'true', reservation_id: r.id });
    api<{ rooms: Room[] }>(`/hotel/rooms?${query}`)
      .then(({ rooms: list }) => {
        // Ready rooms in the booked category. The stay's own hold drops out of `available`,
        // so the held room is only offered when nothing else blocks it.
        const ready = list.filter((room) => room.room_type_id === stay.room_type_id && room.status === 'available'
          && ['clean', 'inspected'].includes(room.housekeeping_status ?? '') && room.available);
        setRooms(ready);
        const held = heldRoomId ? list.find((room) => room.id === heldRoomId) : undefined;
        const usable = Boolean(held && held.status === 'available' && ['clean', 'inspected'].includes(held.housekeeping_status ?? '') && held.available);
        setHeldRoom(held ? {
          number: held.room_number,
          blocked: usable ? null
            : held.status === 'needs_preparation' ? label(held.housekeeping_status ?? 'needs preparation')
              : held.status !== 'available' ? label(held.status)
                : 'booked by another guest',
          ready: usable,
        } : null);
        if (!usable) setRoomId(ready.find((room) => room.id === stay.inventory_room_id)?.id ?? ready[0]?.id ?? '');
      })
      .catch((cause) => { setRooms([]); setHeldRoom(null); setError((cause as Error).message); });
  }, [needsList, heldRoomId, r.id, stay.check_in, stay.check_out, stay.guest_count, stay.room_type_id, stay.inventory_room_id, stay.room_status, today]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!heldRoom?.ready) {
        if (!roomId) throw new Error('Choose a ready room first.');
        await api(`/reservations/${r.id}/room-assignment`, send('PATCH', {
          room_id: roomId,
          reason: heldRoom ? `Reassigned because room ${heldRoom.number} was unavailable` : 'Assigned at check-in',
        }));
      }
      await api(`/reservations/${r.id}/status`, send('PATCH', { status: 'checked_in' }));
      notify.success(`${r.contact_name} is checked in.`);
      onDone();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Check in" onClose={() => { if (!busy) onClose(); }}>
      <ErrorBox message={error} />
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <GuestSummary r={r}>
          <p className="mb-0 mt-2 leading-relaxed">
            {dateLabel(stay.check_in)} – {dateLabel(stay.check_out)}
            {r.schedule ? ` · expected ${timeLabel(r.schedule.expected_check_in)}` : ''}
          </p>
        </GuestSummary>
        {rooms === null ? <Loading /> : heldRoom?.ready ? (
          <p className="m-0 text-sm text-navy">Room <strong>{heldRoom.number}</strong> will be marked occupied.</p>
        ) : rooms.length === 0 ? (
          <p className="m-0 text-sm text-danger">No clean room in this category is free for these dates. Finish housekeeping on a room or open the full reservation to change the stay.</p>
        ) : (
          <label className="text-sm font-medium text-navy">{heldRoom ? `Room ${heldRoom.number} is ${heldRoom.blocked} — choose an equivalent room` : 'Assign a room'}
            <select className={fieldClass} value={roomId} onChange={(event) => setRoomId(event.target.value)} required>
              {rooms.map((room) => <option key={room.id} value={room.id}>Room {room.room_number} · {label(room.housekeeping_status ?? '')}</option>)}
            </select>
          </label>
        )}
        <p className="m-0 text-xs text-[#5a6578]">The guest is notified. Checking in before the property's check-in time is recorded as an early check-in.</p>
        <Button disabled={busy || (!heldRoom?.ready && !roomId)}>{busy ? 'Checking in…' : 'Check in'}</Button>
      </form>
    </Modal>
  );
}

type Detail = {
  reservation: Reservation;
  history: Array<{ new_status: string; reason: string; changed_at: string }>;
  payments: Array<{ id: string; amount: string; payment_method: string; created_at: string }>;
  late_checkout_requests: Array<{ id: string; status: string; requested_hours: number; requested_until: string }>;
  allowed_actions: string[];
};

export function CheckOutDialog({ reservationId, onClose, onDone }: { reservationId: string; onClose: () => void; onDone: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [settings, setSettings] = useState<HotelSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [version, setVersion] = useState(0);
  const [qrPaid, setQrPaid] = useState('');
  useEffect(() => {
    api<Detail>(`/reservations/${reservationId}`).then(setDetail).catch((cause) => setError((cause as Error).message));
  }, [reservationId, version]);
  // Reopening the modal while a QR Ph code is open goes straight back to it.
  useEffect(() => {
    api<{ qr: { status: string } | null }>(`/payments/checkout-qr/${reservationId}`)
      .then((value) => { if (value.qr && ['creating', 'pending', 'needs_review'].includes(value.qr.status)) setMethod('qr_ph'); })
      .catch(() => undefined);
  }, [reservationId]);
  // Stable so the QR panel's listeners are not re-created on every render.
  const handleQrPaid = useCallback((amount: number, paymentReference: string | null) => {
    setQrPaid(`QR Ph payment of ${money(amount)} received${paymentReference ? ` (${paymentReference})` : ''}.`);
    setVersion((value) => value + 1);
  }, []);
  useEffect(() => {
    api<{ settings: HotelSettings }>('/hotel/settings')
      .then((value) => setSettings(value.settings))
      .catch(() => setSettings(null));
  }, []);

  if (!detail) return <Modal title="Check out" onClose={onClose}>{error ? <ErrorBox message={error} /> : <Loading />}</Modal>;
  const r = detail.reservation;
  const due = balanceDue(r);
  const overdueCharged = detail.history.some((entry) => entry.new_status === 'overdue_charge');
  // The stay is late only after the property's checkout time (or an approved extension) has passed.
  const checkoutDeadline = r.hotel && settings?.check_out_time
    ? localMs(`${r.hotel.check_out}T${settings.check_out_time.slice(0, 5)}`)
    : 0;
  const approvedUntil = detail.late_checkout_requests
    .filter((request) => request.status === 'approved')
    .reduce((latest, request) => Math.max(latest, Date.parse(request.requested_until)), 0);
  const deadline = Math.max(checkoutDeadline, approvedUntil);
  const overdueHours = deadline > 0 && Date.now() > deadline ? Math.ceil((Date.now() - deadline) / 3_600_000) : 0;
  const hourlyRate = Number(settings?.late_checkout_hourly_rate ?? 0);
  const canApplyLateFee = overdueHours > 0 && hourlyRate > 0 && !overdueCharged;

  async function run(action: () => Promise<unknown>, success: string, finish = false) {
    setBusy(true);
    setError('');
    try {
      await action();
      notify.success(success);
      if (finish) onDone(); else setVersion((value) => value + 1);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function applyLateFee() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ charge: { hours: number; amount: number } }>(
        `/reservations/${r.id}/overdue-charge`,
        send('POST'),
      );
      notify.success(`Late fee applied: ${money(result.charge.amount)} for ${result.charge.hours} hour(s).`);
      setVersion((value) => value + 1);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Check out" onClose={() => { if (!busy) onClose(); }}>
      <ErrorBox message={error} />
      <Success message={qrPaid} />
      <div className="flex flex-col gap-4">
        <GuestSummary r={r}>
          <p className="mb-0 mt-2 leading-relaxed">{r.hotel?.room_number ? `Room ${r.hotel.room_number}` : 'No room'} · checkout {r.hotel ? dateLabel(r.hotel.check_out) : ''}</p>
        </GuestSummary>
        <div className="flex items-center justify-between rounded-lg border border-border-soft px-3.5 py-3 text-sm">
          <span className="text-muted">Outstanding balance</span>
          <strong className={`tabular-nums ${due > 0 ? 'text-danger' : 'text-success'}`}>{due > 0 ? money(due) : 'Paid in full'}</strong>
        </div>
        {settings && overdueHours > 0 && hourlyRate <= 0 && !overdueCharged && (
          <p className="m-0 rounded-lg border border-border-soft bg-surface px-3.5 py-3 text-sm text-muted">
            Checkout time passed {overdueHours} hour{overdueHours === 1 ? '' : 's'} ago. No late-checkout rate is configured, so no fee applies — check out as usual.
          </p>
        )}
        {canApplyLateFee && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gold/40 bg-gold/10 px-3.5 py-3 text-sm text-navy">
            <span className="min-w-0">
              Past checkout by {overdueHours} hour{overdueHours === 1 ? '' : 's'}.
              <span className="mt-0.5 block text-xs text-muted">The late fee is optional — check out without it and no charge is added.</span>
            </span>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void applyLateFee()}>
              Apply late fee · {money(hourlyRate * overdueHours)}
            </Button>
          </div>
        )}
        {overdueCharged && (
          <p className="m-0 text-xs text-muted">Late-checkout fee recorded. Collect the balance, then check out.</p>
        )}
        {due > 0 && (
          <form className="grid gap-3 rounded-lg border border-border-soft p-3.5" onSubmit={(event) => {
            event.preventDefault();
            if (method === 'qr_ph') return;
            void run(() => api(`/reservations/${r.id}/payments`, send('POST', { amount: due, payment_method: method, transaction_reference: reference })), `${money(due)} recorded.`);
          }}>
            <p className="m-0 text-sm font-semibold text-navy">Collect {money(due)} before checkout</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-navy">Method
                <select className={fieldClass} value={method} onChange={(event) => setMethod(event.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="external_card">Card (terminal)</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="qr_ph">QR Ph (scan to pay)</option>
                </select>
              </label>
              {method !== 'qr_ph' && (
                <label className="text-xs font-medium text-navy">Receipt or reference
                  <input className={fieldClass} value={reference} onChange={(event) => setReference(event.target.value)} minLength={3} maxLength={100} required placeholder="e.g. OR-1024" />
                </label>
              )}
            </div>
            {method === 'qr_ph'
              ? <CheckoutQrPayment reservationId={r.id} onPaid={handleQrPaid} />
              : <Button variant="outline" disabled={busy}>Record payment</Button>}
          </form>
        )}
        <p className="m-0 text-xs text-[#5a6578]">The room moves to cleaning and the guest is notified.</p>
        <Button type="button" disabled={busy || due > 0} onClick={() => void run(() => api(`/reservations/${r.id}/status`, send('PATCH', { status: 'checked_out' })), `${r.contact_name} is checked out. Room sent to cleaning.`, true)}>
          {busy ? 'Saving…' : 'Check out'}
        </Button>
        <p className="m-0 text-center text-xs"><Link className="underline underline-offset-2" to={`/reservations/${r.id}`}>Open full reservation for refunds or detailed billing</Link></p>
      </div>
    </Modal>
  );
}

export function AddChargeDialog({ reservation: r, onClose, onDone }: { reservation: Reservation; onClose: () => void; onDone: () => void }) {
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api<{ charge: { amount: number } }>(`/reservations/${r.id}/charges`, send('POST', { description, amount: Number(amount) }));
      notify.success(`${money(result.charge.amount)} added to ${r.contact_name}'s bill.`);
      onDone();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Add charge" onClose={() => { if (!busy) onClose(); }}>
      <ErrorBox message={error} />
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <GuestSummary r={r} />
        <label className="text-sm font-medium text-navy">What is the charge for?
          <input className={fieldClass} value={description} onChange={(event) => setDescription(event.target.value)} minLength={2} maxLength={200} required placeholder="e.g. Minibar, extra towels, room service" />
        </label>
        <label className="text-sm font-medium text-navy">Amount before tax and service (PHP)
          <input className={fieldClass} type="number" inputMode="decimal" min="0.01" max="1000000" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        </label>
        <p className="m-0 text-xs text-[#5a6578]">The property's tax and service rates are added, the same as other room charges. The guest is notified.</p>
        <Button disabled={busy}>{busy ? 'Adding…' : 'Add charge'}</Button>
      </form>
    </Modal>
  );
}

export function ReportMaintenanceDialog({ room, onClose, onDone }: { room: { id: string; room_number: string }; onClose: () => void; onDone: () => void }) {
  const [issue, setIssue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/hotel/rooms/${room.id}/maintenance`, send('POST', { issue }));
      notify.success(`Maintenance reported for room ${room.room_number}.`);
      onDone();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`Report maintenance · Room ${room.room_number}`} onClose={() => { if (!busy) onClose(); }}>
      <ErrorBox message={error} />
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <label className="text-sm font-medium text-navy">Describe the issue
          <textarea className={fieldClass} rows={3} value={issue} onChange={(event) => setIssue(event.target.value)} minLength={3} maxLength={1000} required placeholder="e.g. Shower drain is blocked" />
        </label>
        <p className="m-0 text-xs text-[#5a6578]">The room is taken out of service until the work is resolved.</p>
        <Button disabled={busy}>{busy ? 'Reporting…' : 'Report maintenance'}</Button>
      </form>
    </Modal>
  );
}

/* ---------- quick details / manage stay side panel ---------- */

export function ReservationQuickPanel({ reservationId, manage = false, onClose, onChanged, onCheckOut, onAddCharge }: {
  reservationId: string;
  manage?: boolean;
  onClose: () => void;
  onChanged?: () => void;
  onCheckOut?: () => void;
  onAddCharge?: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    api<Detail>(`/reservations/${reservationId}`).then(setDetail).catch((cause) => setError((cause as Error).message));
  }, [reservationId, version]);

  async function reviewLateCheckout(requestId: string, status: 'approved' | 'declined') {
    setBusy(true);
    setError('');
    try {
      await api(`/late-checkout/${requestId}`, send('PATCH', { status }));
      notify.success(status === 'approved' ? 'Late checkout approved and charged.' : 'Late checkout declined.');
      setVersion((value) => value + 1);
      onChanged?.();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const r = detail?.reservation;
  const rows: Array<[string, ReactNode]> = r ? [
    ['Status', <Badge key="s" status={r.status} />],
    ['Guest', r.contact_name],
    ['Phone', r.contact_phone],
    ['Email', r.contact_email],
    ...(r.hotel ? [
      ['Room', r.hotel.room_number ? `Room ${r.hotel.room_number} · ${r.hotel.room_type}` : `${r.hotel.room_type} · not assigned`],
      ['Guests', String(r.hotel.guest_count)],
      ['Stay', `${dateLabel(r.hotel.check_in)} – ${dateLabel(r.hotel.check_out)}`],
    ] as Array<[string, ReactNode]> : r.restaurant ? [
      ['Table', r.restaurant.table_name ?? 'Not assigned'],
      ['Guests', String(r.restaurant.guest_count)],
      ['Visit', `${dateLabel(r.restaurant.reservation_date)} · ${r.restaurant.start_time.slice(0, 5)}`],
    ] as Array<[string, ReactNode]> : []),
    ['Total', money(r.total_amount)],
    ['Balance', balanceDue(r) > 0 ? money(balanceDue(r)) : 'Paid'],
  ] : [];
  const pendingLate = detail?.late_checkout_requests.filter((request) => request.status === 'requested') ?? [];
  const requests = r?.hotel?.special_requests || r?.restaurant?.special_requests;

  return (
    <Modal title={manage ? 'Manage stay' : 'Reservation details'} onClose={onClose}
      className="!m-0 !ml-auto !h-dvh !max-h-dvh !w-full !max-w-[440px] !rounded-none">
      <ErrorBox message={error} />
      {!detail ? (!error && <Loading />) : r && (
        <div className="flex flex-col gap-5">
          <p className="m-0 font-mono text-xs text-muted">{r.reservation_reference}</p>
          <dl className="m-0 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
            {rows.map(([term, value]) => <div key={term} className="contents"><dt className="text-muted">{term}</dt><dd className="m-0 break-words text-navy">{value}</dd></div>)}
          </dl>
          {requests && <div><p className="m-0 text-xs font-semibold text-muted">Special requests</p><p className="mb-0 mt-1 text-sm text-navy">{requests}</p></div>}
          {manage && r.status === 'checked_in' && (
            <section className="flex flex-col gap-2 border-t border-border-soft pt-4" aria-label="Stay actions">
              <p className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Stay actions</p>
              {pendingLate.map((request) => (
                <div key={request.id} className="rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm text-navy">
                  Late checkout requested: {request.requested_hours} extra hour{request.requested_hours === 1 ? '' : 's'}.
                  <span className="mt-2 flex gap-2">
                    <Button type="button" size="sm" disabled={busy} onClick={() => void reviewLateCheckout(request.id, 'approved')}>Approve</Button>
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void reviewLateCheckout(request.id, 'declined')}>Decline</Button>
                  </span>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {onAddCharge && <Button type="button" size="sm" variant="outline" onClick={onAddCharge}>Add charge</Button>}
                {onCheckOut && <Button type="button" size="sm" onClick={onCheckOut}>Check out</Button>}
              </div>
            </section>
          )}
          {detail.history.length > 0 && (
            <section className="border-t border-border-soft pt-4" aria-label="Recent activity">
              <p className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Recent activity</p>
              <ul className="m-0 mt-2 list-none space-y-2 p-0 text-xs text-navy">
                {detail.history.slice(-4).reverse().map((entry, index) => (
                  <li key={index}><strong className="font-semibold">{label(entry.new_status)}</strong> · {entry.reason}</li>
                ))}
              </ul>
            </section>
          )}
          <div className="border-t border-border-soft pt-4">
            <Button asChild variant="outline" className="w-full"><Link to={`/reservations/${r.id}`}>Open full reservation</Link></Button>
            <p className="mb-0 mt-2 text-center text-xs text-muted">For refunds, rescheduling, detailed billing, or editing guest records.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
