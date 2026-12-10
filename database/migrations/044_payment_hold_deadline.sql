-- Migration 044: fixed 20-minute payment deadline with a one-time, verified 5-minute grace.
-- * payment_deadline_at: set once when checkout starts; refreshing, going back, or reopening
--   Xendit can never move it (enforced below).
-- * grace_granted_at / grace_until / grace_evidence: a one-time 5-minute extension, granted
--   only when an authenticated Xendit webhook shows a payment attempt before the deadline.
-- Reservations themselves are never deleted: expired holds stay for history and audits.
ALTER TABLE payment_sessions
  ADD COLUMN payment_deadline_at timestamptz,
  ADD COLUMN grace_granted_at timestamptz,
  ADD COLUMN grace_until timestamptz,
  ADD COLUMN grace_evidence text NOT NULL DEFAULT '';

-- Existing sessions: the deadline was the booking hold (or 35 minutes for old rows).
UPDATE payment_sessions ps
   SET payment_deadline_at = coalesce(r.hold_expires_at, ps.created_at + interval '35 minutes')
  FROM reservations r
 WHERE r.id = ps.reservation_id;

CREATE OR REPLACE FUNCTION protect_payment_deadline() RETURNS trigger AS $$
BEGIN
  IF OLD.payment_deadline_at IS NOT NULL AND NEW.payment_deadline_at IS DISTINCT FROM OLD.payment_deadline_at THEN
    RAISE EXCEPTION 'The payment deadline cannot be changed once set';
  END IF;
  IF OLD.grace_granted_at IS NOT NULL AND (NEW.grace_granted_at IS DISTINCT FROM OLD.grace_granted_at
       OR NEW.grace_until IS DISTINCT FROM OLD.grace_until) THEN
    RAISE EXCEPTION 'The payment grace period can be granted only once';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payment_sessions_deadline_is_fixed
BEFORE UPDATE OF payment_deadline_at, grace_granted_at, grace_until ON payment_sessions
FOR EACH ROW EXECUTE FUNCTION protect_payment_deadline();
