-- Reservations are time-based: drop the morning / lunch / dinner meal categories
-- and keep a single configurable reservation length instead.
ALTER TABLE restaurant_reservations DROP CONSTRAINT IF EXISTS restaurant_reservations_service_period_check;
DROP INDEX IF EXISTS restaurant_reservations_service_period_idx;
ALTER TABLE restaurant_reservations DROP COLUMN IF EXISTS service_period;

ALTER TABLE restaurant_settings DROP CONSTRAINT IF EXISTS restaurant_settings_service_windows_check;
ALTER TABLE restaurant_settings
  DROP COLUMN IF EXISTS morning_open,
  DROP COLUMN IF EXISTS morning_close,
  DROP COLUMN IF EXISTS lunch_open,
  DROP COLUMN IF EXISTS lunch_close,
  DROP COLUMN IF EXISTS dinner_open,
  DROP COLUMN IF EXISTS dinner_close;

-- Default length of one table reservation (start time + duration = end time).
ALTER TABLE restaurant_settings
  ADD COLUMN IF NOT EXISTS reservation_duration_minutes integer NOT NULL DEFAULT 120
  CHECK (reservation_duration_minutes BETWEEN 15 AND 600);
