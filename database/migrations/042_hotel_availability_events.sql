-- Ping the API after a commit changes room availability, so open calendars refresh.
-- The fixed payload means Postgres sends at most one ping per transaction.
CREATE OR REPLACE FUNCTION publish_hotel_availability() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('hotel_availability', 'changed');
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Stays: new, removed, re-dated, or assigned to a different room.
CREATE TRIGGER hotel_reservations_availability_insert_delete
AFTER INSERT OR DELETE ON hotel_reservations
FOR EACH ROW EXECUTE FUNCTION publish_hotel_availability();
CREATE TRIGGER hotel_reservations_availability_update
AFTER UPDATE OF check_in, check_out, room_id, inventory_room_id, room_type_id ON hotel_reservations
FOR EACH ROW WHEN (OLD.check_in IS DISTINCT FROM NEW.check_in OR OLD.check_out IS DISTINCT FROM NEW.check_out
  OR OLD.room_id IS DISTINCT FROM NEW.room_id OR OLD.inventory_room_id IS DISTINCT FROM NEW.inventory_room_id
  OR OLD.room_type_id IS DISTINCT FROM NEW.room_type_id)
EXECUTE FUNCTION publish_hotel_availability();

-- Hotel bookings: confirmed, cancelled, expired hold, checked in/out, or hold extended.
CREATE TRIGGER reservations_hotel_availability_update
AFTER UPDATE OF status, hold_expires_at ON reservations
FOR EACH ROW WHEN (NEW.reservation_type = 'hotel' AND (OLD.status IS DISTINCT FROM NEW.status
  OR OLD.hold_expires_at IS DISTINCT FROM NEW.hold_expires_at))
EXECUTE FUNCTION publish_hotel_availability();

-- Rooms: added, removed, taken out of service, or moved to another category or capacity.
CREATE TRIGGER rooms_availability_insert_delete
AFTER INSERT OR DELETE ON rooms
FOR EACH ROW EXECUTE FUNCTION publish_hotel_availability();
CREATE TRIGGER rooms_availability_update
AFTER UPDATE OF status, capacity, room_type_id ON rooms
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.capacity IS DISTINCT FROM NEW.capacity
  OR OLD.room_type_id IS DISTINCT FROM NEW.room_type_id)
EXECUTE FUNCTION publish_hotel_availability();

-- Maintenance windows block rooms.
CREATE TRIGGER room_maintenance_availability
AFTER INSERT OR UPDATE OR DELETE ON room_maintenance
FOR EACH ROW EXECUTE FUNCTION publish_hotel_availability();

-- Categories: hidden or sent for rate review.
CREATE TRIGGER room_types_availability_update
AFTER UPDATE OF is_active, rate_review_required ON room_types
FOR EACH ROW WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active
  OR OLD.rate_review_required IS DISTINCT FROM NEW.rate_review_required)
EXECUTE FUNCTION publish_hotel_availability();
