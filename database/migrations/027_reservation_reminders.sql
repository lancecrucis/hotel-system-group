ALTER TABLE hotel_settings ADD COLUMN arrival_reminder_hours integer NOT NULL DEFAULT 24 CHECK (arrival_reminder_hours BETWEEN 1 AND 168);
ALTER TABLE restaurant_settings ADD COLUMN dining_reminder_hours integer NOT NULL DEFAULT 2 CHECK (dining_reminder_hours BETWEEN 1 AND 48);

CREATE TABLE reservation_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  reminder_type text NOT NULL CHECK (reminder_type IN ('hotel_arrival_24h','dining_2h')),
  scheduled_for timestamp NOT NULL,
  enqueued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(reservation_id,reminder_type)
);
CREATE INDEX reservation_reminders_scheduled_idx ON reservation_reminders(scheduled_for);
