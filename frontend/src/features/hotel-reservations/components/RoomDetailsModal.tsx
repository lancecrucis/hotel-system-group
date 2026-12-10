import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ErrorBox, Loading } from '@/components/ui/common';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import { dateLabel, day, money, timestamp } from '../../../utils/format';
import type { Room, UpcomingRoomChange } from '../../../types/models';
import { bookingLogin, ContactFields, PrivacyNotice } from './ContactFields';
import { roomImage } from '../pages/Rooms';
import { TurnstileVerificationModal } from './TurnstileVerification';
import { ArrowLeft, BedDouble, Coffee, Info, Loader2, Minus, Plus, Upload, UsersRound, Wifi } from 'lucide-react';
import { RoomAvailabilityCalendar } from './RoomAvailabilityCalendar';

async function prepareCardImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10_000_000)
    throw new Error('Choose a JPG, PNG, or WebP image under 10 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the card image.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let result = canvas.toDataURL('image/jpeg', 0.78);
    if (result.length > 660000) result = canvas.toDataURL('image/jpeg', 0.56);
    if (result.length > 660000) throw new Error('This image is too detailed. Try a smaller photo.');
    return result;
  } finally {
    bitmap.close();
  }
}

const galleryByType: Record<string, string[]> = {
  'Standard Queen': ['/images/rooms/deluxe-king.webp', '/images/rooms/deluxe-king-view.png'],
  'Standard Twin': ['/images/rooms/deluxe-twin.webp', '/images/rooms/deluxe-twin-view.png'],
  'Deluxe King': ['/images/rooms/deluxe-king.webp', '/images/rooms/deluxe-king-view.png', '/images/rooms/deluxe-king-gallery.png'],
  'Deluxe Twin': ['/images/rooms/deluxe-twin.webp', '/images/rooms/deluxe-twin-view.png'],
  'Executive Suite': ['/images/rooms/executive-suite.webp', '/images/rooms/executive-suite-view.png'],
  'Family Suite': ['/images/rooms/family-suite-view.png', '/images/rooms/family-suite.webp', '/images/rooms/family-suite-gallery.png'],
  'Family Room': ['/images/rooms/family-room-402.png', '/images/rooms/family-room-402-sage.png', '/images/rooms/family-room-gallery.png'],
  'Blue Triple Suite': ['/images/rooms/blue-triple-suite-403.png', '/images/rooms/blue-triple-suite-gallery.png'],
  'Navy Family Room': ['/images/rooms/navy-family-room-404.png', '/images/rooms/navy-family-room-gallery.png'],
};

/** "₱5,000.00 per night, fits up to 3 guests, breakfast included" */
function describeUpcoming(change: UpcomingRoomChange) {
  const parts: string[] = [];
  if (change.price_per_night !== undefined) parts.push(`${money(change.price_per_night)} per night`);
  if (change.capacity !== undefined) parts.push(`fits up to ${change.capacity} ${change.capacity === 1 ? 'guest' : 'guests'}`);
  if (change.has_wifi !== undefined) parts.push(change.has_wifi ? 'Wi-Fi included' : 'no Wi-Fi');
  if (change.breakfast_included !== undefined) parts.push(change.breakfast_included ? 'breakfast included' : 'breakfast not included');
  if (change.special_amenities !== undefined) parts.push(change.special_amenities ? `amenities: ${change.special_amenities}` : 'amenities updated');
  return parts.join(', ');
}

/** "2 nights at ₱4,700.00 and 1 night at ₱5,000.00" when a stay spans a rate change, else ''. */
function nightlyBreakdown(rates?: number[]) {
  if (!rates || rates.every((rate) => rate === rates[0])) return '';
  const groups: { rate: number; nights: number }[] = [];
  for (const rate of rates) {
    const last = groups[groups.length - 1];
    if (last && last.rate === rate) last.nights += 1;
    else groups.push({ rate, nights: 1 });
  }
  return groups.map((group) => `${group.nights} ${group.nights === 1 ? 'night' : 'nights'} at ${money(group.rate)}`).join(' and ');
}

function roomPhotos(room: Room) {
  const curated = galleryByType[room.room_type];
  return [...new Set([room.image_url || roomImage(room), ...(curated ?? room.images.map((image) => image.image_url))].filter(Boolean))].slice(0, 3);
}

