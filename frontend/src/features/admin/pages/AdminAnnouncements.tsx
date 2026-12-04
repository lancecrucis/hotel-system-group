import { useState } from 'react';
import type { FormEvent } from 'react';
import { Megaphone, Pin, Plus, Trash2 } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import { ErrorBox, Success, Loading, Empty } from '../../../components/ui/common';
import { SECTION_LABEL, BTN_PRIMARY, PANEL } from '../../../lib/ui';

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  audience: 'staff' | 'admin' | 'all';
  pinned: boolean;
  created_at: string;
  first_name: string;
  last_name: string;
}

export function AdminAnnouncements() {
  const query = useQuery<{ announcements: AnnouncementRow[] }>('/admin/announcements');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: '', body: '', audience: 'staff' as 'staff' | 'admin' | 'all', pinned: false });

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/admin/announcements', send('POST', form));
      setMessage('Announcement published.');
      setForm({ title: '', body: '', audience: 'staff', pinned: false });
      query.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function togglePin(row: AnnouncementRow) {
    setError('');
    try {
      await api(`/admin/announcements/${row.id}`, send('PATCH', { pinned: !row.pinned }));
      query.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(id: string) {
    if (!confirm('Delete this announcement?')) return;
    setError('');
    try {
      await api(`/admin/announcements/${id}`, { method: 'DELETE' });
      query.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const list = query.data?.announcements ?? [];

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>Communication</p>
        <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
          Announcements
        </h1>
        <p className="m-0 max-w-[560px] text-sm text-muted">
          Internal notices for staff desks — policy reminders, shifts, and coordination. Separate
          from guest booking notifications.
        </p>
      </header>

      <ErrorBox message={query.error || error} />
      <Success message={message} />

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <form className={`${PANEL} p-5`} onSubmit={create}>
          <div className="mb-4 flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-cream text-gold">
              <Plus size={16} />
            </span>
            <h2 className="m-0 text-base font-semibold text-navy">New announcement</h2>
          </div>
          <label className="mb-3 flex flex-col gap-1.5 text-xs font-semibold text-navy">
            Title
            <input
              className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy outline-none focus:border-gold focus:ring-2 focus:ring-gold/20"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
              minLength={3}
              maxLength={160}
              placeholder="Front desk shift note"
            />
          </label>
          <label className="mb-3 flex flex-col gap-1.5 text-xs font-semibold text-navy">
            Message
            <textarea
              className="min-h-[120px] rounded-lg border border-border bg-white px-3 py-2 text-sm font-normal text-navy outline-none focus:border-gold focus:ring-2 focus:ring-gold/20"
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              required
              minLength={3}
              maxLength={4000}
              placeholder="What should the team know?"
            />
          </label>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
              Audience
              <select
                className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal text-navy"
                value={form.audience}
                onChange={(e) =>
                  setForm({ ...form, audience: e.target.value as typeof form.audience })
                }
              >
                <option value="staff">All staff</option>
                <option value="admin">Admins only</option>
                <option value="all">Everyone signed in</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
              Pin
              <span className="flex min-h-10 items-center gap-2 rounded-lg border border-border bg-white px-3 text-sm font-normal">
                <input
                  type="checkbox"
                  checked={form.pinned}
                  onChange={(e) => setForm({ ...form, pinned: e.target.checked })}
                  className="h-4 w-4 accent-[#b08d57]"
                />
                Keep at top
              </span>
            </label>
          </div>
          <button className={BTN_PRIMARY + ' w-full'} disabled={busy}>
            <Megaphone size={15} />
            {busy ? 'Publishing…' : 'Publish'}
          </button>
        </form>

        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <p className={SECTION_LABEL}>Feed</p>
              <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Published</h2>
            </div>
            <span className="text-xs text-muted">{list.length} total</span>
          </div>
          {query.loading && !query.data ? (
            <div className={PANEL + ' px-5 py-6'}>
              <Loading />
            </div>
          ) : list.length === 0 ? (
            <div className={PANEL + ' px-5 py-8'}>
              <Empty title="No announcements yet" />
            </div>
          ) : (
            <ul className="m-0 list-none space-y-3 p-0">
              {list.map((row) => (
                <li key={row.id} className={PANEL + ' p-5'}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 flex flex-wrap items-center gap-2 text-base font-semibold text-navy">
                        {row.pinned && (
                          <span className="rounded-full bg-gold/10 px-2 py-0.5 text-[10px] font-bold uppercase text-gold">
                            Pinned
                          </span>
                        )}
                        {row.title}
                      </p>
                      <p className="mb-0 mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted">
                        {row.body}
                      </p>
                      <p className="mb-0 mt-2 text-[11px] text-muted">
                        {row.first_name} {row.last_name} ·{' '}
                        {new Date(row.created_at).toLocaleString()} · {row.audience}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        className="grid h-9 w-9 place-items-center rounded-lg border border-border bg-white text-navy hover:bg-surface"
                        title={row.pinned ? 'Unpin' : 'Pin'}
                        onClick={() => void togglePin(row)}
                      >
                        <Pin size={15} className={row.pinned ? 'fill-gold text-gold' : ''} />
                      </button>
                      <button
                        type="button"
                        className="grid h-9 w-9 place-items-center rounded-lg border border-border bg-white text-danger hover:bg-danger-bg"
                        title="Delete"
                        onClick={() => void remove(row.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
