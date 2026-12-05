import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BedDouble,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  CreditCard,
  ShieldCheck,
  Users,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { ErrorBox, Modal } from '../../../components/ui/common';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { HotelSettings, Reservation, Room } from '../../../types/models';
import { dateLabel, money, nights } from '../../../utils/format';
import { ContactFields } from './ContactFields';
import type { ContactDetails } from './ContactFields';
import { StayCalendar } from './StayCalendar';

function roomImage(room: Room, extra = false) {
  const type = room.room_type.toLowerCase();
  const name = type.includes('executive')
    ? 'executive-suite'
    : type.includes('family')
      ? 'family-suite'
      : type.includes('twin') || room.bed_count > 1
        ? 'deluxe-twin'
        : 'deluxe-king';
  return `/images/rooms/${name}${extra ? '-view.png' : '.webp'}`;
}

function photos(room: Room) {
  const provided = [room.image_url, ...room.images.map((image) => image.image_url)].filter(Boolean);
  return [...new Set(provided.length >= 2 ? provided : [...provided, roomImage(room), roomImage(room, true)])];
}

function timeLabel(value?: string) {
  if (!value) return '—';
  const [hour = '0', minute = '0'] = value.split(':');
  const date = new Date(Date.UTC(2000, 0, 1, Number(hour), Number(minute)));
  return new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(date);
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

export function RoomDetailsModal({
  room,
  initialStay,
  initialGuests,
  onClose,
}: {
  room: Room;
  initialStay: { checkIn: string; checkOut: string };
  initialGuests: number;
  onClose: () => void;
}) {
  const [stay, setStay] = useState(initialStay);
  const [guests, setGuests] = useState(initialGuests);
  const [photo, setPhoto] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { user } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const [created, setCreated] = useState<Reservation | null>(null);
  const [agreements, setAgreements] = useState({ houseRules: false, privacy: false });
  const [contact, setContact] = useState<ContactDetails>({
    contact_name: user ? `${user.first_name} ${user.last_name}` : '',
    contact_email: user?.email ?? '',
    contact_phone: user?.phone_number.startsWith('+63') ? user.phone_number : '+63 ',
    special_requests: '',
  });
  const gallery = photos(room);
  const hasCompleteStay = Boolean(stay.checkIn && stay.checkOut && stay.checkOut > stay.checkIn);
  const nightCount = hasCompleteStay ? nights(stay.checkIn, stay.checkOut) : 0;
  const availabilityPath = hasCompleteStay
    ? `/hotel/rooms?${new URLSearchParams({ check_in: stay.checkIn, check_out: stay.checkOut, guests: String(guests) })}`
    : `/hotel/rooms?guests=${guests}`;
  const availability = useQuery<{ rooms: Room[] }>(availabilityPath);
  const settingsQuery = useQuery<{ settings: HotelSettings }>('/hotel/settings', 60000);
  const available = hasCompleteStay && Boolean(availability.data?.rooms.some((item) => item.id === room.id && item.available));
  const settings = settingsQuery.data?.settings;
  const taxRate = Number(settings?.tax_rate ?? 12);
  const serviceFeeRate = Number(settings?.service_fee_rate ?? 10);
  const subtotal = roundMoney(Number(room.price_per_night) * nightCount);
  const tax = roundMoney(subtotal * (taxRate / 100));
  const serviceFee = roundMoney(subtotal * (serviceFeeRate / 100));
  const total = roundMoney(subtotal + tax + serviceFee);
  const deposit = Math.min(total, Number(room.price_per_night));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) {
      if (!available) return;
      setError('');
      setStep(2);
      return;
    }
    if (!agreements.houseRules || !agreements.privacy) {
      setError('Please accept both guest acknowledgements to continue.');
      return;
    }
    if (!available || busy) return;
    setBusy(true);
    setError('');
    try {
      const { reservation, payment } = await api<{ reservation: Reservation; payment?: { payment_link_url: string } }>(
        '/hotel/reservations',
        send('POST', {
          ...contact,
          room_type_id: room.room_type_id ?? room.id,
          check_in: stay.checkIn,
          check_out: stay.checkOut,
          guest_count: guests,
          payment_method: 'online',
        }),
      );
      if (payment?.payment_link_url) {
        // Hand the guest to Xendit's hosted checkout; results come back to /payment/result.
        window.location.assign(payment.payment_link_url);
        return;
      }
      setCreated(reservation);
    } catch (cause) {
      setError((cause as Error).message);
      availability.reload();
      setBusy(false);
    }
  }

  const title = created
    ? 'Reservation confirmed'
    : step === 1
      ? 'Room details'
      : 'Guest details & payment';

  return (
    <Modal
      title={title}
      className="max-w-[1040px] rounded-2xl border border-border bg-white p-6 text-navy shadow-[0_28px_90px_rgba(30,45,74,.25)] max-[760px]:rounded-xl max-[760px]:p-4"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className={step === 1 && !created ? 'grid grid-cols-[minmax(0,1.35fr)_minmax(320px,.9fr)] gap-7 max-[860px]:grid-cols-1' : ''}>
        {step === 1 && !created && (
          <div>
            <div className="relative overflow-hidden rounded-xl bg-surface shadow-[0_10px_28px_rgba(30,45,74,.12)]">
              <img
                className="block h-[380px] w-full object-cover max-[760px]:h-[250px]"
                src={gallery[photo]}
                alt={`${room.room_type} view ${photo + 1} of ${gallery.length}`}
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = roomImage(room);
                }}
              />
              {gallery.length > 1 && (
                <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full border border-white/70 bg-white/95 px-1.5 py-1 text-xs font-semibold text-navy shadow-sm backdrop-blur">
                  <Button
                    size="iconSm"
                    variant="ghost"
                    className="rounded-full text-navy"
                    type="button"
                    aria-label="Previous photo"
                    onClick={() => setPhoto((photo - 1 + gallery.length) % gallery.length)}
                  >
                    <ChevronLeft size={18} />
                  </Button>
                  <span className="min-w-10 text-center">
                    {photo + 1} / {gallery.length}
                  </span>
                  <Button
                    size="iconSm"
                    variant="ghost"
                    className="rounded-full text-navy"
                    type="button"
                    aria-label="Next photo"
                    onClick={() => setPhoto((photo + 1) % gallery.length)}
                  >
                    <ChevronRight size={18} />
                  </Button>
                </div>
              )}
            </div>
            <div className="mt-3 flex gap-2 overflow-x-auto px-0.5 pb-1" aria-label="Room photos">
              {gallery.map((image, index) => (
                <Button
                  type="button"
                  key={`${image}-${index}`}
                  size="media"
                  variant="outline"
                  className={`shrink-0 overflow-hidden rounded-lg border-2 bg-surface transition-opacity ${
                    photo === index ? 'border-navy' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                  aria-label={`Show room photo ${index + 1}`}
                  aria-pressed={photo === index}
                  onClick={() => setPhoto(index)}
                >
                  <img
                    className="h-full w-full object-cover"
                    src={image}
                    alt=""
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = roomImage(room);
                    }}
                  />
                </Button>
              ))}
            </div>

            <div className="pt-5">
              <div className="mb-3 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold mb-1">La Illustrada Hotel</p>
                  <h3 className="m-0 font-sans text-[25px] font-semibold leading-tight text-navy">{room.room_type}</h3>
                </div>
                <span className="shrink-0 rounded-full border border-border bg-surface px-3 py-1.5 text-[11px] font-semibold text-muted">
                  {room.room_number ? `Room ${room.room_number}` : 'Room category'}
                </span>
              </div>
              <div className="mb-4 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-2 text-xs text-muted">
                  <Users size={15} /> Up to {room.capacity}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-2 text-xs text-muted">
                  <BedDouble size={15} /> {room.bed_count} {room.bed_type}
                </span>
                {room.has_wifi && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-2 text-xs text-muted">
                    <Wifi size={15} /> Wi-Fi
                  </span>
                )}
                {room.breakfast_included && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-2 text-xs text-muted">
                    <Coffee size={15} /> Breakfast
                  </span>
                )}
              </div>
              {room.description && <p className="mb-0 text-sm leading-relaxed text-muted">{room.description}</p>}
              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4" aria-label="Room details">
                {[
                  ['Sleeps', `${room.capacity} ${room.capacity === 1 ? 'guest' : 'guests'}`],
                  ['Bed setup', `${room.bed_count} ${room.bed_type}`],
                  ['Internet', room.has_wifi ? 'Wi-Fi included' : 'Not included'],
                  ['Breakfast', room.breakfast_included ? 'Included' : 'Not included'],
                ].map(([name, value]) => (
                  <div className="rounded-lg border border-border bg-surface px-3 py-2.5" key={name}>
                    <p className="m-0 text-[10px] font-semibold uppercase tracking-[.08em] text-muted">{name}</p>
                    <p className="m-0 mt-1 text-xs font-semibold text-navy">{value}</p>
                  </div>
                ))}
              </div>
              {room.special_amenities && (
                <div className="mt-3 rounded-lg border border-gold/40 bg-gold/5 p-3 text-sm leading-relaxed text-muted">
                  <strong className="font-semibold text-navy">Included in this room</strong>
                  <p className="m-0 mt-0.5">{room.special_amenities}</p>
                </div>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-lg border border-border bg-surface p-3 text-xs sm:grid-cols-3">
                <div>
                  <p className="m-0 text-muted">Check-in</p>
                  <strong>{timeLabel(settings?.check_in_time)}</strong>
                </div>
                <div>
                  <p className="m-0 text-muted">Check-out</p>
                  <strong>{timeLabel(settings?.check_out_time)}</strong>
                </div>
                <div>
                  <p className="m-0 text-muted">Cancellation</p>
                  <strong>{settings?.cancellation_notice_hours ?? 24}h notice</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {created ? (
          <div className="mx-auto flex max-w-[520px] flex-col items-center gap-3 py-6 text-center" role="status">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-success text-white">
              <Check size={28} />
            </span>
            <h3 className="m-0 font-sans text-2xl">Reservation confirmed</h3>
            <p className="m-0 text-sm text-muted">
              Booking <strong className="text-navy">{created.reservation_reference}</strong> is confirmed. We’ve sent
              the details to your email and notifications.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-3">
              <Button asChild variant="secondary"><Link to={`/reservations/${created.id}`}>View my reservation</Link></Button>
              <Button asChild variant="outline"><Link to="/rooms" onClick={onClose}>Back to rooms</Link></Button>
            </div>
          </div>
        ) : (
          <form className="flex flex-col" onSubmit={submit}>
            {!created && (
              <ol className="mb-5 grid list-none grid-cols-2 gap-0 p-0" aria-label="Booking progress">
                {['Room', 'Guest & payment'].map((name, index) => (
                  <li
                    key={name}
                    className={`flex flex-col items-center gap-1.5 text-center ${step >= index + 1 ? 'text-navy' : 'text-muted'}`}
                  >
                    <span
                      className={`grid h-8 w-8 place-items-center rounded-full border text-xs font-bold ${
                        step > index
                          ? 'border-navy bg-navy text-white'
                          : step === index + 1
                            ? 'border-navy bg-cream text-navy'
                            : 'border-border bg-transparent'
                      }`}
                    >
                      {step > index + 1 ? <Check size={13} /> : index + 1}
                    </span>
                    <small className="text-[10px] font-semibold text-inherit">{name}</small>
                  </li>
                ))}
              </ol>
            )}

            {step === 1 && (
              <>
                <div className="mb-4 flex items-end justify-between gap-3">
                  <div>
                    <h3 className="m-0 font-sans text-xl font-semibold text-navy">Your stay</h3>
                    <p className="mb-0 mt-1 text-xs text-muted">Choose your dates and number of guests</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <strong className="font-sans text-[23px] font-semibold tracking-[-.6px] text-navy">
                      {money(room.price_per_night)}
                    </strong>
                    <span className="ml-1 text-xs text-muted">/ night</span>
                  </div>
                </div>
                <StayCalendar value={stay} onChange={setStay} />
                <label className="mt-4 flex flex-col gap-1.5 text-xs font-semibold text-muted">
                  Guests
                  <select
                    className="min-h-11 w-full rounded-lg border border-border bg-white px-3.5 py-2 text-sm font-medium text-ink focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
                    value={guests}
                    onChange={(event) => setGuests(Number(event.target.value))}
                  >
                    {Array.from({ length: Math.min(6, room.capacity) }, (_, index) => index + 1).map((count) => (
                      <option key={count} value={count}>
                        {count} {count === 1 ? 'guest' : 'guests'}
                      </option>
                    ))}
                  </select>
                </label>
                <div
                  className={`mt-3 flex min-h-[30px] items-center gap-1.5 text-xs font-semibold ${
                    available ? 'text-success' : !hasCompleteStay ? 'text-muted' : 'text-danger'
                  }`}
                  role="status"
                >
                  {!hasCompleteStay
                    ? 'Choose a check-out date to check availability'
                    : availability.loading
                      ? 'Checking availability…'
                      : availability.error
                        ? 'Could not check availability'
                        : available
                          ? (
                            <>
                              <Check size={16} /> Available for these dates
                            </>
                          )
                          : 'Unavailable for these dates'}
                </div>
                <ErrorBox message={availability.error} />
                <div className="mt-3 rounded-xl border border-border bg-surface p-4">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-muted">
                      {money(room.price_per_night)} × {nightCount} {nightCount === 1 ? 'night' : 'nights'}
                    </span>
                    <strong className="text-navy">{money(subtotal)}</strong>
                  </div>
                  <div className="mt-2 flex justify-between gap-3 text-sm">
                    <span className="text-muted">Taxes & service ({taxRate + serviceFeeRate}%)</span>
                    <strong className="text-navy">{money(tax + serviceFee)}</strong>
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-3 border-t border-border pt-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted">Estimated total</span>
                    <strong className="font-sans text-xl font-semibold text-navy">{money(total)}</strong>
                  </div>
                </div>
                <p className="my-2 text-[11px] text-muted">
                  {dateLabel(stay.checkIn)} – {stay.checkOut ? dateLabel(stay.checkOut) : 'Select check-out'}
                </p>
                <Button
                  type="submit"
                  className="mt-1 w-full"
                  disabled={!hasCompleteStay || availability.loading || !available}
                >
                  Continue <ArrowRight size={16} />
                </Button>
              </>
            )}

            {step === 2 && (
              <>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(280px,.85fr)] items-start gap-5 max-[860px]:grid-cols-1">
                  <section className="rounded-xl border border-border bg-surface p-5" aria-labelledby="guest-info-title">
                    <h3 id="guest-info-title" className="m-0 font-sans text-xl font-semibold text-navy">
                      Who’s checking in?
                    </h3>
                    <p className="mb-0 mt-1 text-sm text-muted">We’ll send the booking confirmation here.</p>
                    <div className="mt-4 grid grid-cols-2 gap-3 max-[500px]:grid-cols-1 [&_label]:text-xs [&_label]:font-semibold [&_label]:text-muted [&_input]:min-h-11 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-border [&_input]:bg-white [&_input]:px-3.5 [&_input]:py-2 [&_input]:text-sm [&_input]:text-ink [&_textarea]:min-h-11 [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-border [&_textarea]:bg-white [&_textarea]:px-3.5 [&_textarea]:py-2 [&_textarea]:text-sm [&_textarea]:text-ink">
                      <ContactFields value={contact} onChange={setContact} />
                    </div>
                    <div className="mt-5 border-t border-border pt-4" aria-labelledby="guest-rules-title">
                      <h4 id="guest-rules-title" className="m-0 text-sm font-semibold text-navy">
                        Guest rules & consent
                      </h4>
                      <div className="mt-3 flex flex-col gap-2.5">
                        <label className="flex items-start gap-2.5 rounded-lg border border-border bg-white p-3 text-xs leading-relaxed text-muted">
                          <input
                            className="mt-0.5 h-4 w-4 shrink-0 accent-navy"
                            type="checkbox"
                            checked={agreements.houseRules}
                            onChange={(event) =>
                              setAgreements((current) => ({ ...current, houseRules: event.target.checked }))}
                          />
                          <span>
                            Adult guests may present a valid government-issued ID at check-in, and the guest count must
                            fit the room capacity.
                          </span>
                        </label>
                        <label className="flex items-start gap-2.5 rounded-lg border border-border bg-white p-3 text-xs leading-relaxed text-muted">
                          <input
                            className="mt-0.5 h-4 w-4 shrink-0 accent-navy"
                            type="checkbox"
                            checked={agreements.privacy}
                            onChange={(event) =>
                              setAgreements((current) => ({ ...current, privacy: event.target.checked }))}
                          />
                          <span>
                            I agree to the hotel rules and consent to my information being used to manage this
                            reservation under the Philippine Data Privacy Act of 2012.
                          </span>
                        </label>
                      </div>
                    </div>
                  </section>

                  <aside className="flex flex-col gap-4" aria-label="Booking summary">
                    <div className="rounded-xl border border-border bg-surface p-4">
                      <div className="flex items-center gap-3">
                        <img
                          className="h-[64px] w-[76px] shrink-0 rounded-lg object-cover"
                          src={room.image_url || roomImage(room)}
                          alt=""
                          onError={(event) => {
                            event.currentTarget.onerror = null;
                            event.currentTarget.src = roomImage(room);
                          }}
                        />
                        <div className="min-w-0">
                          <p className="mb-0 text-[10px] font-semibold uppercase tracking-[.1em] text-muted">Your room</p>
                          <h3 className="mb-0 mt-1 truncate font-sans text-sm font-semibold text-navy">
                            {room.room_type}
                          </h3>
                          <p className="mb-0 mt-1 text-xs text-muted">{room.room_number ? `Room ${room.room_number}` : 'Room category'}</p>
                        </div>
                      </div>
                      <dl className="m-0 mt-4 flex flex-col gap-2.5 border-t border-border pt-3 text-xs">
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">Stay</dt>
                          <dd className="m-0 text-right font-semibold text-navy">
                            {dateLabel(stay.checkIn)} – {dateLabel(stay.checkOut)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">Guests · nights</dt>
                          <dd className="m-0 font-semibold text-navy">
                            {guests} · {nightCount}
                          </dd>
                        </div>
                      </dl>
                      <dl className="m-0 mt-3 flex flex-col gap-2 border-t border-border pt-3 text-xs">
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">Room subtotal</dt>
                          <dd className="m-0 font-semibold">{money(subtotal)}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">VAT / room tax ({taxRate}%)</dt>
                          <dd className="m-0 font-semibold">{money(tax)}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">Service charge ({serviceFeeRate}%)</dt>
                          <dd className="m-0 font-semibold">{money(serviceFee)}</dd>
                        </div>
                      </dl>
                      <div className="mt-3 flex items-end justify-between gap-3 border-t border-border pt-3">
                        <div>
                          <p className="m-0 text-[10px] font-semibold uppercase tracking-[.1em] text-muted">
                            Total stay estimate
                          </p>
                          <p className="m-0 mt-0.5 text-[11px] text-muted">Philippine pesos</p>
                        </div>
                        <strong className="font-sans text-2xl font-semibold text-navy">{money(total)}</strong>
                      </div>
                    </div>

                    <div className="rounded-xl border border-gold/40 bg-gold/5 p-4 ring-1 ring-gold/10">
                      <p className="m-0 text-xs font-bold uppercase tracking-wide text-gold">
                        Required to confirm · one-night deposit
                      </p>
                      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                          <CreditCard size={16} className="shrink-0 text-gold" /> Due now through Xendit
                        </div>
                        <strong className="shrink-0 text-lg font-bold tabular-nums text-navy">{money(deposit)}</strong>
                      </div>
                      <p className="m-0 mt-2 text-xs leading-relaxed text-muted">
                        You must pay this one-night deposit now. Your booking is confirmed after payment.
                      </p>
                      <div className="mt-3 flex items-center justify-between gap-3 border-t border-gold/20 pt-2 text-xs">
                        <span className="text-muted">Remaining balance · due at the property before checkout</span>
                        <strong className="shrink-0 tabular-nums text-navy">{money(Math.max(0, total - deposit))}</strong>
                      </div>
                      <p className="m-0 mt-3 flex items-start gap-1.5 rounded-lg bg-navy px-3 py-2 text-[11px] leading-relaxed text-cream">
                        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-gold-soft" />
                        Your dates are reserved for 30 minutes while you pay. No card details are stored by this
                        website.
                      </p>
                    </div>
                  </aside>
                </div>

                <ErrorBox message={error} />
                <div className="mt-5 flex items-center justify-between gap-3 max-[500px]:flex-col-reverse max-[500px]:items-stretch">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setError('');
                      setStep(1);
                    }}
                  >
                    Back
                  </Button>
                  <Button type="submit" disabled={busy || !available}>
                    {busy ? 'Redirecting to secure payment…' : `Pay deposit — ${money(deposit)}`}
                    {!busy && <ArrowRight size={16} />}
                  </Button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </Modal>
  );
}
