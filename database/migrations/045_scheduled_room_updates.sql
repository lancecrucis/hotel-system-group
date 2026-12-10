-- Migration 045: scheduled room updates.
-- Admins can schedule a room's nightly rate, capacity, amenities, or status to change on a
-- future date. Rate, capacity, and amenities belong to the room category (shared by every room
-- of that type), and status belongs to the one room. A background job applies the change on its
-- effective date. Until then, quotes and availability use the scheduled values for each night
-- on or after that date. Existing reservations keep the totals they were booked at.
CREATE TABLE room_scheduled_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  room_type_id uuid NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  -- First night the new values apply to (Asia/Manila date).
  effective_date date NOT NULL,
  -- Only the fields that change, e.g. {"price_per_night": 3500, "capacity": 3}.
  changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'object' AND changes <> '{}'::jsonb),
  -- Values when the change was scheduled (or last edited); replaced with the values it
  -- actually overwrote when it is applied.
  previous_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'cancelled', 'failed')),
  failure_reason text,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  cancelled_by uuid REFERENCES users(id),
  cancelled_at timestamptz
);
CREATE UNIQUE INDEX room_scheduled_changes_one_per_room_day
  ON room_scheduled_changes(room_id, effective_date) WHERE status = 'pending';
CREATE INDEX room_scheduled_changes_pending_type
  ON room_scheduled_changes(room_type_id, effective_date) WHERE status = 'pending';

-- The booked rate of each night, kept for the record (subtotal = sum of these).
ALTER TABLE hotel_reservations ADD COLUMN nightly_rates jsonb;

-- Values in force for a given night: the latest pending change effective on or before that
-- night, otherwise the current value. Applied changes are already in the current value.
CREATE OR REPLACE FUNCTION room_type_rate_on(p_type uuid, p_day date) RETURNS numeric
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT (s.changes->>'price_per_night')::numeric FROM room_scheduled_changes s
      WHERE s.room_type_id = p_type AND s.status = 'pending' AND s.changes ? 'price_per_night'
        AND s.effective_date <= p_day
      ORDER BY s.effective_date DESC LIMIT 1),
    (SELECT public_rate FROM room_types WHERE id = p_type));
$$;

CREATE OR REPLACE FUNCTION room_capacity_on(p_room uuid, p_day date) RETURNS integer
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT (s.changes->>'capacity')::int FROM room_scheduled_changes s JOIN rooms rm ON rm.room_type_id = s.room_type_id
      WHERE rm.id = p_room AND s.status = 'pending' AND s.changes ? 'capacity' AND s.effective_date <= p_day
      ORDER BY s.effective_date DESC LIMIT 1),
    (SELECT capacity FROM rooms WHERE id = p_room));
$$;

CREATE OR REPLACE FUNCTION room_type_capacity_on(p_type uuid, p_day date) RETURNS integer
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT (s.changes->>'capacity')::int FROM room_scheduled_changes s
      WHERE s.room_type_id = p_type AND s.status = 'pending' AND s.changes ? 'capacity' AND s.effective_date <= p_day
      ORDER BY s.effective_date DESC LIMIT 1),
    (SELECT capacity FROM room_types WHERE id = p_type));
$$;

CREATE OR REPLACE FUNCTION room_status_on(p_room uuid, p_day date) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT s.changes->>'status' FROM room_scheduled_changes s
      WHERE s.room_id = p_room AND s.status = 'pending' AND s.changes ? 'status' AND s.effective_date <= p_day
      ORDER BY s.effective_date DESC LIMIT 1),
    (SELECT status FROM rooms WHERE id = p_room));
$$;

-- Price changes do not touch the columns the 042 triggers watch, so ping open room pages,
-- calendars, and the admin list whenever a scheduled update is added, edited, applied, or cancelled.
CREATE TRIGGER room_scheduled_changes_availability
AFTER INSERT OR UPDATE OR DELETE ON room_scheduled_changes
FOR EACH ROW EXECUTE FUNCTION publish_hotel_availability();
