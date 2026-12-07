import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { Reservation } from '../../../types/models';
import { Badge, Empty } from '../../../components/ui/common';
import { dateLabel, money } from '../../../utils/format';
import { QuickStatusAction } from './QuickStatusAction';
export function ReservationTable({
  reservations,
  onDone,
  alignOperations = false,
  checkoutTime,
  now,
}: {
  reservations: Reservation[];
  onDone?: () => void;
  alignOperations?: boolean;
  checkoutTime?: string;
  now?: number;
}) {
  if (!reservations.length) return <Empty title="No reservations" />;
  return (
    <div className="w-full overflow-x-auto">
      <table className={`${alignOperations ? 'min-w-[1060px] table-fixed' : 'min-w-[760px]'} w-full border-collapse bg-white text-left text-xs`}>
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
            {['Reference / guest', 'Reservation', 'Schedule', 'Status', 'Total'].map((heading) => (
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
                <Link className="font-semibold tracking-[.3px] text-[#9d421c]" to={`/reservations/${r.id}`}>
                  {r.reservation_reference}
                </Link>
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
                {checkoutTime && now && r.hotel && (() => {
                  const remaining = new Date(`${r.hotel.check_out}T${checkoutTime.slice(0, 8).padEnd(8, '0')}+08:00`).getTime() - now;
                  const hours = Math.floor(remaining / 3_600_000);
                  const minutes = Math.ceil((remaining % 3_600_000) / 60_000);
                  return <small className={`mt-1 block text-xs font-semibold tabular-nums ${remaining <= 0 ? 'text-danger' : 'text-navy'}`}>
                    {remaining <= 0 ? `Overdue · ${Math.ceil(-remaining / 3_600_000)}h past checkout` : hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h left` : `${hours}h ${minutes}m left`}
                  </small>;
                })()}
              </td>
              <td className="align-top px-5 py-4">
                <Badge status={r.status} />
              </td>
              <td className="align-top px-5 py-4 font-semibold text-[#1e2d4a]">{r.reservation_type === 'hotel' ? money(r.total_amount) : 'Dining'}</td>
              <td className="align-top px-5 py-4 text-right">
                <span className={`flex items-center justify-end gap-2 ${alignOperations ? 'whitespace-nowrap' : 'flex-wrap'}`}>
                  {onDone && !(checkoutTime && now && r.hotel && r.status==='checked_in' && new Date(`${r.hotel.check_out}T${checkoutTime.slice(0,8).padEnd(8,'0')}+08:00`).getTime()<now) && <QuickStatusAction reservation={r} onDone={onDone} />}
                  <Button asChild size="sm" variant="outline"><Link to={`/reservations/${r.id}`}>View</Link></Button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
