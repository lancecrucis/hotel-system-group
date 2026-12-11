import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Clock,
  UtensilsCrossed,
  Users,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { HotelOperations, Reservation } from '../../../types/models';
import { ErrorBox, Loading, Empty } from '../../../components/ui/common';
import { notify } from '../../../lib/toast';
import { ReservationTable } from '../components/ReservationTable';
import { HoldCountdown, ReportMaintenanceDialog, ReservationQuickPanel, StayRows } from '../components/FrontDeskActions';
import { RoomStatusBoard } from '../components/RoomStatusBoard';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';
import { dateLabel } from '../../../utils/format';
import { api, send } from '../../../services/client';

interface Summary {
  pending: number;
  arrivals: number;
  departures: number;
  in_house: number;
  diners: number;
  today: string;
}

function Stat({
  label,
  value,
  icon: Icon,
  tone = 'default',
}: {
  label: string;
  value: string | number | undefined;
  icon: typeof Clock;
  tone?: 'default' | 'active' | 'done' | 'alert';
}) {
  const toneClass =
    tone === 'active'
      ? 'bg-success-bg text-success'
      : tone === 'done'
        ? 'bg-success/10 text-success'
        : tone === 'alert'
          ? 'bg-danger/10 text-danger'
          : 'bg-cream text-gold';
  return (
    <span className="flex min-h-[110px] w-full items-start justify-between gap-3 rounded-2xl border border-border-soft bg-white p-5 shadow-[0_10px_28px_rgba(30,45,74,0.06)]">
      <span className="min-w-0">
        <span className="block text-xs font-semibold leading-snug text-muted">{label}</span>
        <strong className="mt-3 block text-[28px] font-normal tracking-tight text-navy">
          {value ?? '—'}
        </strong>
      </span>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${toneClass}`}>
        <Icon size={19} aria-hidden="true" />
      </span>
    </span>
  );
}

function Section({
  eyebrow,
  title,
  action,
  children,
}: {
  eyebrow: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={SECTION_LABEL}>{eyebrow}</p>
          <h2 className="mb-0 mt-1.5 text-xl font-semibold tracking-tight text-navy">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

type HotelQueue = 'assignment_queue' | 'holds' | 'arrivals' | 'occupied' | 'departures' | 'needs_cleaning' | 'maintenance';
type HotelQueueView = HotelQueue | 'all';
const queueLabels: Record<HotelQueue, string> = {
  assignment_queue: 'Upcoming room assignments',
  holds: 'Unpaid holds',
  arrivals: 'Booked Today',
  occupied: 'Occupied',
  departures: 'Departing Today',
  needs_cleaning: 'Cleaning',
  maintenance: 'Maintenance work',
};

function HotelOperationsSection({ onDone, queue }: { onDone: () => void; queue: HotelQueueView }) {
  const operations = useQuery<HotelOperations>('/hotel/operations', 20000);
  const reloadOperations = operations.reload;
  // Status changes anywhere (other staff, payments, hold expiry) arrive through the live socket.
  useEffect(() => {
    window.addEventListener('staff-counts-updated', reloadOperations);
    return () => window.removeEventListener('staff-counts-updated', reloadOperations);
  }, [reloadOperations]);
  const [busyRoom, setBusyRoom] = useState('');
  const [maintenanceRoom, setMaintenanceRoom] = useState<{ id: string; room_number: string } | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [cleanupFilter, setCleanupFilter] = useState('all');
  const data = operations.data;
  const queues: HotelQueue[] = ['holds', 'arrivals', 'occupied', 'departures', 'needs_cleaning', 'assignment_queue', 'maintenance'];
  const refresh = () => { operations.reload(); onDone(); };

  async function advanceHousekeeping(roomId: string, roomNumber: string, status: string) {
    const next: Record<string, { status: string; label: string }> = {
      dirty: { status: 'cleaning', label: 'Start cleaning' },
      cleaning: { status: 'clean', label: 'Mark clean' },
      clean: { status: 'inspected', label: 'Mark inspected' },
    };
    const transition = next[status];
    if (!transition) return;
    setBusyRoom(roomId);
    try {
      await api(`/hotel/rooms/${roomId}/housekeeping`, send('PATCH', { housekeeping_status: transition.status }));
      notify.success(transition.status === 'clean' ? `Room ${roomNumber} is clean and available.` : transition.status === 'inspected' ? `Room ${roomNumber} passed inspection.` : `Room ${roomNumber}: cleaning started.`);
      operations.reload();
      onDone();
    } catch (cause) {
      notify.error((cause as Error).message);
    } finally {
      setBusyRoom('');
    }
  }
  async function changeMaintenance(id:string,status:'in_progress'|'resolved'){setBusyRoom(id);try{await api(`/hotel/maintenance/${id}`,send('PATCH',{status}));notify.success(status==='resolved'?'Maintenance resolved; housekeeping must clean and inspect the room.':'Maintenance work started.');operations.reload();onDone();}catch(cause){notify.error((cause as Error).message);}finally{setBusyRoom('');}}

  const today = data?.today ?? '';
  const queueRooms: Record<HotelQueue, HotelOperations['arrivals']> = {
    assignment_queue:data?.assignment_queue??[],
    holds: data?.holds ?? [],
    arrivals: data?.arrivals ?? [],
    occupied: data?.occupied ?? [],
    departures: data?.departures ?? [],
    needs_cleaning: [],
    maintenance:[],
  };
  const queueCounts: Record<HotelQueue, number> = {
    assignment_queue:queueRooms.assignment_queue.length,
    holds: queueRooms.holds.length,
    arrivals: queueRooms.arrivals.filter((r) => r.hotel?.check_in === today).length,
    occupied: queueRooms.occupied.length,
    departures: queueRooms.departures.length,
    needs_cleaning: data?.needs_cleaning.length ?? 0,
    maintenance:data?.maintenance.length??0,
  };

  function queueContent(key: HotelQueue) {
    if (operations.loading && !data) return <Loading />;
    if (key === 'needs_cleaning') {
      const cleanupLabels: Record<string, string> = { dirty: 'Waiting for cleaning', cleaning: 'Cleaning in progress', clean: 'Ready for inspection' };
      const nextLabel: Record<string, string> = { dirty: 'Start cleaning', cleaning: 'Mark clean', clean: 'Mark inspected' };
      const rooms = data?.needs_cleaning ?? [];
      return rooms.length ? (
        <div>
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter room cleanup">
            {[['all', 'All'], ['dirty', 'Waiting for cleaning'], ['cleaning', 'In progress'], ['clean', 'Ready for inspection']].map(([value, title]) => (
              <Button key={value} type="button" size="sm" variant={cleanupFilter === value ? 'default' : 'outline'} aria-pressed={cleanupFilter === value} onClick={() => setCleanupFilter(value)}>
                {title} <span className="ml-1 tabular-nums opacity-70">{value === 'all' ? rooms.length : rooms.filter((room) => room.housekeeping_status === value).length}</span>
              </Button>
            ))}
          </div>
          <div className="divide-y divide-border-soft">
            {rooms.filter((room) => cleanupFilter === 'all' || room.housekeeping_status === cleanupFilter).map((room) => (
              <div key={room.id} className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                <div className="min-w-0">
                  <strong className="block text-base font-semibold text-navy">Room {room.room_number} <span className="font-normal text-muted">· {room.room_type}</span></strong>
                  <span className="mt-1 block text-sm text-muted">
                    {room.contact_name ? `Last guest: ${room.contact_name}` : 'Checkout completed'}
                    {room.reservation_reference ? ` · ${room.reservation_reference}` : ''}
                  </span>
                  <span className="mt-1 block text-xs font-medium text-navy">{cleanupLabels[room.housekeeping_status] ?? room.housekeeping_status.replaceAll('_', ' ')}</span>
                </div>
                <div className="flex flex-wrap gap-2 md:justify-end">
                  <Button type="button" size="sm" variant="outline" onClick={() => setMaintenanceRoom(room)}>Report maintenance</Button>
                  {nextLabel[room.housekeeping_status] && (
                    <Button type="button" size="sm" variant={room.housekeeping_status === 'clean' ? 'outline' : 'default'} disabled={busyRoom === room.id} className="disabled:cursor-wait" onClick={() => void advanceHousekeeping(room.id, room.room_number, room.housekeeping_status)}>
                      {busyRoom === room.id ? 'Saving…' : nextLabel[room.housekeeping_status]}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : <Empty title="No rooms are waiting for cleaning" />;
    }
    if (key === 'holds') {
      const holds = data?.holds ?? [];
      return holds.length ? (
        <div className="divide-y divide-border-soft">
          {holds.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <strong className="block text-sm text-navy">{r.contact_name} <span className="font-normal text-muted">· {r.reservation_reference}</span></strong>
                <span className="mt-0.5 block text-xs text-muted">{r.hotel?.room_type} · {r.hotel ? `${dateLabel(r.hotel.check_in)} – ${dateLabel(r.hotel.check_out)}` : ''} · awaiting payment</span>
                {r.hold_expires_at && <HoldCountdown expiresAt={r.hold_expires_at} onExpired={refresh} />}
              </div>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDetailsId(r.id)}>Details</Button>
            </div>
          ))}
        </div>
      ) : <Empty title="No unpaid holds" />;
    }
    if (key === 'arrivals' || key === 'occupied' || key === 'departures')
      return <StayRows kind={key} reservations={key === 'departures' ? queueRooms.occupied : queueRooms[key]} today={today} onDone={refresh} />;
    if(key==='maintenance')return data?.maintenance.length?<div className="divide-y divide-border-soft">{data.maintenance.map((incident)=><div key={incident.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><strong className="block text-sm text-navy">Room {incident.room_number} · {incident.room_type}</strong><span className="text-xs text-muted">{incident.issue}</span></div><div className="flex gap-2">{incident.status==='open'&&<Button size="sm" variant="outline" disabled={busyRoom===incident.id} onClick={()=>void changeMaintenance(incident.id,'in_progress')}>Start work</Button>}<Button size="sm" disabled={busyRoom===incident.id} onClick={()=>void changeMaintenance(incident.id,'resolved')}>Resolve</Button></div></div>)}</div>:<Empty title="No maintenance work is open"/>;
    const reservations: Reservation[] = queueRooms[key] ?? [];
    return reservations.length
      ? <ReservationTable reservations={reservations} alignOperations={queue === 'all'} onDone={refresh} />
      : <Empty title={key==='assignment_queue'?'No unassigned confirmed stays in the next 7 days':key === 'arrivals' ? 'No arrivals due today' : key === 'occupied' ? 'No guests are checked in' : 'No departures due today'} />;
  }

  const cards = [
    { label: 'Available', count: data?.room_counts.available },
    { label: 'Reserved', count: data?.room_counts.reserved },
    { label: 'Occupied', count: data?.room_counts.occupied },
    { label: 'Needs turnaround', count: data?.room_counts.needs_preparation },
  ];
  const visibleQueues = queue === 'all' ? queues : [queue];

  return (
    <div className="space-y-4">
      <ErrorBox message={operations.error} />
      {queue === 'all' && (
        <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-border-soft bg-white md:grid-cols-4" aria-label="Room status summary">
          {cards.map(({ label, count }) => (
            <div key={label} className="min-w-0 border-b border-border-soft px-4 py-4 max-md:odd:border-r md:border-b-0 md:border-r md:last:border-r-0 sm:px-5">
              <span className="block text-xs font-medium text-muted">{label}</span>
              <strong className="mt-2 block text-2xl font-semibold tabular-nums text-navy">{count ?? '—'}</strong>
            </div>
          ))}
        </div>
      )}
      {queue === 'all' ? (
        <RoomStatusBoard data={data} loading={operations.loading} onDone={refresh} />
      ) : (
        <div className="grid gap-5">
          {visibleQueues.map((key) => (
            <section key={key} className={`${PANEL} min-w-0`} aria-label={queueLabels[key]}>
              <header className="flex items-center justify-between gap-3 border-b border-border-soft px-4 py-3 sm:px-5">
                <h2 className="m-0 text-base font-semibold text-navy">{queueLabels[key]}</h2>
                <span className="rounded-full bg-cream px-2.5 py-1 text-xs font-semibold text-gold" aria-label={`${queueCounts[key]} items`}>{queueCounts[key]}</span>
              </header>
              <div className="overflow-x-auto p-4 sm:p-5">{queueContent(key)}</div>
            </section>
          ))}
        </div>
      )}
      {data?.today && <p className="m-0 text-right text-xs text-muted">Today · {dateLabel(data.today)}</p>}
      {maintenanceRoom && <ReportMaintenanceDialog room={maintenanceRoom} onClose={() => setMaintenanceRoom(null)} onDone={() => { setMaintenanceRoom(null); refresh(); }} />}
      {detailsId && <ReservationQuickPanel reservationId={detailsId} onClose={() => setDetailsId(null)} onChanged={refresh} />}
    </div>
  );
}

export function Dashboard() {
  const { user } = useAuth();
  const { board } = useParams<{ board?: string }>();
  const role = user?.role ?? 'customer';
  const [searchParams] = useSearchParams();
  // Staff always see their own desk. Admins pick one with ?desk=hotel|restaurant (the admin
  // "Hotel Front Desk" / "Restaurant Desk" shortcuts) or see both without it.
  const deskParam = searchParams.get('desk');
  const view: 'hotel' | 'restaurant' | 'all' =
    role === 'hotel_staff' ? 'hotel'
      : role === 'restaurant_staff' ? 'restaurant'
        : deskParam === 'hotel' || deskParam === 'restaurant' ? deskParam : 'all';
  const isHotel = (role === 'hotel_staff' || role === 'admin') && view !== 'restaurant';
  const isRestaurant = (role === 'restaurant_staff' || role === 'admin') && view !== 'hotel';
  const hotelQueue: HotelQueue =
    board === 'occupied' || board === 'departures' || board === 'needs-cleaning'
      ? board === 'needs-cleaning' ? 'needs_cleaning' : board
      : 'arrivals';
  const roomPage = board === 'all-rooms' || board === 'arrivals' || board === 'occupied' || board === 'departures' || board === 'needs-cleaning';

  const stats = useQuery<{ summary: Summary }>('/dashboard', 30000);
  const bookings = useQuery<{ reservations: Reservation[] }>('/reservations', 20000);
  const reload = () => {
    stats.reload();
    bookings.reload();
  };
  // Check-in, checkout, cancellation, refunds and housekeeping ping the sidebar counts;
  // refresh the summary cards with them so the dashboard never shows stale numbers.
  const reloadStats = stats.reload;
  const reloadBookings = bookings.reload;
  useEffect(() => {
    const refresh = () => {
      reloadStats();
      reloadBookings();
    };
    window.addEventListener('staff-counts-updated', refresh);
    return () => window.removeEventListener('staff-counts-updated', refresh);
  }, [reloadStats, reloadBookings]);

  const s = stats.data?.summary;
  const list = bookings.data?.reservations ?? [];
  const today = s?.today ?? '';

  const pending = list.filter((r) => r.status === 'pending' && (view === 'all' || r.reservation_type === view));
  const diningToday = list.filter(
    (r) => r.restaurant?.reservation_date === today && ['pending', 'confirmed', 'arrived', 'seated'].includes(r.status),
  );

  const cards: Array<{ name: string; value: string | number | undefined; icon: typeof Clock; tone?: 'default' | 'active' | 'done' | 'alert' }> = [];
  if (isRestaurant) {
    cards.push(
      {
        name: 'Dining today',
        value: bookings.data ? diningToday.length : undefined,
        icon: UtensilsCrossed,
        tone: 'active',
      },
      { name: 'Covers today', value: s?.diners, icon: Users },
    );
  }
  cards.push(
    { name: 'Pending attention', value: bookings.data ? pending.length : undefined, icon: Clock, tone: 'alert' },
  );

  if (isHotel && roomPage) {
    const pageQueue: HotelQueueView = board === 'all-rooms' ? 'all' : hotelQueue;
    const title = pageQueue === 'all' ? 'Room operations' : queueLabels[pageQueue];
    return (
      <div className="space-y-5">
        <header>
          <p className={SECTION_LABEL}>Hotel front desk</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold leading-tight tracking-tight text-navy max-[650px]:text-[26px]">{title}</h1>
          <p className="m-0 max-w-[560px] text-sm text-muted">
            {pageQueue === 'all' ? 'Booked today, in-house guests, departures, and rooms awaiting cleanup in one board.' : `Manage ${title} from this room operations page.`}
          </p>
        </header>
        <HotelOperationsSection onDone={reload} queue={pageQueue} />
      </div>
    );
  }

  if (view === 'hotel') {
    const overview = [
      { label: 'Booked today', value: s?.arrivals, to: '/overview/arrivals' },
      { label: 'Occupied', value: s?.in_house, to: '/overview/occupied' },
      { label: 'Departing today', value: s?.departures, to: '/overview/departures' },
      { label: 'Pending reservations', value: bookings.data ? pending.length : undefined, to: '/overview/all-reservations' },
    ];

    return (
      <div className="space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="m-0 text-[32px] font-semibold leading-tight tracking-tight text-navy max-[650px]:text-[26px]">Hotel front desk</h1>
            <p className="mb-0 mt-2 text-sm text-muted">Today’s room activity{s?.today ? ` · ${dateLabel(s.today)}` : ''}</p>
          </div>
          <Button asChild size="sm"><Link to="/walk-in">New walk-in</Link></Button>
        </header>

        <ErrorBox message={stats.error || bookings.error} />

        <section aria-label="Today's overview" className="grid grid-cols-2 overflow-hidden rounded-xl border border-border-soft bg-white md:grid-cols-4">
          {overview.map((item) => (
            <Link key={item.label} to={item.to} className="min-w-0 border-b border-border-soft px-4 py-4 no-underline transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-navy max-md:odd:border-r md:border-b-0 md:border-r md:last:border-r-0 sm:px-5">
              <span className="block text-xs font-medium text-muted">{item.label}</span>
              <strong className="mt-2 block text-2xl font-semibold tabular-nums text-navy">{item.value ?? '—'}</strong>
            </Link>
          ))}
        </section>

        <section aria-label="Booked today">
          <HotelOperationsSection onDone={reload} queue="arrivals" />
        </section>

        <Section
          eyebrow="Attention"
          title="Pending reservations"
          action={<Button asChild size="sm" variant="outline"><Link to="/overview/all-reservations">View all reservations</Link></Button>}
        >
          <div className={PANEL}>
            {bookings.loading && !bookings.data ? <Loading /> : pending.length === 0 ? (
              <div className="px-6 py-6"><Empty title="Nothing waiting for confirmation" /></div>
            ) : <ReservationTable reservations={pending.slice(0, 8)} onDone={reload} />}
          </div>
        </Section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <header>
        <div>
          <p className={SECTION_LABEL}>{view === 'restaurant' ? 'Restaurant desk' : 'Operations'}</p>
          <h1 className="mb-2 mt-2 text-[32px] font-semibold leading-tight tracking-tight text-navy max-[650px]:text-[26px]">
            {view === 'restaurant' ? 'Restaurant dashboard' : 'Staff dashboard'}
          </h1>
          <p className="m-0 max-w-[520px] text-sm text-muted">
            {view === 'restaurant' ? 'Move guests from arrival through seating and payment.' : 'Track today’s arrivals, departures, and reservations.'}
            {s?.today ? ` · ${dateLabel(s.today)}` : ''}
          </p>
        </div>
      </header>

      <ErrorBox message={stats.error || bookings.error} />
      {view === 'restaurant' && <nav className="flex flex-wrap gap-2" aria-label="Restaurant service queues">
        {[['/restaurant/arrivals','Expected guests'],['/restaurant/seating','Ready to seat'],['/restaurant/checkout','Checkout & payment'],['/restaurant/completed','Completed visits']].map(([to,title])=><Button key={to} asChild size="sm" variant="outline"><Link to={to}>{title}</Link></Button>)}
      </nav>}

      <section aria-label="Summary">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {cards.map((c) => (
            <Stat key={c.name} label={c.name} value={c.value} icon={c.icon} tone={c.tone} />
          ))}
        </div>
      </section>

      <div className="space-y-8">
        {isHotel && <HotelOperationsSection onDone={reload} queue="arrivals" />}

        {isRestaurant && (
          <Section
            eyebrow="Restaurant"
            title="Today’s dining"
            action={
              <Button asChild size="sm" variant="outline"><Link to="/staff/tables">Tables floor</Link></Button>
            }
          >
            <div className={PANEL}>
              {bookings.loading && !bookings.data ? (
                <Loading />
              ) : (
                <ReservationTable reservations={diningToday.slice(0, 8)} onDone={reload} />
              )}
            </div>
          </Section>
        )}

        <Section
          eyebrow="Attention"
          title="Pending reservations"
          action={
            <Button asChild size="sm" variant="outline"><Link to="/reservations">Open desk</Link></Button>
          }
        >
          <div className={PANEL}>
            {bookings.loading && !bookings.data ? (
              <Loading />
            ) : pending.length === 0 ? (
              <div className="px-6 py-6">
                <Empty title="Nothing waiting for confirmation" />
              </div>
            ) : (
              <ReservationTable reservations={pending.slice(0, 8)} onDone={reload} />
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
