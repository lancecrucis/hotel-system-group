-- Split the generic staff role into two desks: hotel and restaurant.
DO $$
DECLARE existing text;
BEGIN
  SELECT conname INTO existing
    FROM pg_constraint
   WHERE conrelid = 'users'::regclass
     AND contype = 'c'
     AND pg_get_constraintdef(oid) ILIKE '%role%';
  IF existing IS NOT NULL THEN
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', existing);
  END IF;
END $$;
UPDATE users SET role='hotel_staff' WHERE role='staff';
ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('customer','hotel_staff','restaurant_staff','admin'));
