ALTER TABLE complaints ADD COLUMN ticket_reference text;
UPDATE complaints SET ticket_reference = 'TKT-' || upper(substr(replace(id::text, '-', ''), 1, 12));
ALTER TABLE complaints ALTER COLUMN ticket_reference SET NOT NULL;
ALTER TABLE complaints ADD CONSTRAINT complaints_ticket_reference_key UNIQUE (ticket_reference);

ALTER TABLE complaints ADD COLUMN kind text NOT NULL DEFAULT 'complaint'
  CHECK (kind IN ('complaint', 'feedback'));
ALTER TABLE complaints ADD COLUMN subject varchar(140) NOT NULL DEFAULT 'Guest concern';
CREATE INDEX complaints_reporter_created_idx ON complaints(reporter_id, created_at DESC);
