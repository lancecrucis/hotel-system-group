import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { Reservation } from '../../../types/models';
import { Badge } from '../../../components/ui/common';
import { dateLabel, money, paymentState, paymentStateLabel } from '../../../utils/format';
import { QuickStatusAction } from './QuickStatusAction';
import { HoldCountdown, ReservationQuickPanel } from './FrontDeskActions';

/** Same payment colors as the staff reservation table. */
const paymentTone: Record<string, string> = {
  paid: 'border-success/35 bg-success-bg text-success',
  partial: 'border-gold/40 bg-gold/10 text-navy',
  unpaid: 'border-gold/40 bg-gold/10 text-navy',
  refunded: 'border-border bg-cream text-navy',
  none: 'border-border bg-white text-muted',
};

/** Where the reservation stands operationally, in desk words (status values are unchanged). */
const operationalLabel: Record<string, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  checked_out: 'Checked out',
  arrived: 'Arrived · waiting for table',
  seated: 'Seated',
  completed: 'Completed',
  cancelled: 'Cancelled',
  expired: 'Expired',
  no_show: 'No-show',
};

const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const timeLabel = (value?: string | null) => (value ? clock.format(new Date(`1970-01-01T${value.slice(0, 5)}:00Z`)) : '');
const cell = 'align-top px-4 py-4 text-[#1e2d4a]';
const sub = 'mt-1 block text-xs text-[#5a6578]';

function TypeTag({ type }: { type: Reservation['reservation_type'] }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-white px-2 py-[3px] text-[10px] font-semibold text-navy">
      <span className={`h-2 w-2 rounded-full ${type === 'hotel' ? 'bg-navy' : 'bg-gold'}`} aria-hidden="true" />
      {type === 'hotel' ? 'Hotel' : 'Restaurant'}
    </span>
  );
}

/**
 * Reservation ledger rows for staff and admin: type, room or table, arrival, party size,
 * payment and operational status. Actions reuse the desks' own status buttons and panels.
 */
export function ReservationLedger({ reservations, onDone, showType = true }: {
  reservations: Reservation[];
  onDone: () => void;
  /** Show the Hotel / Restaurant tag in its own column (when both types are listed). */
  showType?: boolean;
}) {
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const headings = [...(showType ? ['Type'] : []), 'Reference / guest', 'Room / table', 'Arrival', 'Party', 'Status', 'Payment', 'Total'];

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[1080px] border-collapse bg-white text-left text-xs">
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col" className="whitespace-nowrap border-b border-[#e8edf5] bg-[#faf9f7] px-4 py-4 text-xs font-semibold text-[#1e2d4a]">{heading}</th>
            ))}
            <th scope="col" className="border-b border-[#e8edf5] bg-[#faf9f7] px-4 py-4"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {reservations.map((r) => {
            const hotel = r.reservation_type === 'hotel' ? r.hotel : null;
            const dining = r.reservation_type === 'restaurant' ? r.restaurant : null;
            // A dining visit has no bill until staff open the dining check.
            const noCheck = Boolean(dining) && !r.dining_check_status;
            const state = noCheck ? 'none' : paymentState(r);
            const due = Math.max(0, Number(r.total_amount) - Number(r.paid_amount) + Number(r.refunded_amount));
            const party = hotel?.guest_count ?? dining?.guest_count ?? 0;
            return (
              <tr key={r.id} className="border-b border-[#e8edf5] last:border-b-0">
                {showType && <td className={cell}><TypeTag type={r.reservation_type} /></td>}
                <td className={cell}>
                  <Link to={`/reservations/${r.id}`} className="font-semibold tracking-[.3px] text-[#9d421c] underline-offset-2 hover:underline">{r.reservation_reference}</Link>
                  <small className={sub}>{r.contact_name}</small>
                  {!showType && <span className="mt-1.5 block"><TypeTag type={r.reservation_type} /></span>}
                </td>
                <td className={cell}>
                  {hotel ? (hotel.room_number ? `Room ${hotel.room_number}` : 'Room not assigned')
                    : dining?.table_name ? dining.table_name : 'Table not assigned'}
                  <small className={sub}>{hotel ? hotel.room_type : dining?.location_category ? dining.location_category.replaceAll('_', ' ') : 'Dining'}</small>
                </td>
                <td className={cell}>
                  {hotel ? dateLabel(hotel.check_in) : dining ? dateLabel(dining.reservation_date) : '—'}
                  <small className={sub}>
                    {hotel
                      ? `${hotel.arrival_time ? `From ${timeLabel(hotel.arrival_time)} · ` : ''}until ${dateLabel(hotel.check_out)}`
                      : dining ? `${timeLabel(dining.start_time)}–${timeLabel(dining.end_time)}` : ''}
                  </small>
                </td>
                <td className={`${cell} whitespace-nowrap`}>{party} guest{party === 1 ? '' : 's'}</td>
                <td className={cell}>
                  <Badge status={r.status} text={operationalLabel[r.status]} />
                  {r.status === 'pending' && hotel && r.hold_expires_at && <HoldCountdown expiresAt={r.hold_expires_at} onExpired={onDone} />}
                </td>
                <td className={cell}>
                  <span className={`inline-flex whitespace-nowrap rounded-md border px-2.5 py-[5px] text-[10px] font-semibold leading-[1.3] ${paymentTone[state]}`}>
                    {state === 'none' ? 'No check yet' : paymentStateLabel[state]}
                  </span>
                  {(state === 'partial' || state === 'unpaid') && due > 0 && <small className={sub}>{money(due)} due</small>}
                </td>
                <td className={`${cell} whitespace-nowrap font-semibold`}>{noCheck ? '—' : money(r.total_amount)}</td>
                <td className="align-top px-4 py-4 text-right">
                  <span className="flex flex-wrap items-center justify-end gap-2">
                    <QuickStatusAction reservation={r} onDone={onDone} />
                    {hotel
                      ? <Button type="button" size="sm" variant="outline" onClick={() => setDetailsId(r.id)}>Details</Button>
                      : <Button asChild size="sm" variant="outline"><Link to={`/reservations/${r.id}`}>Details</Link></Button>}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {detailsId && <ReservationQuickPanel reservationId={detailsId} onClose={() => setDetailsId(null)} onChanged={onDone} />}
    </div>
  );
}
