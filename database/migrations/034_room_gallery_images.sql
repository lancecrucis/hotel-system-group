INSERT INTO room_images(room_id,image_url,is_primary,display_order)
SELECT rm.id, gallery.image_url, false, 2
FROM (VALUES
  ('201', '/images/rooms/deluxe-king-gallery.png'),
  ('301', '/images/rooms/family-suite-gallery.png'),
  ('302', '/images/rooms/family-suite-gallery.png'),
  ('402', '/images/rooms/family-room-gallery.png'),
  ('403', '/images/rooms/blue-triple-suite-gallery.png'),
  ('404', '/images/rooms/navy-family-room-gallery.png')
) AS gallery(room_number,image_url)
JOIN rooms rm ON rm.room_number=gallery.room_number
WHERE NOT EXISTS (
  SELECT 1 FROM room_images existing
  WHERE existing.room_id=rm.id AND existing.image_url=gallery.image_url
);
