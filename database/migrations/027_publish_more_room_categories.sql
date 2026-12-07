-- Publish four additional room categories in the guest room catalog.
UPDATE room_types
SET is_active = true, updated_at = now()
WHERE name = ANY(ARRAY['Garden Queen', 'Deluxe Twin', 'Balcony King', 'Junior Suite']);

UPDATE rooms
SET status = 'available'
WHERE room_type = ANY(ARRAY['Garden Queen', 'Deluxe Twin', 'Balcony King', 'Junior Suite'])
  AND status = 'inactive';

-- Keep the retired assistant suite and room E54 out of the guest catalog.
UPDATE room_types
SET is_active = false, updated_at = now()
WHERE name ILIKE 'Assistant Suite%';

UPDATE rooms
SET status = 'inactive'
WHERE room_number = 'E54' OR room_type ILIKE 'Assistant Suite%';
