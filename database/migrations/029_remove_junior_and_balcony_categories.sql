UPDATE room_types
SET is_active = false, updated_at = now()
WHERE name = ANY(ARRAY['Junior Suite', 'Balcony King']);

UPDATE rooms
SET status = 'inactive'
WHERE room_type = ANY(ARRAY['Junior Suite', 'Balcony King']);

