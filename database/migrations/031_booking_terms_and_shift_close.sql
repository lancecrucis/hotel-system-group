ALTER TABLE hotel_reservations ADD COLUMN policy_version text, ADD COLUMN quoted_check_in_time time,
 ADD COLUMN quoted_notice_hours integer, ADD COLUMN quoted_tax_rate numeric(5,2), ADD COLUMN quoted_service_rate numeric(5,2),
 ADD COLUMN guarantee_reason text, ADD COLUMN terms_acknowledged_at timestamptz;
ALTER TABLE restaurant_reservations ADD COLUMN external_check_reference text;
ALTER TABLE room_maintenance ADD COLUMN starts_on date NOT NULL DEFAULT CURRENT_DATE, ADD COLUMN ends_on date, ADD CHECK (ends_on IS NULL OR ends_on>starts_on);
UPDATE room_maintenance SET starts_on=(opened_at AT TIME ZONE 'Asia/Manila')::date;
CREATE TABLE daily_closes (business_date date PRIMARY KEY, signed_by uuid NOT NULL REFERENCES users(id), signed_at timestamptz NOT NULL DEFAULT now(),
 cash_counted numeric(12,2) NOT NULL CHECK(cash_counted>=0), handover text NOT NULL, snapshot jsonb NOT NULL);
ALTER TABLE reservations ADD COLUMN benefit jsonb;
