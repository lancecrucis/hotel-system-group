import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { HotelOperations, Reservation } from '../../../types/models';
import { Loading } from '../../../components/ui/common';
import { api, send } from '../../../services/client';
import { notify } from '../../../lib/toast';
import { dateLabel, paymentState, paymentStateLabel, timestamp } from '../../../utils/format';
import { PANEL } from '../../../lib/ui';
import {
  AddChargeDialog,
  CheckInDialog,
  CheckOutDialog,
  HoldCountdown,
  ReportMaintenanceDialog,
  ReservationQuickPanel,
  timeLabel,
} from './FrontDeskActions';

type Dialog = { type: 'check_in' | 'check_out' | 'charge' | 'manage' | 'details'; reservation: Reservation } | null;

type CleaningRoom = HotelOperations['needs_cleaning'][number];

const paymentTone: Record<string, string> = {
  paid: 'border-success/35 bg-success-bg text-success',
  partial: 'border-gold/40 bg-gold/10 text-navy',
  unpaid: 'border-gold/40 bg-gold/10 text-navy',
  refunded: 'border-border bg-cream text-muted',
};

const housekeepingLabel: Record<string, string> = {
  dirty: 'Waiting for cleaning',
  cleaning: 'Cleaning in progress',
  clean: 'Ready for inspection',
  inspected: 'Inspected',
  out_of_order: 'Out of order',
};

const rowName =
  'min-w-0 truncate text-left text-sm font-semibold text-navy underline-offset-2 hover:text-gold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-soft disabled:cursor-default disabled:hover:text-navy disabled:hover:no-underline';

function PaymentTag({ reservation }: { reservation: Reservation }) {
  const state = paymentState(reservation);
  return (
    <span className={`inline-flex shrink-0 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-[1.3] ${paymentTone[state]}`}>
      {paymentStateLabel[state]}
    </span>
  );
}

function Column({ title, count, empty, children }: { title: string; count: number; empty: string; children: ReactNode }) {
  return (
    <section className={`${PANEL} flex min-w-0 flex-col`} aria-label={title}>
      <header className="flex items-center justify-between gap-2 border-b border-border-soft px-3.5 py-3">
        <h2 className="m-0 truncate text-sm font-semibold text-navy">{title}</h2>
        <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-cream px-1.5 text-[11px] font-bold tabular-nums text-gold" aria-label={`${count} items`}>
          {count}
        </span>
      </header>
      <div className="max-h-[540px] flex-1 overflow-y-auto px-3.5">
        {count === 0 ? (
          <p className="m-0 rounded-lg border border-dashed border-border-soft px-3 py-6 text-center text-xs text-muted">{empty}</p>
        ) : (
          <div className="divide-y divide-border-soft">{children}</div>
        )}
      </div>
    </section>
  );
}

/**
 * Four-column front-desk board: Booked Today, Occupied, Departing Today, Cleaning.
 * Rows carry the routine action; secondary details open in the side panel.
 */
