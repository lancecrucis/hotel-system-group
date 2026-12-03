import { useState } from 'react';
import { BedDouble, Sparkles, UserRound, CalendarClock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { Reservation, Room } from '../../../types/models';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { label } from '../../../utils/format';
import {
  housekeepingLabels,
  roomActionsFor,
  type HousekeepingStatus,
} from '../lib/actions';
import { SECTION_LABEL, BTN_PRIMARY_SM, BTN_GHOST_SM } from '../../../lib/ui';

type OccupancyFilter = 'all' | 'occupied' | 'vacant' | 'due_out';
type RoomFilterId = 'all' | 'occupied' | 'vacant' | 'due_out' | 'needs_attention' | 'cleaning' | HousekeepingStatus;

const FILTERS: Array<{ id: RoomFilterId; label: string }> = [
  { id: 'all', label: 'All rooms' },
  { id: 'occupied', label: 'Occupied' },
  { id: 'vacant', label: 'Vacant' },
  { id: 'due_out', label: 'Due out' },
  { id: 'needs_attention', label: 'Need cleaning' },
  { id: 'cleaning', label: 'Cleaning now' },
  { id: 'clean', label: 'Clean' },
  { id: 'inspected', label: 'Inspected' },
  { id: 'out_of_order', label: 'Out of order' },
];

const ATTENTION: HousekeepingStatus[] = ['dirty', 'cleaning', 'out_of_order'];

function hkTone(status: string) {
  if (status === 'inspected' || status === 'clean') return 'border-success/35 bg-success-bg text-success';
  if (status === 'out_of_order') return 'border-danger/40 bg-danger-bg text-danger';
  if (status === 'cleaning') return 'border-gold/40 bg-gold/10 text-navy';
  return 'border-gold/50 bg-[#fff7eb] text-[#8b3b24]';
}

function occupancyTone(kind: OccupancyFilter) {
  if (kind === 'occupied') return 'border-success/35 bg-success-bg text-success';
  if (kind === 'due_out') return 'border-gold/40 bg-gold/10 text-navy';
  return 'border-border bg-cream text-muted';
}

type StayByRoom = Map<string, { id: string; guest: string; check_out: string; status: string }>;

/**
 * Hotel staff rooms board: occupancy + housekeeping with one-tap actions.
 * Room actions live in lib/actions.ts (`roomActions`).
 */
export function RoomsBoard({ onChanged, highlight = false }: { onChanged?: () => void; highlight?: boolean }) {
  const rooms = useQuery<{ rooms: Room[] }>('/hotel/rooms?include_unavailable=true&guests=1', 20000);
  const stays = useQuery<{ reservations: Reservation[] }>('/reservations', 20000);
  const [filter, setFilter] = useState<RoomFilterId>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const stayByRoom: StayByRoom = new Map();
  for (const r of stays.data?.reservations ?? []) {
    if (r.reservation_type !== 'hotel' || !r.hotel) continue;
    if (r.status !== 'checked_in') continue;
    const key = r.hotel.room_number;
    stayByRoom.set(key, {
      id: r.id,
      guest: r.contact_name,
      check_out: r.hotel.check_out,
      status: r.status,
    });
  }

  const list = rooms.data?.rooms ?? [];
  const occupancyOf = (room: Room): OccupancyFilter => {
    const stay = stayByRoom.get(room.room_number);
    if (stay && stay.check_out <= today) return 'due_out';
    if (stay) return 'occupied';
    return 'vacant';
  };

  const filtered = list.filter((room) => {
    const hk = room.housekeeping_status as HousekeepingStatus;
    const occ = occupancyOf(room);
    if (filter === 'all') return true;
    if (filter === 'needs_attention') return ATTENTION.includes(hk);
    if (filter === 'occupied' || filter === 'vacant' || filter === 'due_out') return occ === filter;
    if (filter === 'cleaning') return hk === 'cleaning' || hk === 'dirty';
    return hk === filter;
  });

  const attentionCount = list.filter((room) => ATTENTION.includes(room.housekeeping_status as HousekeepingStatus)).length;
  const occupiedCount = list.filter((room) => occupancyOf(room) !== 'vacant').length;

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
          <p className={SECTION_LABEL}>Housekeeping</p>
          <h2 id="rooms-board-heading" className="mb-0 mt-2 text-xl font-semibold tracking-[-0.025em] text-navy">
            Rooms & cleaning
            <span className="ml-2 text-sm font-normal text-muted">({list.length})</span>
          </h2>
          <p className="mb-0 mt-1 text-sm text-muted">
            {occupiedCount} occupied · {attentionCount} need cleaning
            {highlight ? ' — showing cleaning queue first' : ''}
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
                  ? 'border-gold bg-gold text-white'
                  : 'border-border bg-white text-muted hover:border-gold/50 hover:text-navy'
              }`}
              onClick={() => setFilter(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <ErrorBox message={rooms.error || stays.error || error} />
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
            const hk = room.housekeeping_status as HousekeepingStatus;
            const occ = occupancyOf(room);
            const stay = stayByRoom.get(room.room_number);
            const actions = roomActionsFor(hk);
            return (
              <article
                key={room.id}
                className="flex flex-col rounded-2xl border border-border-soft bg-white p-4 shadow-[0_10px_28px_rgba(30,45,74,.06)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-10 w-10 place-items-center rounded-lg bg-cream text-navy">
                      <BedDouble size={16} aria-hidden="true" />
                    </span>
                    <div>
                      <strong className="block text-sm text-navy">Room {room.room_number}</strong>
                      <small className="text-muted">
                        {room.room_type} · {room.capacity} guests
                      </small>
                    </div>
                  </div>
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${occupancyTone(occ)}`}>
                    {occ === 'occupied' ? 'Occupied' : occ === 'due_out' ? 'Due out' : 'Vacant'}
                  </span>
                </div>

                {stay ? (
                  <Link
                    to={`/reservations/${stay.id}`}
                    className="mt-3 flex items-center gap-2 rounded-lg border border-border-soft bg-cream px-3 py-2 text-xs text-navy no-underline hover:border-gold/40"
                  >
                    <UserRound size={13} aria-hidden="true" />
                    <span className="truncate font-semibold">{stay.guest}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-1 text-muted">
                      <CalendarClock size={12} aria-hidden="true" />
                      out {stay.check_out.slice(5)}
                    </span>
                  </Link>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${hkTone(hk)}`}>
                    {label(hk)}
                  </span>
                  {room.housekeeping_notes && (
                    <span className="max-w-full truncate rounded border border-border-soft bg-white px-2 py-0.5 text-[11px] text-muted" title={room.housekeeping_notes}>
                      {room.housekeeping_notes}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-2 border-t border-border-soft pt-3">
                  {actions.length === 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                      <Sparkles size={13} aria-hidden="true" />
                      Ready — no housekeeping steps
                    </span>
                  ) : (
                    actions.map((action) => (
                      <button
                        key={action.key}
                        type="button"
                        disabled={busyId === room.id}
                        className={`inline-flex min-h-8 items-center rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                          action.tone === 'danger'
                            ? 'border border-danger bg-white text-danger hover:bg-danger-bg'
                            : action.tone === 'quiet'
                              ? `${BTN_GHOST_SM} min-h-8 px-2.5 py-1.5 text-[11px]`
                              : `${BTN_PRIMARY_SM} min-h-8 px-2.5 py-1.5 text-[11px]`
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
