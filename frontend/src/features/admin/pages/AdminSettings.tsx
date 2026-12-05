import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '../../../hooks/useQuery';
import { api, send } from '../../../services/client';
import type { HotelSettings, Settings } from '../../../types/models';
import { ErrorBox, Success, Loading } from '../../../components/ui/common';
import { SECTION_LABEL, PANEL } from '../../../lib/ui';

function toTime(value: string | number | undefined) {
  if (!value) return '';
  const s = String(value);
  return s.length >= 5 ? s.slice(0, 5) : s;
}

export function AdminSettings() {
  const hotel = useQuery<{ settings: HotelSettings }>('/hotel/settings');
  const restaurant = useQuery<{ settings: Settings }>('/restaurant/settings');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'hotel' | 'restaurant' | ''>('');

  async function saveHotel(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    setBusy('hotel');
    setError('');
    setMessage('');
    try {
      await api(
        '/hotel/settings',
        send('PUT', {
          check_in_time: d.check_in_time,
          check_out_time: d.check_out_time,
          cancellation_notice_hours: Number(d.cancellation_notice_hours),
          no_show_grace_minutes: Number(d.no_show_grace_minutes),
          tax_rate: Number(d.tax_rate),
          service_fee_rate: Number(d.service_fee_rate),
          late_checkout_hourly_rate: Number(d.late_checkout_hourly_rate),
          max_late_checkout_hours: Number(d.max_late_checkout_hours),
          arrival_reminder_hours: Number(d.arrival_reminder_hours),
        }),
      );
      setMessage('Hotel policies saved.');
      hotel.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function saveRestaurant(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    setBusy('restaurant');
    setError('');
    setMessage('');
    try {
      await api(
        '/restaurant/settings',
        send('PUT', {
          max_capacity: Number(d.max_capacity),
          max_guest_per_booking: Number(d.max_guest_per_booking),
          opening_time: d.opening_time,
          closing_time: d.closing_time,
          reservation_duration_minutes: Number(d.reservation_duration_minutes),
          tax_rate: Number(d.tax_rate),
          service_fee_rate: Number(d.service_fee_rate),
          dining_reminder_hours: Number(d.dining_reminder_hours),
        }),
      );
      setMessage('Restaurant settings saved.');
      restaurant.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  const h = hotel.data?.settings;
  const r = restaurant.data?.settings;

  return (
    <div className="space-y-6">
      <header>
        <p className={SECTION_LABEL}>Configuration</p>
        <h1 className="mb-2 mt-2 text-[32px] font-semibold tracking-tight text-navy">
          Hotel & restaurant settings
        </h1>
        <p className="m-0 max-w-[560px] text-sm text-muted">
          Property-level policies and capacity. Staff use these rules operationally; only admins
          change them here.
        </p>
      </header>

      <ErrorBox message={hotel.error || restaurant.error || error} />
      <Success message={message} />

      <div className="grid gap-6 lg:grid-cols-2">
        <form className={`${PANEL} p-5`} onSubmit={saveHotel}>
          <div className="mb-4">
            <p className={SECTION_LABEL}>Hotel</p>
            <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Policies & billing</h2>
          </div>
          {!h ? (
            <Loading />
          ) : (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Check-in time
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="time"
                    name="check_in_time"
                    defaultValue={toTime(h.check_in_time)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Check-out time
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="time"
                    name="check_out_time"
                    defaultValue={toTime(h.check_out_time)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Cancellation notice (hours)
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="number"
                    name="cancellation_notice_hours"
                    min={0}
                    max={168}
                    defaultValue={Number(h.cancellation_notice_hours)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  No-show grace (minutes)
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="number"
                    name="no_show_grace_minutes"
                    min={0}
                    max={1440}
                    defaultValue={Number(h.no_show_grace_minutes)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Tax rate (%)
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="number"
                    name="tax_rate"
                    min={0}
                    max={100}
                    step="0.01"
                    defaultValue={Number(h.tax_rate)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Service fee (%)
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="number"
                    name="service_fee_rate"
                    min={0}
                    max={100}
                    step="0.01"
                    defaultValue={Number(h.service_fee_rate)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Late checkout fee per hour
                  <input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" type="number" name="late_checkout_hourly_rate" min={0} step="0.01" defaultValue={Number(h.late_checkout_hourly_rate)} required />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Maximum extension (hours, 0 disables)
                  <input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" type="number" name="max_late_checkout_hours" min={0} max={24} defaultValue={Number(h.max_late_checkout_hours)} required />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Arrival reminder (hours before check-in)
                  <input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" type="number" name="arrival_reminder_hours" min={1} max={168} defaultValue={Number(h.arrival_reminder_hours)} required />
                </label>
              </div>
              <Button disabled={busy === 'hotel'}>
                {busy === 'hotel' ? 'Saving…' : 'Save hotel settings'}
              </Button>
            </>
          )}
        </form>

        <form className={`${PANEL} p-5`} onSubmit={saveRestaurant}>
          <div className="mb-4">
            <p className={SECTION_LABEL}>Restaurant</p>
            <h2 className="mb-0 mt-1 text-lg font-semibold text-navy">Capacity & hours</h2>
          </div>
          {!r ? (
            <Loading />
          ) : (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Max capacity
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="number"
                    name="max_capacity"
                    min={1}
                    max={500}
                    defaultValue={Number(r.max_capacity)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Max party size
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="number"
                    name="max_guest_per_booking"
                    min={1}
                    defaultValue={Number(r.max_guest_per_booking)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Opening
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="time"
                    name="opening_time"
                    defaultValue={toTime(r.opening_time)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Closing
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="time"
                    name="closing_time"
                    defaultValue={toTime(r.closing_time)}
                    required
                  />
                </label>
                <label className="col-span-full flex flex-col gap-1.5 text-xs font-semibold text-navy">
                  Reservation length (minutes)
                  <input
                    className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal"
                    type="number"
                    name="reservation_duration_minutes"
                    min={15}
                    max={600}
                    defaultValue={Number(r.reservation_duration_minutes)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">Tax rate (%)<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" type="number" name="tax_rate" min={0} max={100} step="0.01" defaultValue={Number(r.tax_rate ?? 12)} required /></label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">Service fee (%)<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" type="number" name="service_fee_rate" min={0} max={100} step="0.01" defaultValue={Number(r.service_fee_rate ?? 10)} required /></label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-navy">Dining reminder (hours before reservation)<input className="min-h-10 rounded-lg border border-border bg-white px-3 text-sm font-normal" type="number" name="dining_reminder_hours" min={1} max={48} defaultValue={Number(r.dining_reminder_hours)} required /></label>
              </div>
              <Button disabled={busy === 'restaurant'}>
                {busy === 'restaurant' ? 'Saving…' : 'Save restaurant settings'}
              </Button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
