import { useState } from 'react';
import { BedDouble, Sparkles } from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Room } from '../../../types/models';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { label } from '../../../utils/format';
import {
  housekeepingLabels,
  roomActionsFor,
  type HousekeepingStatus,
} from '../lib/actions';

type HousekeepingFilter = 'all' | 'needs_attention' | HousekeepingStatus;

const FILTERS: Array<{ id: HousekeepingFilter; label: string }> = [
  { id: 'all', label: 'All rooms' },
  { id: 'needs_attention', label: 'Needs attention' },
  { id: 'dirty', label: 'Dirty' },
  { id: 'cleaning', label: 'Cleaning' },
  { id: 'clean', label: 'Clean' },
  { id: 'inspected', label: 'Inspected' },
  { id: 'out_of_order', label: 'Out of order' },
];

const ATTENTION: HousekeepingStatus[] = ['dirty', 'cleaning', 'out_of_order'];

function statusTone(status: string) {
  if (status === 'inspected' || status === 'clean') return 'border-[#1f7a4d]/35 bg-[#e8f6ee] text-[#1f7a4d]';
  if (status === 'out_of_order') return 'border-danger/40 bg-danger-bg text-danger';
  if (status === 'cleaning') return 'border-[#b08d57]/40 bg-[#f8f1e4] text-[#7a5a2e]';
  return 'border-[#b08d57]/50 bg-[#fff7eb] text-[#8b3b24]';
}

/**
 * Hotel staff rooms board: occupancy + housekeeping with one-tap actions.
 * Action list lives in lib/actions.ts (`roomActions`) so the desk workflow is easy to adjust.
 */
export function RoomsBoard({ onChanged }: { onChanged?: () => void }) {
  const rooms = useQuery<{ rooms: Room[] }>('/hotel/rooms?include_unavailable=true&guests=1', 20000);
  const [filter, setFilter] = useState<HousekeepingFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const list = rooms.data?.rooms ?? [];
  const filtered = list.filter((room) => {
    const status = room.housekeeping_status as HousekeepingStatus;
    if (filter === 'all') return true;
    if (filter === 'needs_attention') return ATTENTION.includes(status);
    return status === filter;
  });
  const attentionCount = list.filter((room) => ATTENTION.includes(room.housekeeping_status as HousekeepingStatus)).length;

  async function setHousekeeping(room: Room, next: HousekeepingStatus) {
    setBusyId(room.id);
    setError('');
    setMessage('');
    try {
      await api(`/hotel/rooms/${room.id}/housekeeping`, send('PATCH', { housekeeping_status: next, housekeeping_notes: '' }));
      setMessage(`Room ${room.room_number} → ${housekeepingLabels[next]}.`);
      rooms.reload();
      onChanged?.();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section id="rooms" aria-labelledby="rooms-board-heading" className="scroll-mt-32">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-sm font-medium text-[#5a6578]">Front desk</p>
          <h2 id="rooms-board-heading" className="m-0 !font-sans text-xl !font-semibold tracking-[-.025em] text-[#1e2d4a]">
            Rooms & housekeeping
            <span className="ml-2 text-sm font-normal text-[#5a6578]">({list.length})</span>
          </h2>
          <p className="mb-0 mt-1 text-sm text-[#5a6578]">
            {attentionCount > 0
              ? `${attentionCount} room${attentionCount === 1 ? '' : 's'} need attention before the next arrival.`
              : 'All rooms are ready or offline intentionally.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Filter rooms">
          {FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={filter === option.id}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                filter === option.id
                  ? 'border-[#1f7a4d] bg-[#1f7a4d] text-white'
                  : 'border-[#d4c4b0] bg-white text-[#5a6578] hover:border-[#1f7a4d]/40'
              }`}
              onClick={() => setFilter(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <ErrorBox message={rooms.error || error} />
      {message && (
        <p className="mb-4 rounded-lg border border-success/30 bg-success-bg px-4 py-2.5 text-sm text-success" role="status">
          {message}
        </p>
      )}

      {rooms.loading && !rooms.data ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <Empty title="No rooms match this filter" />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((room) => {
            const status = room.housekeeping_status as HousekeepingStatus;
            const actions = roomActionsFor(status);
            return (
              <article
                key={room.id}
                className="flex flex-col rounded-xl border border-[#e4dfd7] bg-white p-4 shadow-[0_8px_24px_rgba(84,34,14,.055)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#f4f1ec] text-[#1e2d4a]">
                      <BedDouble size={16} aria-hidden="true" />
                    </span>
                    <div>
                      <strong className="block text-sm text-[#1e2d4a]">Room {room.room_number}</strong>
                      <small className="text-xs text-[#5a6578]">
                        {room.room_type} · {room.capacity} guests
                      </small>
                    </div>
                  </div>
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${statusTone(status)}`}>
                    {label(status)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-[#5a6578]">
                  <span className="rounded border border-[#e4dfd7] bg-white px-2 py-0.5">
                    {room.status === 'available' ? 'Available' : label(room.status)}
                  </span>
                  {room.housekeeping_notes && (
                    <span className="max-w-full truncate rounded border border-[#e4dfd7] bg-white px-2 py-0.5" title={room.housekeeping_notes}>
                      {room.housekeeping_notes}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-2 border-t border-[#e8edf5] pt-3">
                  {actions.length === 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#5a6578]">
                      <Sparkles size={13} aria-hidden="true" />
                      No further housekeeping steps
                    </span>
                  ) : (
                    actions.map((action) => (
                      <button
                        key={action.key}
                        type="button"
                        disabled={busyId === room.id}
                        className={`inline-flex min-h-8 items-center rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                          action.tone === 'danger'
                            ? 'border border-[#b54724] bg-white text-[#782c18] hover:bg-[#fff0e7]'
                            : action.tone === 'quiet'
                              ? 'border border-[#d4c4b0] bg-white text-[#1e2d4a] hover:bg-[#f4f1ec]'
                              : 'border border-[#1f7a4d] bg-[#1f7a4d] text-white hover:bg-[#18633e]'
                        }`}
                        title={action.description}
                        onClick={() => void setHousekeeping(room, action.next)}
                      >
                        {busyId === room.id ? 'Saving…' : action.label}
                      </button>
                    ))
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
