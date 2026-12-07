-- Cash counting is optional for the demo's daily handover.
ALTER TABLE daily_closes ALTER COLUMN cash_counted DROP NOT NULL;
