DELETE FROM rooms rm
WHERE rm.room_type = 'Junior Suite'
  AND NOT EXISTS (SELECT 1 FROM hotel_reservations h WHERE h.room_id = rm.id);
