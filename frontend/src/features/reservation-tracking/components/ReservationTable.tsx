import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Reservation } from '../../../types/models';
import { Badge, Empty } from '../../../components/ui/common';
import { dateLabel, money, paymentState, paymentStateLabel } from '../../../utils/format';
import { QuickStatusAction } from './QuickStatusAction';
import { HoldCountdown, ReservationQuickPanel } from './FrontDeskActions';

const paymentTone: Record<string, string> = {
  paid: 'border-success/35 bg-success-bg text-success',
  partial: 'border-gold/40 bg-gold/10 text-navy',
  unpaid: 'border-gold/40 bg-gold/10 text-navy',
  refunded: 'border-border bg-cream text-navy',
};

export function ReservationTable({
  reservations,
  onDone,
  alignOperations = false,
  showPayment = false,
}: {
  reservations: Reservation[];
  onDone?: () => void;
  alignOperations?: boolean;
  /** Adds a payment-status column (staff ledgers). */
  showPayment?: boolean;
}) {
  const [detailsId, setDetailsId] = useState<string | null>(null);
  if (!reservations.length) return <Empty title="No reservations" />;
  const headings = ['Reference / guest', 'Reservation', 'Schedule', 'Status', ...(showPayment ? ['Payment'] : []), 'Total'];
  return (
    <div className="w-full overflow-x-auto">
      <table className={`${alignOperations ? 'min-w-[1060px] table-fixed' : showPayment ? 'min-w-[900px]' : 'min-w-[760px]'} w-full border-collapse bg-white text-left text-xs`}>
        {alignOperations && <colgroup>
          <col className="w-[18%]" />
          <col className="w-[16%]" />
          <col className="w-[19%]" />
          <col className="w-[11%]" />
          <col className="w-[11%]" />
          <col className="w-[25%]" />
        </colgroup>}
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} className="whitespace-nowrap border-b border-[#e8edf5] bg-[#faf9f7] px-5 py-4 text-xs font-semibold text-[#1e2d4a]">{heading}</th>
            ))}
            <th className="whitespace-nowrap border-b border-[#e8edf5] bg-[#faf9f7] px-5 py-4 text-xs font-semibold text-[#1e2d4a]">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {reservations.map((r) => (
            <tr key={r.id} className="border-b border-[#e8edf5] last:border-b-0">
              <td className="align-top px-5 py-4 text-[#1e2d4a]">
                <button type="button" className="text-left font-semibold tracking-[.3px] text-[#9d421c] underline-offset-2 hover:underline" onClick={() => setDetailsId(r.id)}>
                  {r.reservation_reference}
                </button>
                <small className="mt-1 block text-xs text-[#5a6578]">{r.contact_name}</small>
              </td>
              <td className="align-top px-5 py-4 text-[#1e2d4a]">
                {r.hotel ? (r.hotel.room_number ? `Room ${r.hotel.room_number}` : 'Room not assigned') : 'Restaurant'}
                <small className="mt-1 block text-xs text-[#5a6578]">{r.hotel?.room_type ?? `${r.restaurant?.guest_count} guests`}</small>
              </td>
              <td className="align-top px-5 py-4 text-[#1e2d4a]">
                {dateLabel(r.hotel?.check_in ?? r.restaurant!.reservation_date)}
                <small className="mt-1 block text-xs text-[#5a6578]">
                  {r.hotel
                    ? `to ${dateLabel(r.hotel.check_out)}`
                    : `${r.restaurant!.start_time.slice(0, 5)}–${r.restaurant!.end_time.slice(0, 5)}`}
                </small>
              </td>
              <td className="align-top px-5 py-4">
                <Badge status={r.status} />
                {r.status === 'pending' && r.reservation_type === 'hotel' && r.hold_expires_at && <HoldCountdown expiresAt={r.hold_expires_at} onExpired={onDone} />}
              </td>
              {showPayment && (
                <td className="align-top px-5 py-4">
                  <span className={`inline-flex whitespace-nowrap rounded-md border px-2.5 py-[5px] text-[10px] font-semibold leading-[1.3] ${paymentTone[paymentState(r)]}`}>
                    {paymentStateLabel[paymentState(r)]}
                  </span>
                  {['partial', 'unpaid'].includes(paymentState(r)) && (
                    <small className="mt-1 block text-xs text-[#5a6578]">
                      {money(Math.max(0, Number(r.total_amount) - Number(r.paid_amount) + Number(r.refunded_amount)))} due
                    </small>
                  )}
                </td>
              )}
              <td className="align-top px-5 py-4 font-semibold text-[#1e2d4a]">{r.reservation_type === 'hotel' ? money(r.total_amount) : 'Dining'}</td>
              <td className="align-top px-5 py-4 text-right">
                <span className={`flex items-center justify-end gap-2 ${alignOperations ? 'whitespace-nowrap' : 'flex-wrap'}`}>
                  {onDone && <QuickStatusAction reservation={r} onDone={onDone} />}
                  <Button type="button" size="sm" variant="outline" onClick={() => setDetailsId(r.id)}>Details</Button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {detailsId && <ReservationQuickPanel reservationId={detailsId} onClose={() => setDetailsId(null)} onChanged={onDone} />}
    </div>
  );
}
