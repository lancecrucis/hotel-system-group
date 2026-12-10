-- Migration 043: online payments are confirmed only from verified Xendit status.
-- * needs_review: Xendit reported completion but amount, currency, reference or
--   payment id did not match; staff must review instead of auto-confirming.
-- * customer_returned_at / last_checked_at / last_verification_error: drive the
--   "Pending verification" state and the background reconciler.
-- * A paid session can never move back to another status (stale requests cannot revert it).
-- * One Xendit payment id can only be recorded once.
DO $$
DECLARE existing text;
BEGIN
  SELECT conname INTO existing FROM pg_constraint
   WHERE conrelid = 'payment_sessions'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) ILIKE '%status%';
  IF existing IS NOT NULL THEN
    EXECUTE format('ALTER TABLE payment_sessions DROP CONSTRAINT %I', existing);
  END IF;
END $$;
ALTER TABLE payment_sessions
  ADD CONSTRAINT payment_sessions_status_check
  CHECK (status IN ('pending','paid','failed','expired','needs_review'));

ALTER TABLE payment_sessions
  ADD COLUMN customer_returned_at timestamptz,
  ADD COLUMN last_checked_at timestamptz,
  ADD COLUMN last_verification_error text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX payment_sessions_payment_id_key ON payment_sessions(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX payment_sessions_reconcile_idx ON payment_sessions(status, created_at) WHERE status = 'pending';

CREATE OR REPLACE FUNCTION protect_paid_payment_session() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'paid' AND NEW.status <> 'paid' THEN
    RAISE EXCEPTION 'A verified paid payment session cannot change to %', NEW.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payment_sessions_paid_is_final
BEFORE UPDATE OF status ON payment_sessions
FOR EACH ROW EXECUTE FUNCTION protect_paid_payment_session();
