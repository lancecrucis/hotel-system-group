import { useEffect } from 'react';
import { useQuery } from './useQuery';

/** Records waiting on staff action, scoped by the server to the signed-in desk. */
export type StaffNavCounts = {
  hotel_pending: number;
  arrivals: number;
  departures: number;
  needs_cleaning: number;
  restaurant_pending: number;
  restaurant_arrivals: number;
  restaurant_seating: number;
  restaurant_checkout: number;
  hotel_refunds: number;
  restaurant_refunds: number;
};

export type StaffNavCountKey = keyof StaffNavCounts;

export function useStaffNavCounts(): Partial<StaffNavCounts> {
  // The minute poll only catches date rollovers (e.g. tomorrow's arrivals at midnight);
  // record changes arrive through Socket.IO.
  const query = useQuery<{ counts: StaffNavCounts }>('/staff/nav-counts', 60000);
  const reload = query.reload;

  useEffect(() => {
    window.addEventListener('staff-counts-updated', reload);
    return () => window.removeEventListener('staff-counts-updated', reload);
  }, [reload]);

  return query.data?.counts ?? {};
}
