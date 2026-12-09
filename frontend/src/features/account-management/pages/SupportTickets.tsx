import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Reservation, SupportTicket } from '../../../types/models';
import { ErrorBox, Loading, Success } from '../../../components/ui/common';
import { label, timestamp } from '../../../utils/format';

const fieldClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm font-normal text-navy outline-none focus:border-navy focus:ring-2 focus:ring-navy/15';
const categories = ['general', 'billing', 'service', 'room', 'dining', 'staff', 'other'] as const;

export function SupportTickets() {
  const { user } = useAuth();
  const tickets = useQuery<{ tickets: SupportTicket[] }>('/support/tickets');
  const reservations = useQuery<{ reservations: Reservation[] }>('/reservations?page_size=100');
  const [kind, setKind] = useState<'complaint' | 'feedback'>('complaint');
  const [category, setCategory] = useState<(typeof categories)[number]>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [reservationId, setReservationId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await api<{ ticket: SupportTicket }>('/support/tickets', send('POST', {
        kind, category, subject, message, reservation_id: reservationId || null,
      }));
      setSuccess(`Ticket ${result.ticket.ticket_reference} received. You can track it below.`);
      setSubject('');
      setMessage('');
      setReservationId('');
      tickets.reload();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (user?.role !== 'customer') return <p className="text-sm text-muted">Guest accounts can submit support tickets.</p>;

  return <div className="mx-auto max-w-[920px] space-y-9">
    <header>
      <h1 className="mb-2 text-[32px] font-semibold tracking-tight text-navy max-[500px]:text-[26px]">Complaints & feedback</h1>
      <p className="m-0 max-w-[620px] text-sm leading-6 text-muted">Tell us about a stay, dining visit, or another concern. Your ticket and any staff response appear here.</p>
    </header>

    <section className="rounded-xl border border-border-soft bg-white p-5 sm:p-7" aria-labelledby="new-ticket-title">
      <h2 id="new-ticket-title" className="mb-1 text-xl font-semibold text-navy">Create a ticket</h2>
      <p className="mb-5 text-sm text-muted">We’ll associate this ticket with {user.email}.</p>
      <ErrorBox message={error} />
      <Success message={success} />
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-navy">Type
          <select className={fieldClass} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            <option value="complaint">Complaint</option><option value="feedback">Feedback</option>
          </select>
        </label>
        <label className="text-sm font-medium text-navy">Topic
          <select className={fieldClass} value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
            {categories.map((value) => <option key={value} value={value}>{label(value)}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2 text-sm font-medium text-navy">Subject
          <input className={fieldClass} required minLength={5} maxLength={140} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Briefly describe your concern or feedback" />
        </label>
        <label className="sm:col-span-2 text-sm font-medium text-navy">Related reservation <span className="font-normal text-muted">(optional)</span>
          <select className={fieldClass} value={reservationId} onChange={(event) => setReservationId(event.target.value)}>
            <option value="">No reservation selected</option>
            {(reservations.data?.reservations ?? []).map((reservation) => <option key={reservation.id} value={reservation.id}>{reservation.reservation_reference} · {label(reservation.reservation_type)}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2 text-sm font-medium text-navy">Details
          <textarea className={`${fieldClass} min-h-32 resize-y`} required minLength={15} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="What happened? Include details that will help us review it." />
        </label>
        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 text-xs leading-5 text-muted">Please do not include ID numbers or payment card details.</p>
          <Button type="submit" disabled={busy}>{busy ? 'Submitting…' : 'Submit ticket'}</Button>
        </div>
      </form>
    </section>

    <section aria-labelledby="my-tickets-title">
      <div className="mb-4 flex items-end justify-between gap-3"><h2 id="my-tickets-title" className="m-0 text-xl font-semibold text-navy">Your tickets</h2><span className="text-sm text-muted">{tickets.data?.tickets.length ?? 0} recent</span></div>
      <ErrorBox message={tickets.error} />
      {tickets.loading && <Loading />}
      {!tickets.loading && tickets.data?.tickets.length === 0 && <div className="rounded-xl border border-border-soft bg-white px-5 py-8 text-sm text-muted">You have not submitted any tickets yet.</div>}
      <div className="space-y-3">{tickets.data?.tickets.map((ticket) => <article key={ticket.id} className="rounded-xl border border-border-soft bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="m-0 text-xs font-semibold text-muted">{ticket.ticket_reference} · {label(ticket.kind)} · {timestamp(ticket.created_at)}</p><h3 className="mb-0 mt-1 text-base font-semibold text-navy">{ticket.subject}</h3></div>
          <span className="rounded-md border border-border-soft bg-surface px-2.5 py-1 text-xs font-medium text-navy">{label(ticket.status)}</span>
        </div>
        <p className="mb-0 mt-3 whitespace-pre-wrap text-sm leading-6 text-muted">{ticket.message}</p>
        {ticket.reservation_reference && ticket.reservation_id && <p className="mb-0 mt-2 text-xs text-muted">Reservation <Link className="underline underline-offset-2" to={`/reservations/${ticket.reservation_id}`}>{ticket.reservation_reference}</Link></p>}
        {ticket.resolution_note && <div className="mt-4 border-t border-border-soft pt-4"><p className="m-0 text-xs font-semibold text-navy">Staff response</p><p className="mb-0 mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">{ticket.resolution_note}</p></div>}
      </article>)}</div>
    </section>
  </div>;
}
