import { Link } from 'react-router-dom';
import type { Reservation } from '../../../types/models';
import { Badge, Empty } from '../../../components/ui/common';
import { dateLabel, money } from '../../../utils/format';
import { QuickStatusAction } from './QuickStatusAction';
export function ReservationTable({
  reservations,
  onDone,
}: {
  reservations: Reservation[];
  onDone?: () => void;
}) {
  if (!reservations.length) return <Empty title="No reservations" />;
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse bg-[#faf9f7] text-left text-xs">
        <thead>
          <tr>
            <th className="whitespace-nowrap bg-[#f4f1ec] px-5 py-4 text-xs font-semibold text-[#1e2d4a]">Reference / guest</th>
            <th className="whitespace-nowrap bg-[#f4f1ec] px-5 py-4 text-xs font-semibold text-[#1e2d4a]">Reservation</th>
            <th className="whitespace-nowrap bg-[#f4f1ec] px-5 py-4 text-xs font-semibold text-[#1e2d4a]">Schedule</th>
            <th className="whitespace-nowrap bg-[#f4f1ec] px-5 py-4 text-xs font-semibold text-[#1e2d4a]">Status</th>
            <th className="whitespace-nowrap bg-[#f4f1ec] px-5 py-4 text-xs font-semibold text-[#1e2d4a]">Total</th>
            <th className="whitespace-nowrap bg-[#f4f1ec] px-5 py-4 text-xs font-semibold text-[#1e2d4a]">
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
                {r.hotel ? `Room ${r.hotel.room_number}` : 'Restaurant'}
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
              </td>
              <td className="align-top px-5 py-4 font-semibold text-[#1e2d4a]">{r.reservation_type === 'hotel' ? money(r.total_amount) : 'Dining'}</td>
              <td className="align-top px-5 py-4 text-right">
                <span className="flex flex-wrap items-center justify-end gap-2">
                  {onDone && <QuickStatusAction reservation={r} onDone={onDone} />}
                  <Link className="inline-flex min-h-9 items-center justify-center rounded-lg border border-[#d4c4b0] bg-[#ffffff] px-3 py-2 text-xs font-semibold text-[#1e2d4a] transition-colors hover:border-[#5a6578] hover:bg-[#f4f1ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57]" to={`/reservations/${r.id}`}>
                    View
                  </Link>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
