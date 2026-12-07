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
  const returnPath = location.pathname+location.search;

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
    <Link className="underline" to={'/rooms'+location.search}>Back to available rooms</Link>
    <h1 className="my-5 text-4xl font-semibold">Review your stay</h1>
    <ErrorBox message={error || query.error}/>
    {query.loading && !room ? <Loading/> : !room || !quote ? <p>This room is unavailable for these dates. Choose another room or change your dates.</p> :
      <form onSubmit={reserve} className="grid items-start gap-6 md:grid-cols-[1.1fr_1fr]">
        <section className="booking-panel"><h2 className="mb-5 text-xl font-semibold">Guest details</h2>
          {user ? <><div className="grid gap-4 sm:grid-cols-2"><ContactFields/></div><PrivacyNotice/></> :
            <><p className="mb-4">Sign in to save this stay and receive your payment confirmation.</p>
            <Button type="button" onClick={()=>navigate('/login',{state:bookingLogin(returnPath)})}>Sign in to continue</Button></>}
        </section>
        <aside className="booking-panel"><h2 className="text-2xl font-semibold">{room.room_type}</h2>
          <p className="mb-4 text-muted">{dateLabel(params.get('check_in')!)} – {dateLabel(params.get('check_out')!)} · {params.get('guests')} guests</p>
          <p>{room.description}</p><dl className="my-5 space-y-2">
            {([['Room charges',quote.subtotal],['Tax',quote.tax],['Service charge',quote.serviceFee],['Total stay',quote.total],['Due now',quote.deposit],['Due at the hotel',quote.total-quote.deposit]] as const).map(([label,value])=><div key={label} className="flex justify-between gap-4"><dt>{label}</dt><dd className="font-semibold tabular-nums">{money(value)}</dd></div>)}
          </dl><p className="border-t pt-4 text-sm">Cancel by {timestamp(quote.cutoff)} (Manila) for a full return. After that, or for a no-show, the property retains up to one night’s room rate.</p>
          <p className="mt-3 rounded-lg bg-surface p-3 text-sm">Need a senior citizen or PWD benefit? Ask reception for a verified assisted quote before paying this standard rate. Staff record the eligible share and authorized POS reference.</p>
          {user && <><label className="my-4 flex items-center gap-2"><input type="checkbox" required checked={accepted===quote.key} onChange={e=>setAccepted(e.target.checked?quote.key:'')}/>I accept the price, deposit, and cancellation terms shown here.</label>
          <Button className="w-full" disabled={busy || query.loading || accepted!==quote.key}>{busy?'Opening payment…':'Pay '+money(quote.deposit)+' deposit'}</Button></>}
        </aside>
      </form>}
  </main>;
}
