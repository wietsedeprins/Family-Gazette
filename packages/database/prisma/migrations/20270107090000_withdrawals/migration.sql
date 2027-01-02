-- The online button to withdraw from a purchase.

-- How the subscription was just before this payment or present changed it, so that a withdrawal can
-- put it back. Null when there was none. Holds a plan and dates, and nothing about a person.
ALTER TABLE payments ADD COLUMN replaced jsonb;
ALTER TABLE gift_subscriptions ADD COLUMN replaced jsonb;

-- What somebody sent, as they wrote it: this is the proof for both sides. Anybody can send one,
-- also without an account, so nothing here is checked before it is kept.
CREATE TABLE withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  received_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  email citext NOT NULL,
  purchase text NOT NULL CHECK (char_length(purchase) BETWEEN 1 AND 200),
  -- The payment that it is about, when we found it. A payment is withdrawn from once.
  payment_id uuid UNIQUE REFERENCES payments(id),
  -- A person has to look at it: we did not find the payment, or cannot undo it by ourselves.
  by_hand boolean NOT NULL,
  acknowledged_at timestamptz,
  refund_asked_at timestamptz,
  review_mailed_at timestamptz,
  CONSTRAINT withdrawals_found CHECK (by_hand OR payment_id IS NOT NULL)
);
CREATE INDEX idx_withdrawals_received ON withdrawals(received_at);
CREATE INDEX idx_withdrawals_email ON withdrawals(email);

-- Never for the part of the API that works for one family, so no policy and no rights.
ALTER TABLE withdrawals ENABLE ROW LEVEL SECURITY;
