import { minutes, clock } from './capacity.js';

export type LocationCategory = 'west_wing' | 'east_wing' | 'terrace' | 'private';

export const LOCATION_CATEGORIES: LocationCategory[] = ['west_wing', 'east_wing', 'terrace', 'private'];

export const LOCATION_LABELS: Record<LocationCategory, string> = {
  west_wing: 'West Wing',
  east_wing: 'East Wing',
  terrace: 'Terrace',
  private: 'Private',
};

/** Operating hours plus the default length of one table reservation. */
export type OperatingHours = {
  opening_time: string;
  closing_time: string;
  reservation_duration_minutes: number;
};

/** True when a reservation of the configured length fits inside operating hours. */
export function fitsOperatingHours(start: string, hours: OperatingHours): boolean {
  const begin = minutes(start);
  return begin >= minutes(hours.opening_time) && begin + Number(hours.reservation_duration_minutes) <= minutes(hours.closing_time);
}

/** Bookable start times every 30 minutes that still fit a full reservation before closing. */
export function openStartTimes(hours: OperatingHours): string[] {
  const lastStart = minutes(hours.closing_time) - Number(hours.reservation_duration_minutes);
  const starts: string[] = [];
  for (let m = minutes(hours.opening_time); m <= lastStart; m += 30) starts.push(clock(m));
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
