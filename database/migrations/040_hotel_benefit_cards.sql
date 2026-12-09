CREATE TABLE hotel_benefit_cards (
  reservation_id uuid PRIMARY KEY REFERENCES hotel_reservations(reservation_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('senior', 'pwd')),
  image_data text NOT NULL CHECK (length(image_data) <= 750000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed')),
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz
);
