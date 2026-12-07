import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useQuery } from '../../../hooks/useQuery';
import { api,send } from '../../../services/client';
import { timestamp } from '../../../utils/format';
import { ErrorBox,Loading,Success } from '../../../components/ui/common';

type PrivacyRequest={id:string;request_reference:string;request_type:string;details:string;status:string;response_note:string|null;created_at:string;first_name:string;last_name:string;email:string};

export function AdminPrivacy(){
  const [filter,setFilter]=useState('');
  const query=useQuery<{requests:PrivacyRequest[]}>('/admin/privacy-requests'+(filter?'?status='+filter:''));
  const [busy,setBusy]=useState('');const [error,setError]=useState('');const [message,setMessage]=useState('');
  async function update(event:FormEvent<HTMLFormElement>,id:string){
    event.preventDefault();const form=new FormData(event.currentTarget);setBusy(id);setError('');setMessage('');
    try{await api('/admin/privacy-requests/'+id,send('PATCH',{status:form.get('status'),response_note:form.get('response_note')}));
      setMessage('Request updated. The guest has an in-app notification.');query.reload();
    }catch(cause){setError((cause as Error).message);}finally{setBusy('');}
  }
  return <main className="mx-auto max-w-5xl space-y-5"><header><h1 className="text-4xl font-semibold">Privacy requests</h1><p className="text-muted">Review each request against the property's retention policy. Record the actual action taken before closing it.</p></header>
    <ErrorBox message={error||query.error}/><Success message={message}/>
    <label className="booking-field max-w-64">Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All requests</option><option value="submitted">Submitted</option><option value="in_review">In review</option><option value="resolved">Resolved</option><option value="declined">Declined</option></select></label>
    {query.loading&&!query.data&&<Loading/>}
    {query.data?.requests.length ? <div className="space-y-4">{query.data.requests.map(item=><section className="booking-panel" key={item.id}>
      <div className="flex flex-wrap justify-between gap-3"><div><h2 className="text-lg font-semibold">{item.request_reference} · {item.request_type}</h2><p className="text-sm text-muted">{item.first_name} {item.last_name} · {item.email} · {timestamp(item.created_at)}</p></div><strong>{item.status.replace('_',' ')}</strong></div>
      <p className="my-4 whitespace-pre-wrap">{item.details}</p>{item.response_note&&<p className="rounded-lg bg-surface p-3 text-sm"><strong>Response:</strong> {item.response_note}</p>}
      {['submitted','in_review'].includes(item.status)&&<form className="mt-4 grid gap-3 border-t border-border-soft pt-4" onSubmit={e=>void update(e,item.id)}>
        <label className="booking-field">Decision<select name="status" defaultValue={item.status==='submitted'?'in_review':'resolved'}><option value="in_review">Start review</option><option value="resolved">Resolved</option><option value="declined">Declined with reason</option></select></label>
        <label className="booking-field">Response and action taken<textarea name="response_note" maxLength={1000} defaultValue={item.response_note??''} placeholder="Explain what was checked or changed. A final decision needs at least 10 characters."/></label>
        <Button disabled={busy===item.id}>{busy===item.id?'Saving…':'Save update'}</Button>
      </form>}
    </section>)}</div>:!query.loading&&<p className="booking-panel">No privacy requests in this view.</p>}
  </main>;
}
