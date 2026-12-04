import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Inbox, Send, XCircle } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import { ErrorBox, Success, Loading, Empty, Badge } from '../../../components/ui/common';
import { SECTION_LABEL, BTN_PRIMARY, PANEL } from '../../../lib/ui';

interface ComplaintRow {
  id: string;
  reservation_id: string | null;
  reservation_reference: string | null;
  contact_name: string;
  contact_email: string;
  category: string;
  priority: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved' | 'dismissed';
  resolution_note: string;
  handler_first: string | null;
  handler_last: string | null;
  created_at: string;
}

const priorityTone: Record<string, string> = {
  urgent: 'border-danger/40 bg-danger-bg text-danger',
  high: 'border-danger/30 bg-danger-bg text-danger',
  normal: 'border-gold/40 bg-gold/10 text-navy',
  low: 'border-border bg-cream text-muted',
};

export function AdminComplaints() {
  const [status, setStatus] = useState<'all' | 'open' | 'in_review' | 'resolved' | 'dismissed'>('all');
  const query = useQuery<{ complaints: ComplaintRow[] }>(`/admin/complaints?status=${status}`, 30000);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<Record<string, string>>({});

  const list = query.data?.complaints ?? [];
  const openCount = useMemo(
    () => list.filter((c) => c.status === 'open' || c.status === 'in_review').length,
    [list],
  );

  async function update(id: string, next: ComplaintRow['status']) {
    setBusy(id);
    setError('');
    setMessage('');
    try {
      await api(`/admin/complaints/${id}`, send('PATCH', { status: next, resolution_note: note[id] ?? '' }));
      setMessage(`Marked ${next.replaceAll('_', ' ')}.`);
      query.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function file(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setBusy('new');
    setError('');
    setMessage('');
    try {
      await api('/admin/complaints', send('POST', fields));
      setMessage('Concern logged for review.');
      (e.target as HTMLFormElement).reset();
      query.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>Escalations</p>
        <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
          Complaints & concerns
        </h1>
        <p className="m-0 max-w-[560px] text-sm text-muted">
          Guest and staff escalations. Resolve with a note — every change is written to the activity
          trail.
        </p>
      </header>

      <ErrorBox message={query.error || error} />
      <Success message={message} />

      <div className="flex flex-wrap gap-2">
        {(['all', 'open', 'in_review', 'resolved', 'dismissed'] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={`min-h-9 rounded-full border px-4 text-xs font-semibold capitalize transition ${
              status === s
                ? 'border-navy bg-navy text-white'
                : 'border-border bg-white text-navy hover:bg-surface'
            }`}
            onClick={() => setStatus(s)}
          >
            {s.replaceAll('_', ' ')}
            {s === 'open' ? ` · ${openCount}` : ''}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {query.loading && !query.data ? (
            <div className={PANEL + ' px-6 py-8'}>
              <Loading />
            </div>
          ) : list.length === 0 ? (
            <div className={PANEL + ' px-6 py-8'}>
              <Empty title="No complaints in this filter" />
            </div>
          ) : (
            list.map((c) => (
              <article key={c.id} className={PANEL + ' p-5'}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${priorityTone[c.priority] ?? priorityTone.normal}`}
                      >
                        {c.priority}
                      </span>
                      <Badge status={c.status === 'in_review' ? 'pending' : c.status === 'open' ? 'expired' : c.status === 'resolved' ? 'completed' : 'cancelled'} />
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                        {c.category}
                      </span>
                    </div>
                    <p className="mb-0 mt-2 text-sm font-medium text-navy">{c.message}</p>
                    <p className="mb-0 mt-2 text-xs text-muted">
                      {c.contact_name}
                      {c.contact_email ? ` · ${c.contact_email}` : ''}
                      {c.reservation_reference ? (
                        <>
                          {' · '}
                          <Link
                            className="font-semibold text-gold underline-offset-2 hover:underline"
                            to={`/reservations/${c.reservation_id}`}
                          >
                            {c.reservation_reference}
                          </Link>
                        </>
                      ) : null}
                      {' · '}
                      {new Date(c.created_at).toLocaleString()}
                      {c.handler_first ? ` · handled by ${c.handler_first} ${c.handler_last}` : ''}
                    </p>
                    {c.resolution_note && (
                      <p className="mb-0 mt-2 rounded-lg bg-surface px-3 py-2 text-xs text-navy">
                        Resolution: {c.resolution_note}
                      </p>
                    )}
                  </div>
                </div>

                {c.status === 'open' || c.status === 'in_review' ? (
                  <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-border-soft pt-4">
                    <label className="min-w-[200px] flex-1 text-xs font-semibold text-navy">
                      Resolution note
                      <input
                        className="mt-1 min-h-10 w-full rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy outline-none focus:border-gold"
                        value={note[c.id] ?? ''}
                        onChange={(e) => setNote({ ...note, [c.id]: e.target.value })}
                        placeholder="What was done?"
                        maxLength={4000}
                      />
                    </label>
                    {c.status === 'open' && (
                      <button
                        type="button"
                        className="min-h-10 rounded-lg border border-border bg-white px-4 text-xs font-semibold text-navy hover:bg-surface disabled:opacity-50"
                        disabled={busy === c.id}
                        onClick={() => void update(c.id, 'in_review')}
                      >
                        Start review
                      </button>
                    )}
                    <button
                      type="button"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-success px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      disabled={busy === c.id || !(note[c.id] ?? '').trim()}
                      onClick={() => void update(c.id, 'resolved')}
                    >
                      <CheckCircle2 size={14} /> Resolve
                    </button>
                    <button
                      type="button"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-danger/40 bg-white px-4 text-xs font-semibold text-danger hover:bg-danger-bg disabled:opacity-50"
                      disabled={busy === c.id}
                      onClick={() => void update(c.id, 'dismissed')}
                    >
                      <XCircle size={14} /> Dismiss
                    </button>
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>

        <form className={`${PANEL} h-fit p-5`} onSubmit={file}>
          <div className="mb-3 flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-cream text-gold">
              <Send size={16} />
            </span>
            <h2 className="m-0 text-base font-semibold text-navy">Log a concern</h2>
          </div>
          <p className="mb-3 text-xs text-muted">
            For escalated walk-ins or issues staff could not close on the floor.
          </p>
          <label className="mb-2 flex flex-col gap-1 text-xs font-semibold text-navy">
            Contact name
            <input
              className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
              name="contact_name"
              required
              minLength={2}
              maxLength={160}
            />
          </label>
          <label className="mb-2 flex flex-col gap-1 text-xs font-semibold text-navy">
            Email (optional)
            <input
              className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
              name="contact_email"
              type="email"
              maxLength={254}
            />
          </label>
          <div className="mb-2 grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-navy">
              Category
              <select
                className="min-h-10 rounded-lg border border-border bg-white px-2 text-sm font-normal"
                name="category"
                defaultValue="general"
              >
                {['general', 'billing', 'service', 'room', 'dining', 'staff', 'other'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-navy">
              Priority
              <select
                className="min-h-10 rounded-lg border border-border bg-white px-2 text-sm font-normal"
                name="priority"
                defaultValue="normal"
              >
                {['low', 'normal', 'high', 'urgent'].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mb-3 flex flex-col gap-1 text-xs font-semibold text-navy">
            Details
            <textarea
              className="min-h-[100px] rounded-lg border border-border bg-white px-3 py-2 text-sm font-normal"
              name="message"
              required
              minLength={5}
              maxLength={4000}
            />
          </label>
          <button className={BTN_PRIMARY + ' w-full'} disabled={busy === 'new'}>
            {busy === 'new' ? 'Saving…' : 'Submit concern'}
          </button>
          <p className="mb-0 mt-3 flex items-center gap-1.5 text-[11px] text-muted">
            <Inbox size={12} /> Filed into the admin queue
          </p>
        </form>
      </div>
    </div>
  );
}
