-- Sell room categories to guests; assign physical units at the desk.
CREATE TABLE room_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  public_rate numeric(12,2) NOT NULL CHECK (public_rate > 0),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 20),
  bed_type varchar(80) NOT NULL,
  bed_count integer NOT NULL CHECK (bed_count BETWEEN 1 AND 10),
  image_url text NOT NULL DEFAULT '',
  has_wifi boolean NOT NULL DEFAULT true,
  breakfast_included boolean NOT NULL DEFAULT false,
  special_amenities text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  rate_review_required boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO room_types(name,description,public_rate,capacity,bed_type,bed_count,image_url,has_wifi,breakfast_included,special_amenities,rate_review_required)
SELECT room_type,
       min(description),
       min(price_per_night),
       min(capacity),
       min(bed_type),
       min(bed_count),
       min(image_url),
       bool_and(has_wifi),
       bool_and(breakfast_included),
       min(special_amenities),
       count(DISTINCT price_per_night)>1 OR count(DISTINCT capacity)>1 OR count(DISTINCT bed_type)>1 OR count(DISTINCT bed_count)>1
FROM rooms GROUP BY room_type;

ALTER TABLE rooms ADD COLUMN room_type_id uuid REFERENCES room_types(id);
UPDATE rooms rm SET room_type_id=rt.id FROM room_types rt WHERE rt.name=rm.room_type;
ALTER TABLE rooms ALTER COLUMN room_type_id SET NOT NULL;
CREATE INDEX rooms_room_type_status_idx ON rooms(room_type_id,status,housekeeping_status);

ALTER TABLE hotel_reservations ALTER COLUMN room_id DROP NOT NULL;
ALTER TABLE hotel_reservations ADD COLUMN room_type_id uuid REFERENCES room_types(id);
UPDATE hotel_reservations h SET room_type_id=rm.room_type_id FROM rooms rm WHERE rm.id=h.room_id;
ALTER TABLE hotel_reservations ALTER COLUMN room_type_id SET NOT NULL;
ALTER TABLE hotel_reservations ADD COLUMN arrived_at timestamptz;

CREATE TABLE hotel_room_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES hotel_reservations(reservation_id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES rooms(id),
  assigned_by uuid REFERENCES users(id),
  reason text NOT NULL DEFAULT 'Pre-arrival assignment',
  assigned_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE INDEX hotel_room_assignment_reservation_idx ON hotel_room_assignments(reservation_id,assigned_at DESC);
INSERT INTO hotel_room_assignments(reservation_id,room_id,reason,released_at)
SELECT h.reservation_id,h.room_id,'Legacy assignment',
       CASE WHEN r.status IN ('confirmed','pending','checked_in') THEN NULL ELSE COALESCE(h.checked_out_at,r.updated_at) END
FROM hotel_reservations h JOIN reservations r ON r.id=h.reservation_id WHERE h.room_id IS NOT NULL;

ALTER TABLE hotel_settings
  ADD COLUMN late_checkout_hourly_rate numeric(12,2) NOT NULL DEFAULT 0 CHECK (late_checkout_hourly_rate>=0),
  ADD COLUMN max_late_checkout_hours integer NOT NULL DEFAULT 0 CHECK (max_late_checkout_hours BETWEEN 0 AND 24);
CREATE TABLE late_checkout_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES hotel_reservations(reservation_id) ON DELETE CASCADE,
  requested_hours integer NOT NULL CHECK (requested_hours BETWEEN 1 AND 24),
  requested_until timestamptz NOT NULL,
  approved_until timestamptz,
  fee_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (fee_amount>=0),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','declined','cancelled')),
  requested_by uuid REFERENCES users(id),
  reviewed_by uuid REFERENCES users(id),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX late_checkout_requests_status_idx ON late_checkout_requests(status,created_at);

CREATE TABLE room_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id),
  issue text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
  assigned_to uuid REFERENCES users(id),
  notes text NOT NULL DEFAULT '',
  opened_by uuid REFERENCES users(id),
  resolved_by uuid REFERENCES users(id),
  opened_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX room_maintenance_open_idx ON room_maintenance(status,opened_at DESC);

ALTER TABLE restaurant_reservations ADD COLUMN table_assignment_status text NOT NULL DEFAULT 'provisional'
  CHECK (table_assignment_status IN ('provisional','confirmed'));
ALTER TABLE restaurant_reservations ADD COLUMN table_assigned_by uuid REFERENCES users(id);
UPDATE restaurant_reservations SET table_assignment_status='confirmed',table_assigned_by=NULL WHERE table_id IS NOT NULL;
