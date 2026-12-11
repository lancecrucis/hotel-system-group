export interface User {
  id: string;
  role: 'customer' | 'hotel_staff' | 'restaurant_staff' | 'admin';
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string;
  date_of_birth?: string | null;
  profile_image?: string | null;
  is_active?: boolean;
  email_verified_at?: string | null;
}
export interface SupportTicket {
  id: string;
  ticket_reference: string;
  kind: 'complaint' | 'feedback';
  category: 'general' | 'billing' | 'service' | 'room' | 'dining' | 'staff' | 'other';
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved' | 'dismissed';
  resolution_note: string;
  created_at: string;
  updated_at: string;
  reservation_id?: string | null;
  reservation_reference?: string | null;
  contact_name?: string;
  contact_email?: string;
  handled_first_name?: string | null;
  handled_last_name?: string | null;
}
export interface Room {
  id: string;
  room_type_id?: string;
  room_number: string;
  room_type: string;
  description: string;
  price_per_night: string;
  capacity: number;
  bed_type: string;
  bed_count: number;
  status: string;
  housekeeping_status?: 'clean' | 'inspected' | 'dirty' | 'cleaning' | 'out_of_order';
  front_desk_status?: string;
  image_url: string;
  has_wifi: boolean;
  breakfast_included: boolean;
  special_amenities: string;
  inventory_count?: number;
  rate_review_required?: boolean;
  rating: number;
  rating_count: number;
  available: boolean;
  quote?: { subtotal:number; tax:number; serviceFee:number; discount:number; vatExempt:number; total:number; deposit:number; cutoff:string; policyVersion:string; key:string; nightlyRates?: number[] };
  /** Scheduled category changes in the next 90 days (customer room pages). */
  upcoming_changes?: UpcomingRoomChange[];
  availability_reason?: 'unavailable' | 'fully_booked' | 'rate_review' | 'capacity' | null;
  images: { image_url: string }[];
}
export interface UpcomingRoomChange {
  effective_date: string;
  price_per_night?: number;
  capacity?: number;
  special_amenities?: string;
  has_wifi?: boolean;
  breakfast_included?: boolean;
}
export type ScheduledRoomValues = { price_per_night?: number; capacity?: number; special_amenities?: string; has_wifi?: boolean; breakfast_included?: boolean; status?: 'available' | 'maintenance' | 'inactive' };
export interface ScheduledRoomChange {
  id: string;
  room_id: string;
  room_type_id: string;
  room_number: string;
  room_type: string;
  effective_date: string;
  changes: ScheduledRoomValues;
  previous_values: Record<string, unknown>;
  current_values: Record<string, unknown>;
  status: 'pending' | 'applied' | 'cancelled' | 'failed';
  failure_reason: string | null;
  scheduled_by: string;
  created_at: string;
  applied_at: string | null;
}
export interface Reservation {
  id: string;
  user_id: string | null;
  created_by: string | null;
  booking_source: 'online' | 'walk_in' | 'phone' | 'staff';
  reservation_type: 'hotel' | 'restaurant';
  status: string;
  total_amount: string;
  deposit_amount: string;
  subtotal_amount: string;
  tax_amount: string;
  service_fee_amount: string;
  benefit?: {kind:'senior'|'pwd';eligible_count:number;discount_amount:number;vat_exempt_amount:number;source:'external_pos'|'uploaded_card';external_reference?:string}|null;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  reservation_reference: string;
  created_at: string;
  hold_expires_at: string | null;
  /** Expected local times (Asia/Manila, YYYY-MM-DDTHH:MM) from /hotel/operations. */
  schedule?: { expected_check_in: string; expected_check_out: string } | null;
  /** Verified online payment state (null when the booking has no online payment). */
  online_payment_state?: 'paid' | 'pending_verification' | 'awaiting_payment' | 'expired' | 'failed' | null;
  /** Fixed 20-minute payment deadline and one-time grace, from the server. */
  payment_deadline_at?: string | null;
  payment_grace_until?: string | null;
  /** Xendit checkout link, present only while the booking can still be paid. */
  online_payment_link?: string | null;
  paid_amount: string;
  dining_check_status?: string | null;
  refunded_amount: string;
  cancellation_reason: string | null;
  hotel: {
    room_number: string | null;
    room_type: string;
    image_url: string;
    room_id: string | null;
    room_type_id: string;
    room_status: string;
    housekeeping_status: 'clean' | 'inspected' | 'dirty' | 'cleaning' | 'out_of_order' | null;
    cancellation_cutoff?: string;
    /** Expected check-in time (HH:MM, Manila) quoted for this stay. */
    arrival_time?: string | null;
    check_in: string;
    check_out: string;
    guest_count: number;
    price_per_night: string;
    special_requests: string;
    checked_in_at: string | null;
    checked_out_at: string | null;
    arrived_at?: string | null;
    inventory_room_id?: string | null;
  } | null;
  restaurant: {
    external_check_reference?: string;
    reservation_date: string;
    start_time: string;
    end_time: string;
    guest_count: number;
    table_name: string | null;
    table_shape: string | null;
    table_number?: string | null;
    location_category?: string | null;
    special_requests: string;
    arrived_at: string | null;
    seated_at: string | null;
    completed_at: string | null;
    table_assignment_status?: 'provisional' | 'confirmed';
  } | null;
}
export interface HotelOperations {
  today: string;
  arrivals: Reservation[];
  assignment_queue: Reservation[];
  maintenance:Array<{id:string;issue:string;status:'open'|'in_progress';opened_at:string;room_id:string;room_number:string;room_type:string}>;
  occupied: Reservation[];
  departures: Reservation[];
  holds: Reservation[];
  needs_cleaning: Array<{
    id: string;
    room_number: string;
    room_type: string;
    housekeeping_status: 'clean' | 'inspected' | 'dirty' | 'cleaning' | 'out_of_order';
    reservation_id: string | null;
    contact_name: string | null;
    reservation_reference: string | null;
    checked_out_at: string | null;
  }>;
  room_counts: Record<string, number>;
}
export interface HotelSettings {
  check_in_time: string;
  check_out_time: string;
  cancellation_notice_hours: number;
  no_show_grace_minutes: number;
  tax_rate: string | number;
  service_fee_rate: string | number;
  late_checkout_hourly_rate: string | number;
  max_late_checkout_hours: number;
  arrival_reminder_hours: number;
  updated_at: string;
}
export interface Invoice {
  id: string;
  reservation_id: string;
  invoice_number: string;
  subtotal_amount: string;
  tax_amount: string;
  service_fee_amount: string;
  total_amount: string;
  status: 'issued' | 'paid' | 'void';
  issued_at: string;
  paid_at: string | null;
}
export interface Payment {
  id: string;
  amount: string;
  payment_method: string;
  payment_status: string;
  transaction_reference: string;
  paid_at: string;
}
export interface RefundTicket {
  id: string;
  reservation_id: string;
  ticket_reference: string;
  requested_amount: string;
  refund_reason: string;
  status: 'requested' | 'processing' | 'completed' | 'declined';
  external_reference: string;
  review_note: string;
  requested_at: string;
  processed_at: string | null;
  allocations: { payment_id: string; amount: string }[];
}
export interface Refund {
  id: string;
  payment_id: string;
  refund_amount: string;
  refund_reason: string;
  refund_reference: string;
  processed_at: string;
}
export interface Detail {
  reservation: Reservation;
  benefit_card: {kind:'senior'|'pwd';status:'pending'|'reviewed';uploaded_at:string;reviewed_at:string|null}|null;
  history: {
    id: string;
    new_status: string;
    reason: string;
    changed_at: string;
    changed_by_name: string | null;
  }[];
  payments: Payment[];
  refunds: Refund[];
  refund_tickets: RefundTicket[];
  late_checkout_requests: Array<{ id:string; requested_hours:number; requested_until:string; fee_amount:string; status:'requested'|'approved'|'declined'|'cancelled'; note:string }>;
  allowed_actions: string[];
}
export interface Settings {
  max_capacity: number;
  max_guest_per_booking: number;
  opening_time: string;
  closing_time: string;
  reservation_duration_minutes: number;
  tax_rate: string | number;
  service_fee_rate: string | number;
  dining_reminder_hours: number;
  updated_at: string;
}
export type LocationCategory = 'west_wing' | 'east_wing' | 'terrace' | 'private';
export interface DiningTable {
  id: string;
  name: string;
  shape: 'round' | 'square' | 'rectangle';
  capacity: number;
  table_number: string;
  location_category: LocationCategory;
  active: boolean;
  updated_at: string;
}
export const LOCATION_LABELS: Record<LocationCategory, string> = {
  west_wing: 'West Wing',
  east_wing: 'East Wing',
  terrace: 'Terrace',
  private: 'Private',
};
export function tableDisplayLabel(table: {
  table_number?: string | null;
  name?: string | null;
  location_category?: string | null;
} | null | undefined): string {
  if (!table) return '';
  const number = table.table_number?.trim() || table.name || '';
  const area = table.location_category ? LOCATION_LABELS[table.location_category as LocationCategory] ?? table.location_category : '';
  if (!number) return area;
  return area ? `Table ${number} · ${area}` : `Table ${number}`;
}
export interface Notice {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
  reservation_id: string | null;
}
