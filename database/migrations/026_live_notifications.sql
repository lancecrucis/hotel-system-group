-- Deliver newly stored notices only after their transaction commits.
CREATE OR REPLACE FUNCTION publish_reservation_notification() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('reservation_notifications', NEW.id::text);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reservation_notification_inserted
AFTER INSERT ON notifications
FOR EACH ROW EXECUTE FUNCTION publish_reservation_notification();