export function RoomCheckout() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const queryParams = new URLSearchParams(params);
  // Guest count from the URL, cleaned to the booking limits (1-6); the room's own capacity is checked below.
  const guests = Math.min(6, Math.max(1, Math.floor(Number(params.get('guests'))) || 1));
  queryParams.set('guests', String(guests));
  queryParams.set('include_unavailable', 'true');
  const [cardKind,setCardKind] = useState<'senior'|'pwd'|''>('');
  if (cardKind === 'senior') queryParams.set('benefit_kind', 'senior');
  const query = useQuery<{ rooms:Room[] }>('/hotel/rooms?' + queryParams);
  const room = query.data?.rooms.find(item => item.id===id);
  const quote = room?.quote;
  const { user } = useAuth();
  const [busy,setBusy] = useState(false);
  const [verificationOpen,setVerificationOpen] = useState(false);
  const pendingFields = useRef<Record<string, FormDataEntryValue> | null>(null);
  const [error,setError] = useState('');
  const [accepted,setAccepted] = useState('');
  const [step,setStep] = useState<'details'|'booking'>('details');
  const [photo,setPhoto] = useState(0);
  const [cardImage,setCardImage] = useState('');
  const [cardName,setCardName] = useState('');
  const [cardBusy,setCardBusy] = useState(false);
  const [cardCheckStage,setCardCheckStage] = useState<'preparing'|'checking'|'done'|''>('');
  const cardAttempt = useRef(0);
  const returnPath = location.pathname+location.search;
  const photos = room ? roomPhotos(room) : [];
  const checkIn = params.get('check_in') || day(1);
  const checkOut = params.get('check_out') || day(2);
  const overCapacity = Boolean(room && guests > room.capacity);
  function changeGuests(nextGuests: number) {
    const next = new URLSearchParams(params);
    next.set('guests', String(nextGuests));
    setAccepted('');
    setError('');
    setStep('details');
    navigate(`${location.pathname}?${next}`, { replace: true });
  }
  function changeDates(nextCheckIn: string, nextCheckOut: string) {
    const next = new URLSearchParams(params);
    next.set('check_in', nextCheckIn);
    next.set('check_out', nextCheckOut);
    setAccepted('');
    setError('');
    setStep('details');
    navigate(`${location.pathname}?${next}`, { replace: true });
  }

  async function startPayment(fields: Record<string, FormDataEntryValue>) {
    if (!room || !quote) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{payment:{payment_link_url:string}}>('/hotel/reservations',send('POST',{
        ...fields, room_type_id:room.id,
        check_in:params.get('check_in'),check_out:params.get('check_out'),guest_count:guests,
        payment_method:'online',quote_key:quote.key,
        ...(cardKind ? { benefit_card: { kind: cardKind, image_data: cardImage } } : {}),
      }));
      window.location.assign(result.payment.payment_link_url);
    } catch(cause) {
      setError((cause as Error).message);
      setAccepted('');
      query.reload();
      setBusy(false);
    }
  }
  function reserve(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!room || !room.available || !quote || accepted!==quote.key || busy || cardBusy || (cardKind && !cardImage) || query.loading) return;
    pendingFields.current = Object.fromEntries(new FormData(event.currentTarget));
    setVerificationOpen(true);
  }
  function closeVerification() {
    pendingFields.current = null;
    setVerificationOpen(false);
  }
  function proceedAfterVerification() {
    const fields = pendingFields.current;
    pendingFields.current = null;
    setVerificationOpen(false);
    if (fields) void startPayment(fields);
  }
  return <div className="mx-auto max-w-5xl">
    <Button asChild variant="outline" size="sm" className="mb-6 bg-white"><Link to={'/rooms'+location.search}><ArrowLeft size={16} aria-hidden="true" />Back to available rooms</Link></Button>
    <div className="mb-6"><p className="text-xs font-semibold uppercase tracking-wider text-muted">{step==='details'?'Explore your room':'Complete your booking'}</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{step==='details'?'Room details':'Review your stay'}</h1></div>
    <ErrorBox message={error || query.error}/>
    {query.loading && !room ? <Loading/> : !room || !quote ? <p>This room is unavailable for these dates. Choose another room or change your dates.</p> : step==='details' ?
      <div className="grid items-start gap-6 lg:grid-cols-[1.2fr_.8fr]">
        <section className="overflow-hidden rounded-2xl border border-border-soft bg-white">
          <img className="aspect-[16/10] w-full bg-surface object-cover" src={photos[photo] ?? photos[0]} alt={`${room.room_type}, photo ${photo+1} of ${photos.length}`} onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src=roomImage(room);}} />
          <div className="grid grid-cols-3 gap-2 p-3" aria-label="Room photos">{photos.map((source,index)=><button key={source} type="button" aria-label={`View room photo ${index+1}`} aria-pressed={photo===index} onClick={()=>setPhoto(index)} className={`overflow-hidden rounded-lg border-2 transition focus-visible:outline-2 focus-visible:outline-navy ${photo===index?'border-gold':'border-transparent hover:border-border'}`}><img src={source} alt="" className="aspect-[4/3] w-full object-cover" /></button>)}</div>
        </section>
        <section className="booking-panel"><p className="text-xs font-semibold uppercase tracking-wider text-muted">Selected room</p><h2 className="mt-1 text-2xl font-semibold text-navy">{room.room_type}</h2>
          <p className="mt-2 text-sm text-muted">{guests} {guests === 1 ? 'guest' : 'guests'} · {money(room.price_per_night)} per night</p>
          {room.upcoming_changes && room.upcoming_changes.length > 0 && (
            <div role="note" className="mt-3 flex gap-2 rounded-lg border border-border-soft bg-surface px-3 py-2 text-xs leading-relaxed text-muted">
              <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-navy" />
              <div>
                {room.upcoming_changes.map((change) => <p key={change.effective_date} className="m-0">From {dateLabel(change.effective_date)}: {describeUpcoming(change)}.</p>)}
                <p className="m-0">Your price uses the rate for each night of your stay.</p>
              </div>
            </div>
          )}
          <div className="mt-5 border-t border-border-soft pt-5">
            <h3 className="mb-3 text-sm font-semibold text-navy">Your stay dates</h3>
            <RoomAvailabilityCalendar
              roomTypeId={room.room_type_id ?? room.id}
              guests={guests}
              checkIn={checkIn}
              checkOut={checkOut}
              onChange={changeDates}
              onAvailabilityChange={query.reload}
            />
            <p className="mb-0 mt-2 text-xs text-muted">Pick a green check-in date, then a check-out date. The price below updates for your dates.</p>
            <div className="mt-5" role="group" aria-labelledby="guest-count-label">
              <h3 id="guest-count-label" className="mb-3 text-sm font-semibold text-navy">Guests</h3>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border-soft bg-white px-3 py-2">
                <Button type="button" size="icon" variant="outline" className="shrink-0" aria-label="Remove a guest"
                  disabled={guests <= 1 || query.loading} onClick={() => changeGuests(Math.min(guests - 1, room.capacity))}>
                  <Minus size={18} aria-hidden="true" />
                </Button>
                <output className="text-base font-semibold tabular-nums text-navy" aria-live="polite">
                  {guests} {guests === 1 ? 'Guest' : 'Guests'}
                </output>
                <Button type="button" size="icon" variant="outline" className="shrink-0" aria-label="Add a guest"
                  disabled={guests >= room.capacity || query.loading} onClick={() => changeGuests(guests + 1)}>
                  <Plus size={18} aria-hidden="true" />
                </Button>
              </div>
              <p className="mb-0 mt-2 text-xs text-muted">This room fits up to {room.capacity} {room.capacity === 1 ? 'guest' : 'guests'}.</p>
              {overCapacity && (
                <p role="alert" className="mb-0 mt-2 rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-danger">
                  {guests} guests is more than this room fits (up to {room.capacity}). Reduce the number of guests or choose a larger room.
                </p>
              )}
            </div>
          </div>
          <p className="mt-5 text-sm leading-relaxed">{room.description}</p>
          <div className="mt-5 grid grid-cols-2 gap-3 border-y border-border-soft py-4 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5"><UsersRound size={16} aria-hidden="true" />Up to {room.capacity}</span>
            <span className="inline-flex items-center gap-1.5"><BedDouble size={16} aria-hidden="true" />{room.bed_count} {room.bed_type}</span>
            {room.has_wifi && <span className="inline-flex items-center gap-1.5"><Wifi size={16} aria-hidden="true" />Wi-Fi</span>}
            {room.breakfast_included && <span className="inline-flex items-center gap-1.5"><Coffee size={16} aria-hidden="true" />Breakfast</span>}
          </div>
          {room.special_amenities && <p className="mt-4 text-sm text-muted">{room.special_amenities}</p>}
          <div className="mt-6 border-t border-border-soft pt-5">
            <p className="m-0 text-sm font-medium text-muted">Grand total for your stay</p>
              <p className="mb-0 mt-1 text-[32px] font-semibold leading-tight tabular-nums tracking-tight text-navy">{money(quote.total)}</p>
              {quote.discount>0 && <p className="mb-0 mt-1 text-xs text-muted">Includes one senior’s share of the room discount and tax exemption, pending card review.</p>}
              {nightlyBreakdown(quote.nightlyRates) && <p className="mb-0 mt-1 text-xs text-muted">Room rate for your dates: {nightlyBreakdown(quote.nightlyRates)}.</p>}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-gold/35 bg-gold/10 px-4 py-3"><span className="text-sm font-semibold text-navy">Due now</span><strong className="text-xl font-semibold tabular-nums text-navy">{money(quote.deposit)}</strong></div>
            <p className="mb-0 mt-2 text-xs text-muted">The remaining {money(quote.total-quote.deposit)} is due at the hotel.</p>
          </div>
          {!room.available && !overCapacity && <p className="mt-5 rounded-lg border border-border-soft bg-surface p-3 text-sm text-navy" role="status">This room is fully booked for these dates. Choose different dates to continue.</p>}
          <Button type="button" className="mt-5 w-full" disabled={!room.available || overCapacity || query.loading} onClick={()=>setStep('booking')}>Continue to guest details</Button>
        </section>
      </div> :
      <form onSubmit={reserve} aria-busy={busy || cardBusy} className="grid items-start gap-6 md:grid-cols-[1.1fr_1fr]">
        <section className="booking-panel"><Button type="button" variant="ghost" size="sm" className="mb-4 !px-0" onClick={()=>setStep('details')}><ArrowLeft size={16} aria-hidden="true" />Room details</Button><h2 className="mb-5 text-xl font-semibold">Guest details</h2>
          {user ? <><div className="grid gap-4 sm:grid-cols-2"><ContactFields/></div><PrivacyNotice/>
            <div className="mt-6 border-t border-border-soft pt-5">
              <h3 className="mb-1 text-base font-semibold text-navy">Senior or PWD card</h3>
              <p className="mb-3 text-sm text-muted">Optional. One senior card applies the discount to that guest’s share of the room. Reception reviews the card after booking.</p>
              <label className="booking-field">Card type
                <select value={cardKind} onChange={event=>{cardAttempt.current++;setCardKind(event.target.value as typeof cardKind);setCardImage('');setCardName('');setCardBusy(false);setCardCheckStage('');setAccepted('');}}>
                  <option value="">No card</option><option value="senior">Senior citizen</option><option value="pwd">PWD</option>
                </select>
              </label>
              {cardKind && <div className="mt-3">
                <span className="mb-1.5 block text-sm font-medium text-navy">Card photo</span>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border bg-white px-4 py-3 text-sm font-medium text-navy transition-colors hover:border-navy focus-within:border-navy focus-within:ring-2 focus-within:ring-navy/15">
                  <Upload size={18} aria-hidden="true" className="shrink-0 text-navy" />
                  <span className="min-w-0 truncate">{cardName || 'Choose card photo'}</span>
                  <input className="sr-only" key={cardKind} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose senior or PWD card photo" aria-describedby="benefit-card-help" required={!cardImage} onChange={async event=>{
                    const attempt=++cardAttempt.current;
                    const file=event.target.files?.[0];setCardImage('');setCardName('');setError('');setCardCheckStage('');
                    if(!file)return;
                    setCardBusy(true);
                    setCardCheckStage('preparing');
                    try {
                      const image=await prepareCardImage(file);
                      if(attempt!==cardAttempt.current)return;
                      setCardCheckStage('checking');
                      await new Promise<void>(resolve=>window.setTimeout(resolve,1400));
                      if(attempt!==cardAttempt.current)return;
                      setCardImage(image);setCardName(file.name);setCardCheckStage('done');
                    }
                    catch(cause){if(attempt===cardAttempt.current){setError((cause as Error).message);setCardCheckStage('');event.target.value='';}}
                    finally{if(attempt===cardAttempt.current)setCardBusy(false);}
                  }}/>
                </label>
                {cardBusy && <p className="mt-2 flex items-center gap-2 text-sm text-muted" role="status"><Loader2 size={16} className="animate-spin" aria-hidden="true" />{cardCheckStage==='checking'?'Checking the photo…':'Preparing card photo…'}</p>}
                {cardImage && <div className="mt-3 flex items-center gap-3 rounded-xl border border-border-soft bg-surface p-3"><img src={cardImage} alt="Selected card preview" className="h-20 w-28 rounded-md object-cover"/><span className="min-w-0 break-all text-sm text-navy">{cardName}<br/><span className="text-muted">Photo ready. Reception reviews the ID after booking.</span></span></div>}
              </div>}
              <p id="benefit-card-help" className="mb-0 mt-3 text-xs leading-relaxed text-muted">Choose a clear JPG, PNG, or WebP photo. The upload check confirms the photo can be submitted; reception reviews the ID. A senior card updates the booking price now, subject to that review. A PWD card is saved for staff review; ask reception for a PWD quote.</p>
            </div>
          </> :
            <><p className="mb-4">Sign in to save this stay and receive your payment confirmation.</p><Button type="button" onClick={()=>navigate('/login',{state:bookingLogin(returnPath)})}>Sign in to continue</Button></>}
        </section>
        <aside className="booking-panel"><div className="flex gap-3"><img src={photos[0]} alt="" className="h-20 w-24 shrink-0 rounded-lg object-cover" /><div><p className="text-xs font-semibold uppercase tracking-wider text-muted">Selected room</p><h2 className="text-xl font-semibold">{room.room_type}</h2><p className="text-sm text-muted">{dateLabel(params.get('check_in')!)} – {dateLabel(params.get('check_out')!)} · {guests} {guests === 1 ? 'guest' : 'guests'}</p><Button type="button" variant="link" size="sm" className="mt-1 h-auto min-h-0 !px-0 !py-0" onClick={()=>setStep('details')}>Change dates</Button></div></div>
          {nightlyBreakdown(quote.nightlyRates) && <p className="mb-0 mt-5 text-xs text-muted">Room charges: {nightlyBreakdown(quote.nightlyRates)}.</p>}<dl className="my-5 space-y-2 border-t border-border-soft pt-5">{([['Room charges',quote.subtotal],['Tax',quote.tax+quote.vatExempt],['Service charge',quote.serviceFee]] as const).map(([label,value])=><div key={label} className="flex justify-between gap-4 text-sm"><dt className="text-muted">{label}</dt><dd className="font-medium tabular-nums text-navy">{money(value)}</dd></div>)}{quote.vatExempt>0 && <div className="flex justify-between gap-4 text-sm"><dt className="text-muted">Senior tax exemption</dt><dd className="font-medium tabular-nums text-navy">−{money(quote.vatExempt)}</dd></div>}{quote.discount>0 && <div className="flex justify-between gap-4 text-sm"><dt className="text-muted">Senior discount (20% of one guest’s share)</dt><dd className="font-medium tabular-nums text-navy">−{money(quote.discount)}</dd></div>}</dl>
          <div className="border-t border-border-soft pt-4"><div className="flex items-baseline justify-between gap-3"><span className="text-sm font-semibold text-navy">Grand total</span><strong className="text-2xl font-semibold tabular-nums text-navy">{money(quote.total)}</strong></div><div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-gold/35 bg-gold/10 px-4 py-3"><span className="text-sm font-semibold text-navy">Due now</span><strong className="text-xl font-semibold tabular-nums text-navy">{money(quote.deposit)}</strong></div><p className="mb-0 mt-2 text-xs text-muted">{money(quote.total-quote.deposit)} due at the hotel</p><p className="sr-only" role="status">Booking price: {money(quote.total)} total; {money(quote.deposit)} deposit due now.</p></div>
          <p className="border-t border-border-soft pt-4 text-sm">Cancel by {timestamp(quote.cutoff)} (Manila) for a full return. After that, or for a no-show, the property retains up to one night’s room rate.</p>
          <p className="mt-3 rounded-lg bg-surface p-3 text-sm">{cardKind==='senior'?'The senior discount is included in this price for one eligible guest. Reception will review the uploaded card.':'For a PWD benefit, ask reception for an assisted quote before paying. A PWD card upload alone does not change this price.'}</p>
          {user && <><label className="my-4 flex flex-row items-start gap-3 rounded-lg border border-border-soft bg-surface p-3 text-sm leading-relaxed text-navy"><input className="!mt-0.5 !h-5 !min-h-0 !w-5 shrink-0 accent-navy" type="checkbox" required checked={accepted===quote.key} onChange={e=>setAccepted(e.target.checked?quote.key:'')}/><span>I accept the price, deposit, and cancellation terms shown here.</span></label><Button className="w-full" disabled={busy || cardBusy || (cardKind!=='' && !cardImage) || query.loading || accepted!==quote.key}>{busy?'Opening payment…':'Proceed to payment · '+money(quote.deposit)}</Button></>}
        </aside>
      </form>}
    {verificationOpen && <TurnstileVerificationModal onVerified={proceedAfterVerification} onCancel={closeVerification} />}
  </div>;
}
