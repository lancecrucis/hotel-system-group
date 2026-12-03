-- Table location + display number for guest-facing seating info.
ALTER TABLE dining_tables
  ADD COLUMN IF NOT EXISTS table_number text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS location_category text NOT NULL DEFAULT 'west_wing';

ALTER TABLE dining_tables DROP CONSTRAINT IF EXISTS dining_tables_location_category_check;
ALTER TABLE dining_tables ADD CONSTRAINT dining_tables_location_category_check
  CHECK (location_category IN ('west_wing', 'east_wing', 'terrace', 'private'));

-- Display number defaults from existing names (T01 → 01, T12 → 12).
UPDATE dining_tables
SET table_number = CASE
  WHEN table_number <> '' THEN table_number
  WHEN name ~ '^T[0-9]+$' THEN ltrim(substring(name from 2), '0')
  ELSE name
END
WHERE table_number = '';

-- Seed floor plan: small rounds west, squares east, large tables terrace, banquet private.
UPDATE dining_tables SET location_category = 'west_wing'  WHERE name IN ('T01', 'T02', 'T03', 'T04');
UPDATE dining_tables SET location_category = 'east_wing'  WHERE name IN ('T05', 'T06', 'T07', 'T08', 'T09');
UPDATE dining_tables SET location_category = 'terrace'    WHERE name IN ('T10', 'T11', 'T12');
UPDATE dining_tables SET location_category = 'private'    WHERE name IN ('TEST-PRIVATE', 'BANQUET');

-- Morning / lunch / dinner service windows (gap between lunch and dinner is closed).
ALTER TABLE restaurant_settings
  ADD COLUMN IF NOT EXISTS morning_open time NOT NULL DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS morning_close time NOT NULL DEFAULT '11:00',
  ADD COLUMN IF NOT EXISTS lunch_open time NOT NULL DEFAULT '11:00',
  ADD COLUMN IF NOT EXISTS lunch_close time NOT NULL DEFAULT '15:00',
  ADD COLUMN IF NOT EXISTS dinner_open time NOT NULL DEFAULT '17:00',
  ADD COLUMN IF NOT EXISTS dinner_close time NOT NULL DEFAULT '22:00';

ALTER TABLE restaurant_settings DROP CONSTRAINT IF EXISTS restaurant_settings_service_windows_check;
ALTER TABLE restaurant_settings ADD CONSTRAINT restaurant_settings_service_windows_check CHECK (
  morning_open < morning_close
  AND lunch_open < lunch_close
  AND dinner_open < dinner_close
  AND morning_close <= lunch_open
  AND lunch_close <= dinner_open
);

ALTER TABLE restaurant_reservations
  ADD COLUMN IF NOT EXISTS service_period text NOT NULL DEFAULT 'dinner';

ALTER TABLE restaurant_reservations DROP CONSTRAINT IF EXISTS restaurant_reservations_service_period_check;
ALTER TABLE restaurant_reservations ADD CONSTRAINT restaurant_reservations_service_period_check
  CHECK (service_period IN ('morning', 'lunch', 'dinner'));

-- Backfill existing bookings from start time against default windows.
UPDATE restaurant_reservations
SET service_period = CASE
  WHEN start_time >= '08:00' AND start_time < '11:00' THEN 'morning'
  WHEN start_time >= '11:00' AND start_time < '15:00' THEN 'lunch'
  ELSE 'dinner'
END;

CREATE INDEX IF NOT EXISTS restaurant_reservations_service_period_idx
  ON restaurant_reservations (reservation_date, service_period, start_time);
