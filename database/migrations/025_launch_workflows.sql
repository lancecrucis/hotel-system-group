-- Align room sellability with housekeeping and add the launch billing/account controls.
UPDATE rooms
SET status = CASE
  WHEN housekeeping_status = 'out_of_order' THEN 'maintenance'
  WHEN status = 'available' AND housekeeping_status IN ('dirty','cleaning') THEN 'needs_preparation'
  ELSE status
END
WHERE housekeeping_status = 'out_of_order'
   OR (status = 'available' AND housekeeping_status IN ('dirty','cleaning'));

ALTER TABLE rooms
  ADD CONSTRAINT rooms_available_housekeeping_check
  CHECK (status <> 'available' OR housekeeping_status IN ('clean','inspected'));

ALTER TABLE users ADD COLUMN is_active boolean NOT NULL DEFAULT true;

ALTER TABLE restaurant_settings
  ADD COLUMN tax_rate numeric(5,2) NOT NULL DEFAULT 12 CHECK (tax_rate BETWEEN 0 AND 100),
  ADD COLUMN service_fee_rate numeric(5,2) NOT NULL DEFAULT 10 CHECK (service_fee_rate BETWEEN 0 AND 100);

ALTER TABLE restaurant_reservations
  ADD COLUMN check_note text NOT NULL DEFAULT '',
  ADD COLUMN check_updated_by uuid REFERENCES users(id),
  ADD COLUMN check_updated_at timestamptz;

CREATE TABLE email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient text NOT NULL,
  subject text NOT NULL,
  text_body text NOT NULL,
  html_body text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX email_outbox_due_idx ON email_outbox(status,next_attempt_at) WHERE status IN ('pending','failed');
