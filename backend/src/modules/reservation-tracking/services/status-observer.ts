import type { PoolClient } from 'pg';
import { bookingUpdateEmail, enqueueEmail } from '../../account-management/services/email.js';

type QueryClient = Pick<PoolClient, 'query'>;

export type ReservationStatusEvent = {
  reservation: {
    id: string;
    user_id: string | null;
    status: string;
    reservation_reference: string;
  };
  status: string;
  reason: string;
  actor?: string;
  notifyGuest: boolean;
};

export interface ReservationStatusObserver {
  update(client: QueryClient, event: ReservationStatusEvent): Promise<void>;
}

export interface ReservationStatusSubjectContract {
  attach(observer: ReservationStatusObserver): void;
  detach(observer: ReservationStatusObserver): void;
  notify(client: QueryClient): Promise<void>;
}

/** Publishes a state change to every registered observer in the current transaction. */
export class ReservationStatusSubject implements ReservationStatusSubjectContract {
  private readonly observers = new Set<ReservationStatusObserver>();
  private currentEvent: ReservationStatusEvent | null = null;

  attach(observer: ReservationStatusObserver): void {
    this.observers.add(observer);
  }

  detach(observer: ReservationStatusObserver): void {
    this.observers.delete(observer);
  }

  async notify(client: QueryClient): Promise<void> {
    if (!this.currentEvent) return;
    for (const observer of this.observers) await observer.update(client, this.currentEvent);
  }

  async publish(client: QueryClient, event: ReservationStatusEvent): Promise<void> {
    this.currentEvent = event;
    try {
      await this.notify(client);
    } finally {
      this.currentEvent = null;
    }
  }
}

export class StatusHistoryObserver implements ReservationStatusObserver {
  async update(client: QueryClient, event: ReservationStatusEvent): Promise<void> {
    const { reservation, status, reason, actor } = event;
    await client.query(
      `INSERT INTO reservation_status_history(reservation_id,previous_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)`,
      [reservation.id, reservation.status || null, status, reason, actor ?? null],
    );
  }
}

export class GuestNoticeObserver implements ReservationStatusObserver {
  async update(client: QueryClient, event: ReservationStatusEvent): Promise<void> {
    if (!event.notifyGuest) return;
    await notifyGuest(client, event.reservation, statusMessageTitle(event.status), event.reason);
  }
}

export async function notifyGuest(
  client: QueryClient,
  reservation: { id: string; user_id: string | null; reservation_reference: string },
  title: string,
  message: string,
) {
  if (!reservation.user_id) return;
  await client.query('INSERT INTO notifications(user_id,reservation_id,title,message) VALUES($1,$2,$3,$4)', [
    reservation.user_id,
    reservation.id,
    title,
    `${reservation.reservation_reference}: ${message}`,
  ]);
  const guest = await client.query('SELECT email FROM users WHERE id=$1 AND is_active=true', [reservation.user_id]);
  if (guest.rows[0]?.email)
    await enqueueEmail(client, bookingUpdateEmail(guest.rows[0].email, reservation.reservation_reference, title, message));
}

export async function notifyReservationTeam(
  client: QueryClient,
  reservation: { id: string; reservation_reference: string; reservation_type: string },
  title: string,
  message: string,
) {
  const deskRole = reservation.reservation_type === 'hotel' ? 'hotel_staff' : 'restaurant_staff';
  await client.query(
    `INSERT INTO notifications(user_id,reservation_id,title,message)
     SELECT id,$1,$2,$3 FROM users WHERE is_active=true AND role IN ($4,'admin')`,
    [reservation.id, title, `${reservation.reservation_reference}: ${message}`, deskRole],
  );
}

function statusMessageTitle(status: string) {
  const map: Record<string, string> = {
    confirmed: 'Booking confirmed',
    cancelled: 'Booking cancelled',
    checked_in: 'Room check-in',
    checked_out: 'Room checkout',
    arrived: 'Table arrival recorded',
    seated: 'Party seated',
    completed: 'Dining visit completed',
    no_show: 'Marked no-show',
    expired: 'Booking hold expired',
  };
  return map[status] ?? `Booking ${status.replaceAll('_', ' ')}`;
}

export function createReservationStatusSubject(): ReservationStatusSubject {
  const subject = new ReservationStatusSubject();
  subject.attach(new StatusHistoryObserver());
  subject.attach(new GuestNoticeObserver());
  return subject;
}
