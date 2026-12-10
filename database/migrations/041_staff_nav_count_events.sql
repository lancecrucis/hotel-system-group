-- Ping the API after a commit changes anything the staff sidebar counts.
-- The payload is a fixed word, so Postgres sends at most one ping per transaction.
-- Staff browsers then refetch /api/staff/nav-counts, which applies their desk permissions.
CREATE OR REPLACE FUNCTION publish_staff_nav_counts() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('staff_nav_counts', 'changed');
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Reservations: new, removed, or status changed (confirmed, arrived, seated, checked out, expired...).
CREATE TRIGGER reservations_nav_counts_insert_delete
AFTER INSERT OR DELETE ON reservations
FOR EACH ROW EXECUTE FUNCTION publish_staff_nav_counts();
CREATE TRIGGER reservations_nav_counts_status
AFTER UPDATE OF status ON reservations
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION publish_staff_nav_counts();

-- Hotel stays: arrival and departure counts depend on the dates.
CREATE TRIGGER hotel_reservations_nav_counts_dates
AFTER UPDATE OF check_in, check_out ON hotel_reservations
FOR EACH ROW WHEN (OLD.check_in IS DISTINCT FROM NEW.check_in OR OLD.check_out IS DISTINCT FROM NEW.check_out)
EXECUTE FUNCTION publish_staff_nav_counts();

-- Rooms: the cleanup count follows the room status.
CREATE TRIGGER rooms_nav_counts_insert_delete
AFTER INSERT OR DELETE ON rooms
FOR EACH ROW EXECUTE FUNCTION publish_staff_nav_counts();
CREATE TRIGGER rooms_nav_counts_status
AFTER UPDATE OF status ON rooms
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION publish_staff_nav_counts();

-- Refund tickets: open tickets are requested or processing.
CREATE TRIGGER refund_tickets_nav_counts_insert_delete
AFTER INSERT OR DELETE ON refund_tickets
FOR EACH ROW EXECUTE FUNCTION publish_staff_nav_counts();
CREATE TRIGGER refund_tickets_nav_counts_status
AFTER UPDATE OF status ON refund_tickets
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION publish_staff_nav_counts();
