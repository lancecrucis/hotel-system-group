-- Migration 046: Xendit dynamic QR Ph for the staff checkout balance.
-- One row per QR code (Xendit payment request). Booking deposits keep using payment_sessions.
-- * At most one open QR per reservation (creating / pending / needs_review), so double clicks
--   and parallel desks cannot create two payable QR codes for the same balance.
-- * A QR becomes 'paid' only after Xendit's API confirmed the payment request (see checkout-qr.ts);
--   a paid QR can never change status, and one Xendit payment id is recorded once.
-- * Every status change pings the staff Socket.IO room (checkout_qr channel).
CREATE TABLE checkout_qr_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  reference_id text NOT NULL UNIQUE,
  payment_request_id text UNIQUE,
  payment_id text,
  qr_string text NOT NULL DEFAULT '',
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'PHP' CHECK (currency = 'PHP'),
  status text NOT NULL DEFAULT 'creating'
    CHECK (status IN ('creating','pending','paid','failed','expired','cancelled','needs_review')),
  failure_code text NOT NULL DEFAULT '',
  last_error text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_checked_at timestamptz,
  paid_at timestamptz
);
CREATE UNIQUE INDEX checkout_qr_payments_one_open ON checkout_qr_payments(reservation_id)
  WHERE status IN ('creating','pending','needs_review');
CREATE UNIQUE INDEX checkout_qr_payments_payment_id_key ON checkout_qr_payments(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX checkout_qr_payments_open_idx ON checkout_qr_payments(status, created_at) WHERE status IN ('creating','pending');
CREATE INDEX checkout_qr_payments_reservation_idx ON checkout_qr_payments(reservation_id, created_at DESC);

CREATE OR REPLACE FUNCTION protect_paid_checkout_qr() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'paid' AND NEW.status <> 'paid' THEN
    RAISE EXCEPTION 'A verified paid QR payment cannot change to %', NEW.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER checkout_qr_payments_paid_is_final
BEFORE UPDATE OF status ON checkout_qr_payments
FOR EACH ROW EXECUTE FUNCTION protect_paid_checkout_qr();

-- Live UI refresh: the payload only says which reservation to re-fetch; clients re-read the
-- status from the API, so nothing is trusted from the socket message itself.
CREATE OR REPLACE FUNCTION notify_checkout_qr() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status OR NEW.failure_code IS DISTINCT FROM OLD.failure_code THEN
    PERFORM pg_notify('checkout_qr', json_build_object('reservation_id', NEW.reservation_id, 'status', NEW.status)::text);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER checkout_qr_payments_notify
AFTER INSERT OR UPDATE ON checkout_qr_payments
FOR EACH ROW EXECUTE FUNCTION notify_checkout_qr();
