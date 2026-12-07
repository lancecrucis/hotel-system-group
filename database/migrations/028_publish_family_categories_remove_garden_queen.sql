-- Publish the family and group room categories with their full size room photos.
UPDATE room_types
SET is_active = true,
    image_url = CASE name
      WHEN 'Family Suite' THEN '/images/rooms/family-suite-view.png'
      WHEN 'Family Room' THEN '/images/rooms/family-room-402.png'
      WHEN 'Blue Triple Suite' THEN '/images/rooms/blue-triple-suite-403.png'
      WHEN 'Navy Family Room' THEN '/images/rooms/navy-family-room-404.png'
      ELSE image_url
    END,
    updated_at = now()
WHERE name = ANY(ARRAY['Family Suite', 'Family Room', 'Blue Triple Suite', 'Navy Family Room']);

UPDATE rooms
SET status = 'available'
WHERE room_type = ANY(ARRAY['Family Suite', 'Family Room', 'Blue Triple Suite', 'Navy Family Room'])
  AND status = 'inactive';

-- Garden Queen is removed from the public catalog.
UPDATE room_types
SET is_active = false, updated_at = now()
WHERE name = 'Garden Queen';

UPDATE rooms
SET status = 'inactive'
WHERE room_type = 'Garden Queen';
