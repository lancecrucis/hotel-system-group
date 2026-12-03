import { minutes, clock } from './capacity.js';

export type ServicePeriod = 'morning' | 'lunch' | 'dinner';
export type LocationCategory = 'west_wing' | 'east_wing' | 'terrace' | 'private';

export const SERVICE_PERIODS: ServicePeriod[] = ['morning', 'lunch', 'dinner'];
export const LOCATION_CATEGORIES: LocationCategory[] = ['west_wing', 'east_wing', 'terrace', 'private'];

export const LOCATION_LABELS: Record<LocationCategory, string> = {
  west_wing: 'West Wing',
  east_wing: 'East Wing',
  terrace: 'Terrace',
  private: 'Private',
};

export const SERVICE_LABELS: Record<ServicePeriod, string> = {
  morning: 'Morning',
  lunch: 'Lunch',
  dinner: 'Dinner',
};

export type ServiceWindows = {
  morning_open: string;
  morning_close: string;
  lunch_open: string;
  lunch_close: string;
  dinner_open: string;
  dinner_close: string;
};

export function servicePeriodFor(time: string, windows: ServiceWindows): ServicePeriod | null {
  const m = minutes(time);
  if (m >= minutes(windows.morning_open) && m < minutes(windows.morning_close)) return 'morning';
  if (m >= minutes(windows.lunch_open) && m < minutes(windows.lunch_close)) return 'lunch';
  if (m >= minutes(windows.dinner_open) && m < minutes(windows.dinner_close)) return 'dinner';
  return null;
}

/** True when a full 60-minute visit fits entirely inside one service window. */
export function fitsServiceWindow(start: string, windows: ServiceWindows): boolean {
  const period = servicePeriodFor(start, windows);
  if (!period) return false;
  const end = minutes(start) + 60;
  const close =
    period === 'morning'
      ? minutes(windows.morning_close)
      : period === 'lunch'
        ? minutes(windows.lunch_close)
        : minutes(windows.dinner_close);
  return end <= close;
}

export function openServiceStarts(windows: ServiceWindows): string[] {
  const starts: string[] = [];
  const ranges: Array<[string, string]> = [
    [windows.morning_open, windows.morning_close],
    [windows.lunch_open, windows.lunch_close],
    [windows.dinner_open, windows.dinner_close],
  ];
  for (const [open, close] of ranges) {
    for (let m = minutes(open); m + 60 <= minutes(close); m += 30) starts.push(clock(m));
  }
  return starts;
}

export function locationLabel(category: string | null | undefined): string {
  if (!category) return '';
  return LOCATION_LABELS[category as LocationCategory] ?? category;
}

export function tableDisplayLabel(table: {
  table_number?: string | null;
  name?: string | null;
  location_category?: string | null;
} | null | undefined): string {
  if (!table) return '';
  const number = table.table_number?.trim() || table.name || '';
  const area = locationLabel(table.location_category);
  if (!number) return area;
  return area ? `Table ${number} · ${area}` : `Table ${number}`;
}
