-- Preserve rooms previously marked out of order using the room's operational status.
UPDATE rooms
SET status = 'maintenance'
WHERE status = 'available'
  AND housekeeping_status = 'out_of_order';
