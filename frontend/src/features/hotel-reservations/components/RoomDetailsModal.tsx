import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ErrorBox, Loading } from '@/components/ui/common';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import { dateLabel, money, timestamp } from '../../../utils/format';
import type { Room } from '../../../types/models';
import { bookingLogin, ContactFields, PrivacyNotice } from './ContactFields';
import { roomImage } from '../pages/Rooms';
import { ArrowLeft, BedDouble, Coffee, UsersRound, Wifi } from 'lucide-react';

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

function roomPhotos(room: Room) {
  const curated = galleryByType[room.room_type];
  return [...new Set([room.image_url || roomImage(room), ...(curated ?? room.images.map((image) => image.image_url))].filter(Boolean))].slice(0, 3);
}

export function RoomCheckout() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const query = useQuery<{ rooms:Room[] }>('/hotel/rooms?' + params);
  const room = query.data?.rooms.find(item => item.id===id);
  const quote = room?.quote;
  const { user } = useAuth();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [accepted,setAccepted] = useState('');
  const [step,setStep] = useState<'details'|'booking'>('details');
  const [photo,setPhoto] = useState(0);
  const returnPath = location.pathname+location.search;
  const photos = room ? roomPhotos(room) : [];

  async function reserve(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!room || !quote || accepted!==quote.key || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{payment:{payment_link_url:string}}>('/hotel/reservations',send('POST',{
        ...Object.fromEntries(new FormData(event.currentTarget)), room_type_id:room.id,
        check_in:params.get('check_in'),check_out:params.get('check_out'),guest_count:Number(params.get('guests')),
        payment_method:'online',quote_key:quote.key
      }));
      window.location.assign(result.payment.payment_link_url);
    } catch(cause) {
      setError((cause as Error).message);
      setAccepted('');
      query.reload();
      setBusy(false);
    }
  }
  return <main className="mx-auto max-w-5xl">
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
          <p className="mt-2 text-sm text-muted">{dateLabel(params.get('check_in')!)} – {dateLabel(params.get('check_out')!)} · {params.get('guests')} guests</p>
          <p className="mt-5 text-sm leading-relaxed">{room.description}</p>
          <div className="mt-5 grid grid-cols-2 gap-3 border-y border-border-soft py-4 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5"><UsersRound size={16} aria-hidden="true" />Up to {room.capacity}</span>
            <span className="inline-flex items-center gap-1.5"><BedDouble size={16} aria-hidden="true" />{room.bed_count} {room.bed_type}</span>
            {room.has_wifi && <span className="inline-flex items-center gap-1.5"><Wifi size={16} aria-hidden="true" />Wi-Fi</span>}
            {room.breakfast_included && <span className="inline-flex items-center gap-1.5"><Coffee size={16} aria-hidden="true" />Breakfast</span>}
          </div>
          {room.special_amenities && <p className="mt-4 text-sm text-muted">{room.special_amenities}</p>}
          <div className="mt-6 border-t border-border-soft pt-5"><p className="text-sm text-muted">Total for your stay</p><p className="text-2xl font-semibold tabular-nums text-navy">{money(quote.total)}</p><p className="mt-1 text-xs text-muted">{money(quote.deposit)} deposit due now</p></div>
          <Button type="button" className="mt-5 w-full" onClick={()=>setStep('booking')}>Continue to guest details</Button>
        </section>
      </div> :
      <form onSubmit={reserve} className="grid items-start gap-6 md:grid-cols-[1.1fr_1fr]">
        <section className="booking-panel"><Button type="button" variant="ghost" size="sm" className="mb-4 !px-0" onClick={()=>setStep('details')}><ArrowLeft size={16} aria-hidden="true" />Room details</Button><h2 className="mb-5 text-xl font-semibold">Guest details</h2>
          {user ? <><div className="grid gap-4 sm:grid-cols-2"><ContactFields/></div><PrivacyNotice/></> :
            <><p className="mb-4">Sign in to save this stay and receive your payment confirmation.</p><Button type="button" onClick={()=>navigate('/login',{state:bookingLogin(returnPath)})}>Sign in to continue</Button></>}
        </section>
        <aside className="booking-panel"><div className="flex gap-3"><img src={photos[0]} alt="" className="h-20 w-24 shrink-0 rounded-lg object-cover" /><div><p className="text-xs font-semibold uppercase tracking-wider text-muted">Selected room</p><h2 className="text-xl font-semibold">{room.room_type}</h2><p className="text-sm text-muted">{dateLabel(params.get('check_in')!)} – {dateLabel(params.get('check_out')!)} · {params.get('guests')} guests</p></div></div>
          <dl className="my-5 space-y-2 border-t border-border-soft pt-5">{([['Room charges',quote.subtotal],['Tax',quote.tax],['Service charge',quote.serviceFee],['Total stay',quote.total],['Due now',quote.deposit],['Due at the hotel',quote.total-quote.deposit]] as const).map(([label,value])=><div key={label} className="flex justify-between gap-4"><dt>{label}</dt><dd className="font-semibold tabular-nums">{money(value)}</dd></div>)}</dl>
          <p className="border-t border-border-soft pt-4 text-sm">Cancel by {timestamp(quote.cutoff)} (Manila) for a full return. After that, or for a no-show, the property retains up to one night’s room rate.</p>
          <p className="mt-3 rounded-lg bg-surface p-3 text-sm">Need a senior citizen or PWD benefit? Ask reception for a verified assisted quote before paying this standard rate. Staff record the eligible share and authorized POS reference.</p>
          {user && <><label className="my-4 flex flex-row items-start gap-3 rounded-lg border border-border-soft bg-surface p-3 text-sm leading-relaxed text-navy"><input className="!mt-0.5 !h-5 !min-h-0 !w-5 shrink-0 accent-navy" type="checkbox" required checked={accepted===quote.key} onChange={e=>setAccepted(e.target.checked?quote.key:'')}/><span>I accept the price, deposit, and cancellation terms shown here.</span></label><Button className="w-full" disabled={busy || query.loading || accepted!==quote.key}>{busy?'Opening payment…':'Pay '+money(quote.deposit)+' deposit'}</Button></>}
        </aside>
      </form>}
  </main>;
}