export function RoomStatusBoard({ data, loading, onDone }: { data: HotelOperations | null; loading: boolean; onDone: () => void }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [panelId, setPanelId] = useState<string | null>(null);
  const [maintenanceRoom, setMaintenanceRoom] = useState<{ id: string; room_number: string } | null>(null);
  const [busy, setBusy] = useState('');

  if (loading && !data) return <Loading />;

  const today = data?.today ?? '';
  const bookedToday = (data?.arrivals ?? []).filter((r) => r.hotel?.check_in === today);
  const occupied = data?.occupied ?? [];
  const departing = (data?.departures ?? []).filter((r) => r.hotel && r.hotel.check_out <= today);
  const cleaning = data?.needs_cleaning ?? [];
  const holds = data?.holds ?? [];
  const upcomingAssignments = (data?.assignment_queue ?? []).filter((r) => (r.hotel?.check_in ?? '') > today);
  const maintenance = data?.maintenance ?? [];

  const close = () => setDialog(null);
  const done = () => {
    setDialog(null);
    setPanelId(null);
    onDone();
  };

  async function advanceHousekeeping(room: CleaningRoom) {
    const next: Record<string, { status: string; message: string }> = {
      dirty: { status: 'cleaning', message: `Room ${room.room_number}: cleaning started.` },
      cleaning: { status: 'clean', message: `Room ${room.room_number} is clean and available.` },
      clean: { status: 'inspected', message: `Room ${room.room_number} passed inspection and is available.` },
    };
    const transition = next[room.housekeeping_status];
    if (!transition) return;
    setBusy(room.id);
    try {
      await api(`/hotel/rooms/${room.id}/housekeeping`, send('PATCH', { housekeeping_status: transition.status }));
      notify.success(transition.message);
      onDone();
    } catch (cause) {
      notify.error((cause as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function changeMaintenance(id: string, status: 'in_progress' | 'resolved') {
    setBusy(id);
    try {
      await api(`/hotel/maintenance/${id}`, send('PATCH', { status }));
      notify.success(status === 'resolved' ? 'Maintenance resolved; housekeeping must clean and inspect the room.' : 'Maintenance work started.');
      onDone();
    } catch (cause) {
      notify.error((cause as Error).message);
    } finally {
      setBusy('');
    }
  }

  function stayRow(r: Reservation, kind: 'booked' | 'occupied' | 'departing') {
    const stay = r.hotel!;
    const when =
      kind === 'booked'
        ? r.schedule
          ? `Arriving ${timeLabel(r.schedule.expected_check_in)}`
          : `Arrival ${dateLabel(stay.check_in)}`
        : kind === 'departing'
          ? stay.check_out < today
            ? `Overdue checkout · ${dateLabel(stay.check_out)}`
            : `Checkout ${r.schedule ? timeLabel(r.schedule.expected_check_out) : dateLabel(stay.check_out)}`
          : stay.check_out === today
            ? `Checkout today${r.schedule ? ` ${timeLabel(r.schedule.expected_check_out)}` : ''}`
            : `Until ${dateLabel(stay.check_out)}`;
    return (
      <div key={r.id} className="py-3">
        <div className="flex items-start justify-between gap-2">
          <button type="button" className={rowName} onClick={() => setDialog({ type: 'details', reservation: r })}>
            {r.contact_name}
          </button>
          <span className="shrink-0 text-xs font-medium text-muted">{stay.room_number ? `Room ${stay.room_number}` : 'No room'}</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs text-muted">{when}</span>
          <PaymentTag reservation={r} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {kind === 'booked' && <Button type="button" size="sm" onClick={() => setDialog({ type: 'check_in', reservation: r })}>Check in</Button>}
          {kind === 'occupied' && (
            <>
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog({ type: 'manage', reservation: r })}>Manage stay</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setDialog({ type: 'charge', reservation: r })}>Add charge</Button>
              <Button type="button" size="sm" onClick={() => setDialog({ type: 'check_out', reservation: r })}>Check out</Button>
            </>
          )}
          {kind === 'departing' && <Button type="button" size="sm" onClick={() => setDialog({ type: 'check_out', reservation: r })}>Check out</Button>}
        </div>
      </div>
    );
  }

  function cleaningRow(room: CleaningRoom) {
    const nextLabel: Record<string, string> = { dirty: 'Start cleaning', cleaning: 'Mark available', clean: 'Mark available' };
    const next = nextLabel[room.housekeeping_status];
    return (
      <div key={room.id} className="py-3">
        <div className="flex items-start justify-between gap-2">
          <button type="button" className={rowName} disabled={!room.reservation_id} onClick={() => room.reservation_id && setPanelId(room.reservation_id)}>
            {room.contact_name ?? 'Guest departed'}
          </button>
          <span className="shrink-0 text-xs font-medium text-muted">Room {room.room_number}</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs text-muted">{room.checked_out_at ? timestamp(room.checked_out_at) : room.room_type}</span>
          <span className="inline-flex shrink-0 whitespace-nowrap rounded-md border border-gold/40 bg-gold/10 px-1.5 py-0.5 text-[10px] font-semibold leading-[1.3] text-navy">
            {housekeepingLabel[room.housekeeping_status] ?? room.housekeeping_status}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {next && (
            <Button type="button" size="sm" disabled={busy === room.id} className="disabled:cursor-wait" onClick={() => void advanceHousekeeping(room)}>
              {busy === room.id ? 'Saving…' : next}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => setMaintenanceRoom({ id: room.id, room_number: room.room_number })}>
            Report maintenance
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Column title="Booked Today" count={bookedToday.length} empty="No arrivals due today">
          {bookedToday.map((r) => stayRow(r, 'booked'))}
        </Column>
        <Column title="Occupied" count={occupied.length} empty="No guests are checked in">
          {occupied.map((r) => stayRow(r, 'occupied'))}
        </Column>
        <Column title="Departing Today" count={departing.length} empty="No departures due today">
          {departing.map((r) => stayRow(r, 'departing'))}
        </Column>
        <Column title="Cleaning" count={cleaning.length} empty="No rooms are waiting for cleaning">
          {cleaning.map((room) => cleaningRow(room))}
        </Column>
      </div>

      {(holds.length > 0 || upcomingAssignments.length > 0 || maintenance.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {holds.length > 0 && (
            <section className={PANEL} aria-label="Unpaid holds">
              <header className="flex items-center justify-between gap-2 border-b border-border-soft px-4 py-3">
                <h2 className="m-0 text-sm font-semibold text-navy">Unpaid holds</h2>
                <span className="text-xs font-semibold tabular-nums text-muted">{holds.length}</span>
              </header>
              <div className="divide-y divide-border-soft px-4">
                {holds.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <strong className="block truncate text-sm text-navy">{r.contact_name}</strong>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {r.hotel?.room_type}
                        {r.hotel ? ` · ${dateLabel(r.hotel.check_in)} – ${dateLabel(r.hotel.check_out)}` : ''}
                      </span>
                      {r.hold_expires_at && <HoldCountdown expiresAt={r.hold_expires_at} onExpired={onDone} />}
                    </div>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setDialog({ type: 'details', reservation: r })}>Details</Button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {upcomingAssignments.length > 0 && (
            <section className={PANEL} aria-label="Upcoming room assignments">
              <header className="flex items-center justify-between gap-2 border-b border-border-soft px-4 py-3">
                <h2 className="m-0 text-sm font-semibold text-navy">Upcoming room assignments</h2>
                <span className="text-xs font-semibold tabular-nums text-muted">{upcomingAssignments.length}</span>
              </header>
              <div className="divide-y divide-border-soft px-4">
                {upcomingAssignments.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <strong className="block truncate text-sm text-navy">{r.contact_name}</strong>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {r.hotel?.room_type}
                        {r.hotel ? ` · arrives ${dateLabel(r.hotel.check_in)}` : ''}
                      </span>
                    </div>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setDialog({ type: 'details', reservation: r })}>Details</Button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {maintenance.length > 0 && (
            <section className={`${PANEL} lg:col-span-2`} aria-label="Maintenance work">
              <header className="flex items-center justify-between gap-2 border-b border-border-soft px-4 py-3">
                <h2 className="m-0 text-sm font-semibold text-navy">Maintenance work</h2>
                <span className="text-xs font-semibold tabular-nums text-muted">{maintenance.length}</span>
              </header>
              <div className="divide-y divide-border-soft px-4">
                {maintenance.map((incident) => (
                  <div key={incident.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <strong className="block text-sm text-navy">Room {incident.room_number} · {incident.room_type}</strong>
                      <span className="text-xs text-muted">{incident.issue}</span>
                    </div>
                    <div className="flex gap-2">
                      {incident.status === 'open' && (
                        <Button type="button" size="sm" variant="outline" disabled={busy === incident.id} onClick={() => void changeMaintenance(incident.id, 'in_progress')}>
                          Start work
                        </Button>
                      )}
                      <Button type="button" size="sm" disabled={busy === incident.id} onClick={() => void changeMaintenance(incident.id, 'resolved')}>
                        Resolve
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {dialog?.type === 'check_in' && <CheckInDialog reservation={dialog.reservation} today={today} onClose={close} onDone={done} />}
      {dialog?.type === 'check_out' && <CheckOutDialog reservationId={dialog.reservation.id} onClose={close} onDone={done} />}
      {dialog?.type === 'charge' && <AddChargeDialog reservation={dialog.reservation} onClose={close} onDone={done} />}
      {(dialog?.type === 'details' || dialog?.type === 'manage') && (
        <ReservationQuickPanel
          reservationId={dialog.reservation.id}
          manage={dialog.type === 'manage'}
          onClose={close}
          onChanged={onDone}
          onCheckOut={dialog.reservation.hotel ? () => setDialog({ type: 'check_out', reservation: dialog.reservation }) : undefined}
          onAddCharge={dialog.reservation.hotel ? () => setDialog({ type: 'charge', reservation: dialog.reservation }) : undefined}
        />
      )}
      {panelId && <ReservationQuickPanel reservationId={panelId} onClose={() => setPanelId(null)} onChanged={onDone} />}
      {maintenanceRoom && (
        <ReportMaintenanceDialog
          room={maintenanceRoom}
          onClose={() => setMaintenanceRoom(null)}
          onDone={() => {
            setMaintenanceRoom(null);
            onDone();
          }}
        />
      )}
    </div>
  );
}
