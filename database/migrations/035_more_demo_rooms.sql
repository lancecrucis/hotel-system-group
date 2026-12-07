-- Additional demo categories. Each has a physical room so availability and booking work normally.
INSERT INTO room_types
  (name, description, public_rate, capacity, bed_type, bed_count, image_url,
   has_wifi, breakfast_included, special_amenities)
VALUES
  ('Courtyard King', 'A bright king room with a quiet corner to unwind.', 4700, 2, 'King', 1,
   '/images/rooms/deluxe-king-view.png', true, true, 'Courtyard view, lounge chair'),
  ('Twin Comfort', 'Two separate beds with room to settle in after a day out.', 3800, 2, 'Single', 2,
   '/images/rooms/deluxe-twin-view.png', true, false, 'Work desk, garden view'),
  ('Family Lounge Suite', 'Two beds and a shared lounge for an easy family stay.', 7400, 4, 'Queen', 2,
   '/images/rooms/family-suite-gallery.png', true, true, 'Living area, kitchenette'),
  ('Garden Family Room', 'Three beds and a welcoming sitting space for a larger family.', 9900, 6, 'Queen', 3,
   '/images/rooms/family-room-gallery.png', true, true, 'Garden view, lounge seating'),
  ('Blue Group Suite', 'A roomy three-bed suite with a relaxed blue palette.', 10600, 5, 'Queen', 3,
   '/images/rooms/blue-triple-suite-gallery.png', true, true, 'Balcony, lounge seating'),
  ('Navy Group Room', 'Three beds and a shared sitting area with calm navy accents.', 10900, 5, 'Queen', 3,
   '/images/rooms/navy-family-room-gallery.png', true, true, 'Lounge seating, garden view')
ON CONFLICT (name) DO NOTHING;

INSERT INTO rooms
  (room_number, room_type, description, price_per_night, capacity, bed_type, bed_count,
   status, image_url, has_wifi, breakfast_included, special_amenities, room_type_id)
SELECT demo.room_number, rt.name, rt.description, rt.public_rate, rt.capacity,
       rt.bed_type, rt.bed_count, 'available', rt.image_url, rt.has_wifi,
       rt.breakfast_included, rt.special_amenities, rt.id
FROM (VALUES
  ('501', 'Courtyard King'),
  ('502', 'Twin Comfort'),
  ('503', 'Family Lounge Suite'),
  ('504', 'Garden Family Room'),
  ('505', 'Blue Group Suite'),
  ('506', 'Navy Group Room')
) AS demo(room_number, type_name)
JOIN room_types rt ON rt.name = demo.type_name
ON CONFLICT (room_number) DO NOTHING;

INSERT INTO room_images(room_id, image_url, is_primary, display_order)
SELECT rm.id, photos.image_url, photos.display_order = 0, photos.display_order
FROM (VALUES
  ('501', '/images/rooms/deluxe-king-view.png', 0),
  ('501', '/images/rooms/deluxe-king.webp', 1),
  ('501', '/images/rooms/deluxe-king-gallery.png', 2),
  ('502', '/images/rooms/deluxe-twin-view.png', 0),
  ('502', '/images/rooms/deluxe-twin.webp', 1),
  ('503', '/images/rooms/family-suite-gallery.png', 0),
  ('503', '/images/rooms/family-suite-view.png', 1),
  ('503', '/images/rooms/family-suite.webp', 2),
  ('504', '/images/rooms/family-room-gallery.png', 0),
  ('504', '/images/rooms/family-room-402.png', 1),
  ('504', '/images/rooms/family-room-402-sage.png', 2),
  ('505', '/images/rooms/blue-triple-suite-gallery.png', 0),
  ('505', '/images/rooms/blue-triple-suite-403.png', 1),
  ('506', '/images/rooms/navy-family-room-gallery.png', 0),
  ('506', '/images/rooms/navy-family-room-404.png', 1)
) AS photos(room_number, image_url, display_order)
JOIN rooms rm ON rm.room_number = photos.room_number
WHERE NOT EXISTS (
  SELECT 1 FROM room_images existing
  WHERE existing.room_id = rm.id AND existing.image_url = photos.image_url
);
