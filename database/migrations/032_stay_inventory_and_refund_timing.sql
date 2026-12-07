ALTER TABLE hotel_reservations
  ADD COLUMN inventory_room_id uuid REFERENCES rooms(id) ON DELETE SET NULL;

UPDATE hotel_reservations SET inventory_room_id = room_id WHERE room_id IS NOT NULL;

CREATE INDEX hotel_inventory_room_dates
  ON hotel_reservations(inventory_room_id, check_in, check_out);

ALTER TABLE refund_tickets ADD COLUMN processing_started_at timestamptz;
