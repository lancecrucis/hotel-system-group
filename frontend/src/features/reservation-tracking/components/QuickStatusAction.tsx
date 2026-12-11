import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { Reservation } from '../../../types/models';
import { ErrorBox, Modal } from '../../../components/ui/common';
import { notify } from '../../../lib/toast';
import { label, day, dateLabel } from '../../../utils/format';
import { actionLabels, primaryAction } from '../lib/actions';

export function QuickStatusAction({
  reservation,
  onDone,
  className,
  buttonLabel,
}: {
  reservation: Reservation;
  onDone: () => void;
  className?: string;
  buttonLabel?: string;
}) {
  const { user } = useAuth();
  const action = primaryAction(reservation.reservation_type, reservation.status, user!.role);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Check-in only opens on the arrival date; future bookings stay listed but can't be actioned early.
  const beforeArrival = action === 'checked_in' && reservation.reservation_type === 'hotel'
    && Boolean(reservation.hotel && reservation.hotel.check_in > day());
  if (!action) return null;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(
        `/reservations/${reservation.id}/status`,
        send('PATCH', { status: action }),
      );
      setOpen(false);
      onDone();
      notify.success('Reservation updated.');
    } catch (err) {
      const message = (err as Error).message;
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
        disabled={busy || beforeArrival || (action==='checked_in' && reservation.reservation_type==='hotel' && !reservation.hotel?.room_id) || (action==='completed' && (reservation.dining_check_status!=='paid' || Number(reservation.total_amount)>Number(reservation.paid_amount)-Number(reservation.refunded_amount)))}
        title={beforeArrival && reservation.hotel ? `Check-in opens on ${dateLabel(reservation.hotel.check_in)}.` : action==='completed' && reservation.dining_check_status!=='paid' ? 'Settle the dining check before completing the visit.' : undefined}
        onClick={() => {
          setError('');
          setOpen(true);
        }}
      >
        {buttonLabel ?? actionLabels[action] ?? label(action)}
      </Button>
      {open && (
        <Modal
          title={buttonLabel ?? actionLabels[action] ?? label(action)}
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <ErrorBox message={error} />
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <div className="rounded-lg border border-[#c8d6e6] bg-[#edf3fa] px-3.5 py-3 text-sm text-[#1e2d4a]">
              <strong className="block text-sm">{reservation.contact_name}</strong>
              <span className="mt-0.5 block text-xs text-[#5a6578]">{reservation.reservation_reference}</span>
              <p className="mb-0 mt-2 leading-relaxed">
                {action === 'confirmed'
                  ? 'Confirm this reservation? The guest will see the booking as confirmed.'
                  : action === 'checked_in'
                    ? `Check in to ${reservation.hotel?.room_number ? `Room ${reservation.hotel.room_number}` : 'the assigned room'}? The room will be marked occupied.`
                    : action === 'checked_out'
                      ? `Check out from ${reservation.hotel?.room_number ? `Room ${reservation.hotel.room_number}` : 'the assigned room'}? The room will move to Needs cleaning.`
                      : `Change this reservation to ${label(action).toLowerCase()}?`}
              </p>
            </div>
            <p className="m-0 text-xs leading-relaxed text-[#5a6578]">
              The guest will see this update on their booking.
              {action === 'checked_out' && ' Any unpaid balance must be settled before checkout.'}
            </p>
            <Button
              size="sm"
              className="w-full bg-[#1e2d4a] text-white hover:bg-[#15223a]"
              disabled={busy}
            >
              {busy ? 'Saving…' : buttonLabel ?? actionLabels[action]}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
