-- Xendit (Philippines) payment sessions for online hotel bookings.
CREATE TABLE payment_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'xendit' CHECK (provider = 'xendit'),
  payment_session_id text UNIQUE,
  payment_id text,
  payment_link_url text NOT NULL DEFAULT '',
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'PHP' CHECK (currency = 'PHP'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','expired')),
  channel text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX payment_sessions_status_idx ON payment_sessions(status);

-- Allow recording online payment channels against the existing payments ledger.
DO $$
DECLARE existing text;
BEGIN
  SELECT conname INTO existing
    FROM pg_constraint
   WHERE conrelid = 'payments'::regclass
     AND contype = 'c'
     AND pg_get_constraintdef(oid) ILIKE '%payment_method%';
  IF existing IS NOT NULL THEN
    EXECUTE format('ALTER TABLE payments DROP CONSTRAINT %I', existing);
  END IF;
END $$;
ALTER TABLE payments
  ADD CONSTRAINT payments_payment_method_check
  CHECK (payment_method IN ('cash','bank_transfer','external_card','gcash','maya','qr_ph','card','online'));
