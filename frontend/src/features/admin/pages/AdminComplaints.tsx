import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { SupportTicket } from '../../../types/models';
import { ErrorBox, Loading, Success } from '../../../components/ui/common';
import { label, timestamp } from '../../../utils/format';

const fieldClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm font-normal text-navy outline-none focus:border-navy focus:ring-2 focus:ring-navy/15';

export function AdminComplaints() {
  const query = useQuery<{ tickets: SupportTicket[] }>('/admin/complaints');
  const [selectedId, setSelectedId] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<SupportTicket['status']>('open');
  const [priority, setPriority] = useState<NonNullable<SupportTicket['priority']>>('normal');
  const [response, setResponse] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  const all = query.data?.tickets ?? [];
  const selected = all.find((ticket) => ticket.id === selectedId);
  const visible = all.filter((ticket) => {
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' ? ['open', 'in_review'].includes(ticket.status) : ticket.status === statusFilter);
    const term = search.trim().toLowerCase();
    return matchesStatus && (!term || `${ticket.ticket_reference} ${ticket.subject} ${ticket.contact_name} ${ticket.contact_email}`.toLowerCase().includes(term));
  });

  function select(ticket: SupportTicket) {
    setSelectedId(ticket.id);
    setStatus(ticket.status);
    setPriority(ticket.priority ?? 'normal');
    setResponse(ticket.resolution_note);
    setError('');
    setSuccess('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api(`/admin/complaints/${selected.id}`, send('PATCH', { status, priority, resolution_note: response }));
      setSuccess(`${selected.ticket_reference} updated.`);
      if (statusFilter === 'active' && !['open', 'in_review'].includes(status)) setStatusFilter('all');
      query.reload();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-6">
    <header><h1 className="mb-2 text-[32px] font-semibold tracking-tight text-navy max-[500px]:text-[26px]">Complaints & feedback</h1><p className="m-0 max-w-[650px] text-sm leading-6 text-muted">Review guest tickets, set priority, and share a response when closing a case.</p></header>
    <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
      <label className="text-sm font-medium text-navy">Status
        <select className={fieldClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="active">Active</option><option value="all">All tickets</option><option value="open">Open</option><option value="in_review">In review</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option>
        </select>
      </label>
      <label className="text-sm font-medium text-navy">Search tickets
        <input className={fieldClass} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Reference, subject, or guest" />
      </label>
    </div>
    <ErrorBox message={query.error || error} />
    <Success message={success} />
    {query.loading && <Loading />}
    {!query.loading && <div className="grid gap-5 lg:grid-cols-[minmax(280px,350px)_minmax(0,1fr)]">
      <section aria-label="Ticket list" className="space-y-2">
        <p className="m-0 pb-1 text-sm text-muted">{visible.length} shown · {all.length} recent tickets</p>
        {visible.length === 0 && <div className="rounded-xl border border-border-soft bg-white p-5 text-sm text-muted">No tickets match these filters.</div>}
        {visible.map((ticket) => <button key={ticket.id} type="button" onClick={() => select(ticket)} className={`w-full rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${selectedId === ticket.id ? 'border-navy bg-white' : 'border-border-soft bg-white hover:border-gold'}`}>
          <span className="flex items-center justify-between gap-2 text-xs text-muted"><span>{ticket.ticket_reference} · {label(ticket.kind)}</span><span>{label(ticket.status)}</span></span>
          <strong className="mt-1 block text-sm font-semibold text-navy">{ticket.subject}</strong>
          <span className="mt-1 block text-xs text-muted">{ticket.contact_name} · {timestamp(ticket.created_at)}</span>
        </button>)}
      </section>
      <section aria-label="Ticket details" className="min-w-0 rounded-xl border border-border-soft bg-white p-5 sm:p-6">
        {!selected && <p className="m-0 text-sm text-muted">Select a ticket to read it and update its status.</p>}
        {selected && <>
          <div className="border-b border-border-soft pb-5"><p className="m-0 text-xs font-semibold text-muted">{selected.ticket_reference} · {label(selected.kind)} · {label(selected.category)}</p><h2 className="mb-2 mt-1 text-xl font-semibold text-navy">{selected.subject}</h2><p className="m-0 text-sm text-muted">{selected.contact_name} · {selected.contact_email}</p>{selected.reservation_reference && selected.reservation_id && <Link className="mt-2 inline-block text-sm underline underline-offset-2" to={`/reservations/${selected.reservation_id}`}>Reservation {selected.reservation_reference}</Link>}</div>
          <p className="my-5 whitespace-pre-wrap text-sm leading-6 text-navy">{selected.message}</p>
          <form onSubmit={save} className="grid gap-4 border-t border-border-soft pt-5 sm:grid-cols-2">
            <label className="text-sm font-medium text-navy">Status
              <select className={fieldClass} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option value="open">Open</option><option value="in_review">In review</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select>
            </label>
            <label className="text-sm font-medium text-navy">Priority
              <select className={fieldClass} value={priority} onChange={(event) => setPriority(event.target.value as typeof priority)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select>
            </label>
            <label className="text-sm font-medium text-navy sm:col-span-2">Response to guest
              <textarea className={`${fieldClass} min-h-28 resize-y`} maxLength={2000} value={response} onChange={(event) => setResponse(event.target.value)} placeholder="Explain the review or outcome. Required to resolve or dismiss." />
            </label>
            <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save ticket update'}</Button></div>
          </form>
        </>}
      </section>
    </div>}
  </div>;
}
