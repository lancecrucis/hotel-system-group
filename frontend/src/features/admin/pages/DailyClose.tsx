import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import { day, money, timestamp } from '../../../utils/format';
import { Button } from '@/components/ui/button';
import { ErrorBox,Loading } from '@/components/ui/common';

interface Report {
  occupied:number;cash:number;electronic:number;
  ledger:{id:string;booking:string;reference:string;method:string;amount:string;kind:string;posted:string}[];
  exceptions:{id:string;booking:string;guest:string;issue:string}[];
}
interface Signed {cash_counted:string;handover:string;signed_at:string;first_name:string;last_name:string;snapshot:Report}
export function DailyClose() {
  const [date,setDate]=useState(day());
  const [count,setCount]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const query=useQuery<{signed:Signed|null;live:Report}>('/admin/daily-close?date='+date);
  const signed=query.data?.signed;
  const report=signed?.snapshot ?? query.data?.live;
  async function sign(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();const form=new FormData(e.currentTarget);
    setBusy(true);setError('');
    try {await api('/admin/daily-close',send('POST',{date,cash_counted:Number(count),handover:form.get('handover')}));query.reload();}
    catch(cause){setError((cause as Error).message);}finally{setBusy(false);}
  }
  return <div className="mx-auto max-w-5xl space-y-5"><header className="flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-4xl font-semibold">Daily close</h1><Link className="underline" to="/admin/business">Business overview</Link></div>
    <label className="booking-field">Business date · Manila<input type="date" value={date} max={day()} onChange={e=>{if(e.target.value){setDate(e.target.value);setCount('');setError('');}}}/></label></header>
    <ErrorBox message={error || query.error}/>{query.loading && <Loading/>}
    {report && <><section className="booking-panel"><dl className="grid gap-4 sm:grid-cols-3">{([['Cash to reconcile',money(report.cash)],['Electronic collections, net',money(report.electronic)],['Rooms occupied at review',report.occupied]] as const).map(([l,v])=><div key={l}><dt className="text-muted">{l}</dt><dd className="text-2xl font-semibold">{v}</dd></div>)}</dl></section>
    <section className="booking-panel"><h2 className="mb-3 text-xl font-semibold">Collections and returns</h2>{!report.ledger.length && <p>No postings for this date.</p>}
      <ul className="divide-y">{report.ledger.map(row=><li key={row.kind+row.reference} className="flex flex-wrap justify-between gap-3 py-2"><Link className="underline" to={'/reservations/'+row.id}>{row.booking}</Link><span>{row.reference} · {row.method}</span><strong>{money(row.amount)}</strong></li>)}</ul></section>
    <section className="booking-panel"><h2 className="mb-3 text-xl font-semibold">Shift handover</h2>{report.exceptions.length ? <ul>{report.exceptions.map(row=><li key={row.id+row.issue}><Link className="underline" to={'/reservations/'+row.id}>{row.booking}</Link> · {row.guest} · {row.issue}</li>)}</ul> : <p>No outstanding arrivals or refund tickets.</p>}
      {signed ? <div className="mt-4 border-t pt-4"><strong>Signed by {signed.first_name} {signed.last_name} · {timestamp(signed.signed_at)}</strong><p>Counted {money(signed.cash_counted)} · Difference {money(Number(signed.cash_counted)-report.cash)}</p><p>{signed.handover}</p>
      {query.data!.live.ledger.length!==report.ledger.length && <p className="text-danger">Additional postings were recorded after sign-off. Review the transaction log.</p>}</div> :
      <form key={date} className="mt-4 grid gap-3 border-t pt-4" onSubmit={sign}><label className="booking-field">Cash counted from sales, excluding opening float<input type="number" required min="0" step=".01" value={count} onChange={e=>setCount(e.target.value)}/></label>
        {count!=='' && <p>Difference from expected cash: {money(Number(count)-report.cash)}</p>}
        <label className="booking-field">Handover and explanation of differences<textarea required name="handover" maxLength={2000}/></label>
        <Button disabled={busy}>Sign daily close</Button></form>}</section></>}
  </div>;
}
