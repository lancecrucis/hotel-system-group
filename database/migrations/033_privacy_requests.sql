CREATE TABLE privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_reference text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  request_type text NOT NULL CHECK (request_type IN ('access','correction','erasure','objection')),
  details text NOT NULL CHECK (char_length(details) BETWEEN 10 AND 1000),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','in_review','resolved','declined')),
  response_note text,
  handled_by uuid REFERENCES users(id),
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX privacy_requests_one_open_per_type ON privacy_requests(user_id,request_type)
  WHERE status IN ('submitted','in_review');
CREATE INDEX privacy_requests_queue_idx ON privacy_requests(status,created_at);
CREATE INDEX privacy_requests_user_idx ON privacy_requests(user_id,created_at DESC);
