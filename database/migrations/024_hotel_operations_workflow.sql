-- Track room turnover, staged deposits, and auditable refund requests.
ALTER TABLE rooms DROP CONSTRAINT IF EXISTS rooms_status_check;
ALTER TABLE rooms
  ADD CONSTRAINT rooms_status_check
  CHECK (status IN ('available','needs_preparation','maintenance','inactive'));

ALTER TABLE reservations
  ADD COLUMN IF NOT EXISTS deposit_amount numeric(12,2) NOT NULL DEFAULT 0
  CHECK (deposit_amount >= 0);

UPDATE reservations r
SET deposit_amount = LEAST(r.total_amount, h.price_per_night)
FROM hotel_reservations h
WHERE h.reservation_id = r.id AND r.deposit_amount = 0;

CREATE TABLE refund_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES reservations(id),
  ticket_reference text NOT NULL UNIQUE,
  requested_amount numeric(12,2) NOT NULL CHECK (requested_amount > 0),
  refund_reason text NOT NULL,
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','processing','completed','declined')),
  requested_by uuid REFERENCES users(id),
  reviewed_by uuid REFERENCES users(id),
  external_reference text NOT NULL DEFAULT '',
  review_note text NOT NULL DEFAULT '',
  requested_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refund_tickets_reservation_idx ON refund_tickets(reservation_id, requested_at DESC);
CREATE INDEX refund_tickets_status_idx ON refund_tickets(status, requested_at);

CREATE TABLE refund_ticket_allocations (
  ticket_id uuid NOT NULL REFERENCES refund_tickets(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL REFERENCES payments(id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (ticket_id, payment_id)
);

ALTER TABLE refunds
  ALTER COLUMN processed_by DROP NOT NULL,
  ALTER COLUMN processed_at DROP NOT NULL;
