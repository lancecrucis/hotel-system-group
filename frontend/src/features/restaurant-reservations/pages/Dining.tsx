import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ErrorBox } from '@/components/ui/common';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import { api,send } from '../../../services/client';
import { day, dateLabel } from '../../../utils/format';
import { bookingLogin, ContactFields, PrivacyNotice } from '../../hotel-reservations/components/ContactFields';

type Slot = {start_time:string; end_time:string; available:boolean};
export function DiningSearch({compact=false}:{compact?:boolean}) {
  const [params,setParams] = useSearchParams();
  const navigate = useNavigate();
  const {user} = useAuth();
  const [draft,setDraft] = useState(new URLSearchParams());
  const search = compact ? draft : params;
  const date = search.get('date') || day();
  const guests = search.get('guests') || '2';
  const time = search.get('time') || '';
  const args = new URLSearchParams({date,guests});
  const availability = useQuery<{slots:Slot[];settings:{max_guest_per_booking:number}}>('/restaurant/availability?'+args);
  const slots = availability.data?.slots ?? [];
  const selected = slots.find(slot=>slot.start_time===time && slot.available);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  function change(key:string,value:string) {
    const next=new URLSearchParams({date,guests}); next.set(key,value);
    if(compact) setDraft(next); else setParams(next,{replace:true});
    setError('');
  }
  async function reserve(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!selected || busy) return;
    setBusy(true);setError('');
    try {
      const response=await api<{reservation:{id:string}}>('/restaurant/reservations',send('POST',{
        ...Object.fromEntries(new FormData(event.currentTarget)),reservation_date:date,start_time:time,guest_count:Number(guests)
      }));
      navigate('/reservations/'+response.reservation.id);
    } catch(cause) {setError((cause as Error).message);availability.reload();}
    finally {setBusy(false);}
  }
  return <div className="text-left text-navy">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="booking-field">Dining date<input type="date" required min={day()} value={date} onChange={e=>change('date',e.target.value)}/></label>
      <label className="booking-field">Party size<select value={guests} onChange={e=>change('guests',e.target.value)}>{Array.from({length:availability.data?.settings.max_guest_per_booking || 12},(_,i)=><option key={i} value={i+1}>{i+1} {i===0?'guest':'guests'}</option>)}</select></label>
    </div>
    <ErrorBox message={error || availability.error}/>
    <fieldset className="my-4"><legend className="mb-2 font-semibold">Available seating times</legend>
      {availability.loading ? <p role="status">Checking tables…</p> : <div className="flex flex-wrap gap-2">
        {slots.filter(slot=>slot.available).map(slot=><Button key={slot.start_time} type="button" size="sm" aria-pressed={slot.start_time===time} variant={slot.start_time===time?'default':'outline'} onClick={()=>change('time',slot.start_time)}>{slot.start_time}</Button>)}
        {!availability.error && !slots.some(slot=>slot.available) && <p>There are no tables for this party on this date. Try another day.</p>}
        {time && !selected && <p className="w-full">Your selected time is unavailable. Choose another seating.</p>}
      </div>}
    </fieldset>
    {compact ? <Button disabled={!selected} onClick={()=>navigate('/dining?'+new URLSearchParams({date,guests,time}))}>Continue with this table</Button> :
      selected && <section className="mt-6 border-t pt-6"><h2 className="mb-2 text-xl font-semibold">{dateLabel(date)} at {time} · {guests} guests</h2>
        <p className="mb-4 text-muted">Your host will assign a table. Pay for your meal at the restaurant.</p>
        {user ? <form onSubmit={reserve}><div className="grid gap-4 sm:grid-cols-2"><ContactFields/></div><PrivacyNotice/>
          <Button disabled={busy || availability.loading}>{busy?'Confirming…':'Confirm table reservation'}</Button></form> :
          <Button onClick={()=>navigate('/login',{state:bookingLogin('/dining?'+new URLSearchParams({date,guests,time}))})}>Sign in to reserve</Button>}
      </section>}
  </div>;
}
export function Dining() {
  return <main className="mx-auto max-w-3xl"><Link to="/" className="underline">La Illustrada</Link>
    <section className="mt-4 overflow-hidden rounded-2xl bg-white"><img className="h-40 w-full object-cover md:h-52" src="/images/landing/dining-1280.jpg" alt="Garden-side restaurant"/>
      <div className="p-5 md:p-8"><h1 className="mb-6 text-4xl font-semibold">Reserve a table</h1><DiningSearch/></div>
    </section></main>;
}
