import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Modal } from '../../../components/ui/common';
import { label } from '../../../utils/format';
import { actionLabels, notificationPreview, primaryAction } from '../lib/actions';
import { NotificationPreview } from './NotificationPreview';

export function QuickStatusAction({
  reservation,
  onDone,
  className,
}: {
  reservation: Reservation;
  onDone: () => void;
  className?: string;
}) {
  const { user } = useAuth();
  const action = primaryAction(reservation.reservation_type, reservation.status, user!.role);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!action) return null;
  const preview = notificationPreview(reservation.reservation_reference, action, note);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(
        `/reservations/${reservation.id}/status`,
        send('PATCH', { status: action, reason: note }),
      );
      setOpen(false);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={
          className ??
          'inline-flex min-h-9 items-center justify-center rounded-lg border border-[#1f7a4d] bg-[#1f7a4d] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#18633e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57] disabled:cursor-not-allowed disabled:opacity-50'
        }
        disabled={busy}
        onClick={() => {
          setError('');
          setNote('');
          setOpen(true);
        }}
      >
        {actionLabels[action] ?? label(action)}
      </button>
      {open && (
        <Modal
          title={actionLabels[action] ?? label(action)}
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <ErrorBox message={error} />
          <form className="flex flex-col gap-[18px]" onSubmit={submit}>
            <p className="text-sm leading-relaxed text-[#5a6578]">
              {action === 'confirmed'
                ? `Confirm ${reservation.reservation_reference} for ${reservation.contact_name}?`
                : `Change ${reservation.reservation_reference} to ${label(action).toLowerCase()}?`}
            </p>
            <NotificationPreview title={preview.title} message={preview.message} />
            <label className="text-sm font-semibold text-[#5a6578]">
              {action === 'cancelled' ? 'Cancellation reason' : 'Note (optional)'}
              <textarea
                className="mt-1.5 w-full rounded-lg border border-[#d4c4b0] bg-white px-3 py-2 text-sm text-[#1e2d4a] focus:border-[#5a6578] focus:outline-none focus:ring-2 focus:ring-[#5a6578]/15"
                name="reason"
                required={action === 'cancelled'}
                maxLength={1000}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  action === 'checked_in'
                    ? 'Early check-in approval note (required before 3:00 PM)'
                    : 'Add a note for the guest record'
                }
              />
            </label>
            <button
              className="w-full rounded-lg border border-[#1f7a4d] bg-[#1f7a4d] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#18633e] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={busy}
            >
              {busy ? 'Saving…' : actionLabels[action]}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
