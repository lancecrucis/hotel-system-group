import { Button } from '@/components/ui/button';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { BedDouble, Check, Clock3, UtensilsCrossed, Users } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { Reservation, Room, Settings } from '../../../types/models';
import { ErrorBox, Loading } from '../../../components/ui/common';
import { PANEL, SECTION_LABEL } from '../../../lib/ui';
import { dateLabel, day, money, nights } from '../../../utils/format';

type BookingType = 'hotel' | 'restaurant';
interface Slot {
  start_time: string;
  end_time: string;
  available: boolean;
  available_seats: number;
  tables: { capacity: number; available: boolean; display_label?: string }[];
}

export function WalkInReservation() {
  const navigate = useNavigate();
  const { user } = useAuth();
  // Each desk only creates its own reservation type; admin chooses.
  const fixedType: BookingType | null =
    user?.role === 'hotel_staff' ? 'hotel' : user?.role === 'restaurant_staff' ? 'restaurant' : null;
  const [type, setType] = useState<BookingType>(fixedType ?? 'hotel');
  const [checkIn, setCheckIn] = useState(day());
  const [checkOut, setCheckOut] = useState(day(1));
  const [diningDate, setDiningDate] = useState(day());
  const [guests, setGuests] = useState('2');
  const [roomId, setRoomId] = useState('');
  const [roomSearch, setRoomSearch] = useState('');
  const [paymentKind, setPaymentKind] = useState<'deposit' | 'full'>('deposit');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer' | 'external_card'>('cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const roomParams = new URLSearchParams({ check_in: checkIn, check_out: checkOut, guests });
  const rooms = useQuery<{ rooms: Room[]; room_types: string[] }>(`/hotel/rooms?${roomParams}`);
  const diningParams = new URLSearchParams({ date: diningDate, guests });
  const dining = useQuery<{ slots: Slot[]; settings: Settings }>(
    `/restaurant/availability?${diningParams}`,
  );
  const availableRooms = rooms.data?.rooms.filter((room) => room.available) ?? [];
  const matchingRooms = availableRooms.filter((room) =>
    `${room.room_number} ${room.room_type} ${room.bed_type}`.toLowerCase().includes(roomSearch.trim().toLowerCase()),
  );
  const selectedRoom = availableRooms.find((room) => room.id === roomId);
  const availableSlots = dining.data?.slots.filter((slot) => slot.available) ?? [];
  const selectedTime = availableSlots.find((slot) => slot.start_time === time);
  const stayNights = Math.max(0, nights(checkIn, checkOut));
  const quote = selectedRoom?.quote;
  const maximumDiningGuests = useMemo(() => {
    const capacities = dining.data?.slots.flatMap((slot) => slot.tables.map((table) => table.capacity)) ?? [];
    return Math.min(
      dining.data?.settings.max_guest_per_booking ?? 10,
      capacities.length ? Math.max(...capacities) : 10,
    );
  }, [dining.data]);

  function switchType(next: BookingType) {
    setType(next);
    setError('');
    setGuests('2');
  }

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const contact = Object.fromEntries(new FormData(e.currentTarget));
    if (type === 'hotel' && (!selectedRoom || !quote)) return setError('Select an available room with a current price.');
    if (type === 'restaurant' && !selectedTime) return setError('Select an available dining time.');
    setBusy(true);
    setError('');
    try {
      const payload =
        type === 'hotel'
          ? {
              ...contact,
              walk_in: true,
              room_id: selectedRoom!.id,
              check_in: checkIn,
              check_out: checkOut,
              guest_count: Number(guests),
              walk_in_payment: { kind: paymentKind, method: paymentMethod, reference: paymentMethod === 'cash' ? undefined : paymentReference.trim() },
            }
          : {
              ...contact,
              walk_in: true,
              reservation_date: diningDate,
              start_time: selectedTime!.start_time,
              guest_count: Number(guests),
            };
      const { reservation } = await api<{ reservation: Reservation }>(
        `/${type === 'hotel' ? 'hotel' : 'restaurant'}/reservations`,
        send('POST', payload),
      );
      navigate(`/reservations/${reservation.id}`, { state: { walkInCreated: true } });
    } catch (cause) {
      setError((cause as Error).message);
      if (type === 'hotel') rooms.reload();
      else dining.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1160px]">
      <header className="mb-8 flex items-end justify-between gap-6 max-[650px]:items-stretch max-[650px]:flex-col">
        <div>
          <p className={SECTION_LABEL}>Front desk</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy max-[650px]:text-[29px]">New walk-in reservation</h1>
          <p className="m-0 max-w-[540px] text-sm leading-relaxed text-muted">Enter the guest’s details and confirm their reservation at the front desk.</p>
        </div>
        {!fixedType && <div className="flex gap-1 rounded-lg border border-border bg-cream p-1 max-[650px]:w-full" role="group" aria-label="Reservation type">
          {(!fixedType || fixedType === 'hotel') && (
            <Button
              type="button"
              size="tab"
              variant={type === 'hotel' ? 'default' : 'ghost'}
              className="flex-1"
              aria-pressed={type === 'hotel'}
              onClick={() => switchType('hotel')}
            >
              <BedDouble size={18} aria-hidden="true" /> Hotel
            </Button>
          )}
          {(!fixedType || fixedType === 'restaurant') && (
            <Button
              type="button"
              size="tab"
              variant={type === 'restaurant' ? 'default' : 'ghost'}
              className="flex-1"
              aria-pressed={type === 'restaurant'}
              onClick={() => switchType('restaurant')}
            >
              <UtensilsCrossed size={18} aria-hidden="true" /> Restaurant
            </Button>
          )}
        </div>}
      </header>

      <form className="grid grid-cols-[minmax(0,1fr)_330px] items-start gap-[22px] max-[900px]:grid-cols-1" onSubmit={create}>
        <div className="flex flex-col gap-4">
          <section className={`${PANEL} bg-surface p-6 max-[500px]:p-4`}>
            <div className="mb-5 flex items-start gap-[13px]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#f4f1ec] text-sm font-semibold text-[#1e2d4a]">1</span>
              <div>
                <h2 className="m-0 !font-sans text-lg !font-semibold text-[#1e2d4a]">Guest information</h2>
                <p className="mb-0 mt-1 text-sm text-[#5a6578]">No customer account is required.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-[18px] max-[650px]:grid-cols-1">
              <label className="booking-field col-span-full text-muted max-[650px]:col-span-auto">
                Guest name
                <input className="!rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15" name="contact_name" required minLength={2} placeholder="Full name" disabled={busy} />
              </label>
              <label className="booking-field text-muted">
                Email
                <input className="!rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15" name="contact_email" type="email" required placeholder="guest@example.com" disabled={busy} />
              </label>
              <label className="booking-field text-muted">
                Philippine contact number
                <input
                  className="!rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15"
                  name="contact_phone"
                  required
                  pattern="\+[1-9][0-9 ]{6,18}"
                  defaultValue="+63 "
                  aria-describedby="walk-in-phone-hint"
                  disabled={busy}
                />
                <small className="text-xs font-normal text-[#5a6578]" id="walk-in-phone-hint">Use +63 followed by the mobile number.</small>
              </label>
            </div>
          </section>

          <section className={`${PANEL} bg-surface p-6 max-[500px]:p-4`}>
            <div className="mb-5 flex items-start gap-[13px]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#f4f1ec] text-sm font-semibold text-[#1e2d4a]">2</span>
              <div>
                <h2 className="m-0 !font-sans text-lg !font-semibold text-[#1e2d4a]">{type === 'hotel' ? 'Stay and room' : 'Dining date and time'}</h2>
                <p className="mb-0 mt-1 text-sm text-[#5a6578]">{type === 'hotel' ? 'Only rooms available for the full stay are shown.' : 'Only times with a free table for this party size are shown.'}</p>
              </div>
            </div>
            {type === 'hotel' ? (
              <>
                <div className="grid grid-cols-[1fr_1fr_.7fr] gap-3 mb-[18px] max-[650px]:grid-cols-1">
                  <label className="booking-field text-muted">
                    Check-in
                    <input className="!rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15" type="date" min={day()} value={checkIn} onChange={(e) => { setCheckIn(e.target.value); setRoomId(''); }} disabled={busy} />
                  </label>
                  <label className="booking-field text-muted">
                    Check-out
                    <input className="!rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15" type="date" min={day(1)} value={checkOut} onChange={(e) => { setCheckOut(e.target.value); setRoomId(''); }} disabled={busy} />
                  </label>
                  <label className="booking-field text-muted">
                    Guests
                    <select className="!rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15" value={guests} onChange={(e) => { setGuests(e.target.value); setRoomId(''); }} disabled={busy}>
                      {Array.from({ length: 6 }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count} {count === 1 ? 'guest' : 'guests'}</option>)}
                    </select>
                  </label>
                </div>
                {rooms.loading ? <Loading /> : <ErrorBox message={rooms.error} />}
                {!rooms.loading && !rooms.error && (
                  <div>
                    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                      <p className="m-0 text-sm font-medium text-navy">Available rooms <span className="font-normal tabular-nums text-muted">({availableRooms.length})</span></p>
                      {availableRooms.length > 0 && <label className="booking-field w-full max-w-[240px] text-muted">Find a room
                        <input type="search" value={roomSearch} onChange={(e) => setRoomSearch(e.target.value)} placeholder="Number or room type" aria-label="Find an available room" />
                      </label>}
                    </div>
                    <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1" role="radiogroup" aria-label="Available rooms">
                      {matchingRooms.map((room) => (
                        <label className={`flex min-h-16 cursor-pointer flex-row items-center gap-3 rounded-lg border px-4 py-3 focus-within:ring-2 focus-within:ring-navy/30 ${roomId === room.id ? 'border-navy bg-cream' : 'border-border bg-white hover:border-navy/40'}`} key={room.id}>
                          <input className="h-4 w-4 shrink-0 accent-navy" type="radio" name="selected-room" value={room.id} checked={roomId === room.id} onChange={() => setRoomId(room.id)} />
                          <span className="min-w-0 flex-1"><strong className="block text-sm text-navy">Room {room.room_number} · {room.room_type}</strong><small className="mt-0.5 block text-xs text-muted">{room.bed_count} {room.bed_type} · up to {room.capacity} guests</small></span>
                          <strong className="shrink-0 text-right text-sm tabular-nums text-navy">{money(room.price_per_night)}<small className="block text-xs font-normal text-muted">per night</small></strong>
                        </label>
                      ))}
                      {!availableRooms.length && <p className="py-4 text-sm text-muted">No rooms are available for these dates and guest count.</p>}
                      {availableRooms.length > 0 && !matchingRooms.length && <p className="py-4 text-sm text-muted">No available rooms match that search.</p>}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="mb-[18px] grid max-w-[520px] grid-cols-2 gap-3 max-[650px]:max-w-none max-[650px]:grid-cols-1">
                  <label className="booking-field text-muted">
                    Dining date
                    <input className="!rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15" type="date" min={day()} value={diningDate} onChange={(e) => { setDiningDate(e.target.value); setTime(''); }} disabled={busy} />
                  </label>
                  <label className="booking-field text-muted">
                    Guests
                    <select className="!rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15" value={guests} onChange={(e) => { setGuests(e.target.value); setTime(''); }} disabled={busy}>
                      {Array.from({ length: maximumDiningGuests }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count} {count === 1 ? 'guest' : 'guests'}</option>)}
                    </select>
                  </label>
                </div>
                {dining.loading ? <Loading /> : <ErrorBox message={dining.error} />}
                {!dining.loading && !dining.error && (
                  <div className="grid grid-cols-4 gap-2 max-[650px]:grid-cols-2" role="radiogroup" aria-label="Available dining times">
                    {availableSlots.map((slot) => (
                      <label className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-lg border px-2 py-3 text-center transition-colors ${time === slot.start_time ? 'border-[#1f7a4d] bg-[#1f7a4d] text-white' : 'border-[#d4c4b0] bg-white text-[#5a6578] hover:border-[#d4c4b0]'}`} key={slot.start_time}>
                        <input className="accent-[#1e2d4a]" type="radio" name="selected-time" value={slot.start_time} checked={time === slot.start_time} onChange={() => setTime(slot.start_time)} />
                        <Clock3 size={16} aria-hidden="true" />
                        <strong>{slot.start_time.slice(0, 5)}</strong>
                        <small>until {slot.end_time.slice(0, 5)}</small>
                      </label>
                    ))}
                    {!availableSlots.length && <p className="text-[#5a6578]">No dining times are available for this date and party size.</p>}
                  </div>
                )}
              </>
            )}
          </section>

          <section className={`${PANEL} bg-surface p-6 max-[500px]:p-4`}>
            <div className="mb-5 flex items-start gap-[13px]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#f4f1ec] text-sm font-semibold text-[#1e2d4a]">3</span>
              <div>
              <h2 className="m-0 !font-sans text-lg !font-semibold text-[#1e2d4a]">{type === 'hotel' ? 'Payment received' : 'Special requests'}</h2>
                <p className="mb-0 mt-1 text-sm text-[#5a6578]">{type === 'hotel' ? 'Record the payment before confirming the room.' : 'Optional notes for the service team.'}</p>
              </div>
            </div>
            {type === 'hotel' && <div className="mb-5 grid gap-3 sm:grid-cols-2">
              <label className="booking-field">Amount collected
                <select value={paymentKind} onChange={e => setPaymentKind(e.target.value as typeof paymentKind)} disabled={busy}>
                  <option value="deposit">Deposit {quote ? money(quote.deposit) : ''}</option>
                  <option value="full">Full stay {quote ? money(quote.total) : ''}</option>
                </select>
              </label>
              <label className="booking-field">Payment method
                <select value={paymentMethod} onChange={e => { setPaymentMethod(e.target.value as typeof paymentMethod); setPaymentReference(''); }} disabled={busy}>
                  <option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="external_card">Card terminal</option>
                </select>
              </label>
              {paymentMethod !== 'cash' && <label className="booking-field sm:col-span-2">Transaction reference
                <input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} required minLength={3} maxLength={100} disabled={busy} placeholder="Reference from bank or card terminal" />
              </label>}
              <p className="m-0 text-xs leading-5 text-muted sm:col-span-2">Confirm that {quote ? money(paymentKind === 'full' ? quote.total : quote.deposit) : 'the selected amount'} has been received. The booking is confirmed when this payment is recorded.</p>
            </div>}
            <label className="booking-field">
              <span className="sr-only">Special requests</span>
              <textarea className="!min-h-24 !rounded-lg !border-[#d4c4b0] !bg-[#ffffff] text-sm focus:!border-[#5a6578] focus:!ring-2 focus:!ring-[#5a6578]/15" name="special_requests" rows={3} placeholder="Accessibility needs, arrival notes, dietary requests…" disabled={busy} />
            </label>
          </section>
        </div>

        <aside className={`${PANEL} sticky top-[168px] bg-surface p-6 max-[900px]:static max-[500px]:p-4`}>
          <p className="mb-1 text-sm font-medium text-[#5a6578]">Ready to confirm</p>
          <h2 className="m-0 !font-sans text-xl !font-semibold text-[#1e2d4a]">Reservation summary</h2>
          <div className="mt-5 flex items-center gap-2.5 rounded-lg border border-[#e4dfd7] bg-white p-3.5 text-[#1e2d4a]">
            {type === 'hotel' ? <BedDouble size={20} aria-hidden="true" /> : <UtensilsCrossed size={20} aria-hidden="true" />}
            <strong>{type === 'hotel' ? 'Hotel stay' : 'Restaurant table'}</strong>
          </div>
          <dl className="mt-3">
            {type === 'hotel' ? (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-[#e8edf5] py-3 text-sm"><dt className="text-[#5a6578]">Dates</dt><dd className="text-right text-[#1e2d4a]">{dateLabel(checkIn)} – {dateLabel(checkOut)}</dd></div>
                <div className="flex items-start justify-between gap-4 border-b border-[#e8edf5] py-3 text-sm"><dt className="text-[#5a6578]">Room</dt><dd className="max-w-[210px] text-right text-[#1e2d4a]">{selectedRoom ? `${selectedRoom.room_type} · ${selectedRoom.room_number}` : 'Select a room'}</dd></div>
                <div className="flex items-start justify-between gap-4 border-b border-[#e8edf5] py-3 text-sm"><dt className="text-[#5a6578]">Stay</dt><dd className="text-right text-[#1e2d4a]">{stayNights} {stayNights === 1 ? 'night' : 'nights'}</dd></div>
                <div className="flex items-start justify-between gap-4 border-b border-[#e8edf5] py-3 text-sm"><dt className="text-[#5a6578]">Stay total, including tax and service</dt><dd className="text-right font-semibold text-[#1e2d4a]">{quote ? money(quote.total) : '—'}</dd></div>
                <div className="flex items-start justify-between gap-4 border-b-0 pt-4 text-sm font-semibold"><dt className="text-[#1e2d4a]">Payment received</dt><dd className="font-sans text-xl text-[#1e2d4a]">{quote ? money(paymentKind === 'full' ? quote.total : quote.deposit) : '—'}</dd></div>
                {quote && paymentKind === 'deposit' && <div className="flex items-start justify-between gap-4 pt-2 text-sm"><dt className="text-[#5a6578]">Remaining at property</dt><dd className="text-right text-[#1e2d4a]">{money(quote.total - quote.deposit)}</dd></div>}
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-[#e8edf5] py-3 text-sm"><dt className="text-[#5a6578]">Date</dt><dd className="text-right text-[#1e2d4a]">{dateLabel(diningDate)}</dd></div>
                <div className="flex items-start justify-between gap-4 border-b border-[#e8edf5] py-3 text-sm"><dt className="text-[#5a6578]">Time</dt><dd className="text-right text-[#1e2d4a]">{selectedTime ? `${selectedTime.start_time.slice(0, 5)} – ${selectedTime.end_time.slice(0, 5)}` : 'Select a time'}</dd></div>
                <div className="flex items-start justify-between gap-4 border-b border-[#e8edf5] py-3 text-sm"><dt className="text-[#5a6578]">Guests</dt><dd className="text-right text-[#1e2d4a]">{guests}</dd></div>
                <div className="flex items-start justify-between gap-4 border-b-0 pt-4 text-sm font-semibold"><dt className="text-[#1e2d4a]">Charge</dt><dd className="max-w-[180px] text-right font-normal text-[#5a6578]">Billed at restaurant</dd></div>
              </>
            )}
          </dl>
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-dashed border-[#b08d57] bg-[#f4f1ec] p-3 text-xs text-[#1e2d4a]"><Check size={16} aria-hidden="true" /><span>{type === 'hotel' ? 'This room will be confirmed after the recorded payment.' : 'This walk-in will be confirmed immediately.'}</span></div>
          <ErrorBox message={error} />
          <Button className="w-full" disabled={busy || (type === 'hotel' ? !selectedRoom || !quote || (paymentMethod !== 'cash' && paymentReference.trim().length < 3) : !selectedTime)}>
            {busy ? 'Creating reservation…' : type === 'hotel' ? 'Record payment and confirm room' : 'Create confirmed reservation'}
          </Button>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-[#5a6578]"><Users size={14} aria-hidden="true" /> Your staff account will be recorded as the creator.</p>
        </aside>
      </form>
    </div>
  );
}
