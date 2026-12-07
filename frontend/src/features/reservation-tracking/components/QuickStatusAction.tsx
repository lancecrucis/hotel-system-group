import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Modal } from '../../../components/ui/common';
import { label } from '../../../utils/format';
import { actionLabels, primaryAction } from '../lib/actions';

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
  const [earlyNoteRequired, setEarlyNoteRequired] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!action) return null;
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
      const message = (err as Error).message;
      if (action === 'checked_in' && message.includes('early check-in approval note')) setEarlyNoteRequired(true);
      setError(message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        type="button"
        size="sm"
        className={className}
        disabled={busy || (action==='checked_in' && reservation.reservation_type==='hotel' && !reservation.hotel?.room_id)}
        onClick={() => {
          setError('');
          setNote('');
          setEarlyNoteRequired(false);
          setOpen(true);
        }}
      >
        {actionLabels[action] ?? label(action)}
      </Button>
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
                : action === 'checked_in'
                  ? `Check in ${reservation.contact_name} to ${reservation.hotel?.room_number ? `Room ${reservation.hotel.room_number}` : 'the assigned room'}? The room will be marked occupied.`
                  : action === 'checked_out'
                    ? `Check out ${reservation.contact_name} from ${reservation.hotel?.room_number ? `Room ${reservation.hotel.room_number}` : 'the assigned room'}? The room will move to Needs cleaning. Any unpaid balance must be settled first.`
                : `Change ${reservation.reservation_reference} to ${label(action).toLowerCase()}?`}
              The guest will see this update on their booking.
            </p>
            {(action === 'cancelled' || earlyNoteRequired) && <label className="text-sm font-semibold text-[#5a6578]">
              {earlyNoteRequired ? 'Early check-in approval note' : 'Cancellation reason'}
              <textarea
                className="mt-1.5 w-full rounded-lg border border-[#d4c4b0] bg-white px-3 py-2 text-sm text-[#1e2d4a] focus:border-[#5a6578] focus:outline-none focus:ring-2 focus:ring-[#5a6578]/15"
                name="reason"
                required
                maxLength={1000}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  action === 'checked_in'
                  ? 'Early check-in approval note (required before the configured check-in time)'
                    : 'Add a note for the guest record'
                }
              />
            </label>}
            <Button
              className="w-full"
              disabled={busy}
            >
              {busy ? 'Saving…' : actionLabels[action]}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
