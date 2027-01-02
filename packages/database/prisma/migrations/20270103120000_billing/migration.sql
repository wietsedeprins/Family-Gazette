-- Nothing in the product could take money before, but tests may have left rows. What they lack
-- cannot be guessed.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM payments) OR EXISTS (SELECT 1 FROM gift_subscriptions) THEN
    RAISE EXCEPTION 'payments or gift_subscriptions hold rows that no version of the product made. Look at them first.';
  END IF;
END $$;

ALTER TABLE subscriptions
  ADD COLUMN currency char(3) NOT NULL DEFAULT 'EUR',
  -- What the current period is worth. The unused part counts when someone takes a larger plan.
  ADD COLUMN period_amount_minor integer NOT NULL DEFAULT 0 CHECK (period_amount_minor >= 0),
  -- The day of the month on which it started, which a short month would forget.
  ADD COLUMN anchor_day integer NOT NULL DEFAULT 1 CHECK (anchor_day BETWEEN 1 AND 31),
  ADD COLUMN cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN next_plan_code text,
  ADD COLUMN next_interval text CHECK (next_interval IN ('month','year')),
  -- Who paid last, and who hears that a payment failed.
  ADD COLUMN paid_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN past_due_since timestamptz,
  ADD COLUMN failed_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN next_attempt_at timestamptz,
  ADD COLUMN past_due_mailed_at timestamptz,
  ADD COLUMN ended_at timestamptz,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT subscriptions_next CHECK ((next_plan_code IS NULL) = (next_interval IS NULL)),
  ADD CONSTRAINT subscriptions_past_due CHECK ((status = 'past_due') = (past_due_since IS NOT NULL));

UPDATE subscriptions SET current_period_start = COALESCE(current_period_start, created_at),
  current_period_end = COALESCE(current_period_end, current_period_start, created_at);
ALTER TABLE subscriptions
  ALTER COLUMN current_period_start SET NOT NULL,
  ALTER COLUMN current_period_end SET NOT NULL,
  ADD CONSTRAINT subscriptions_period CHECK (current_period_end >= current_period_start);

-- Two relatives who pay at the same moment get one subscription.
CREATE UNIQUE INDEX uq_subscriptions_live ON subscriptions(family_id)
  WHERE status IN ('trialing','active','past_due');
CREATE INDEX idx_subscriptions_due ON subscriptions(current_period_end)
  WHERE status IN ('trialing','active','past_due');

ALTER TABLE gift_subscriptions
  -- Filled in when it is redeemed.
  ALTER COLUMN subscription_id DROP NOT NULL,
  ALTER COLUMN recipient_email DROP NOT NULL,
  DROP CONSTRAINT gift_subscriptions_subscription_id_fkey,
  ADD CONSTRAINT gift_subscriptions_subscription_id_fkey FOREIGN KEY (subscription_id)
    REFERENCES subscriptions(id) ON DELETE SET NULL,
  ADD COLUMN status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','active','redeemed','void')),
  ADD COLUMN plan_code text NOT NULL,
  ADD COLUMN months integer NOT NULL CHECK (months BETWEEN 1 AND 36),
  ADD COLUMN amount_minor integer NOT NULL CHECK (amount_minor > 0),
  ADD COLUMN currency char(3) NOT NULL,
  ADD COLUMN sender_name text NOT NULL,
  ADD COLUMN recipient_name text NOT NULL,
  ADD COLUMN delivery text NOT NULL CHECK (delivery IN ('print','email')),
  ADD COLUMN redeemed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN mailed_at timestamptz,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT gift_subscriptions_email CHECK (delivery = 'print' OR recipient_email IS NOT NULL),
  ADD CONSTRAINT gift_subscriptions_active CHECK (status <> 'active' OR expires_at IS NOT NULL),
  ADD CONSTRAINT gift_subscriptions_redeemed CHECK ((status = 'redeemed') = (redeemed_at IS NOT NULL));
CREATE INDEX idx_gift_subscriptions_purchaser ON gift_subscriptions(purchaser_user_id);

-- There is no place for a card number or a bank account: the payment company keeps those.
ALTER TABLE payments
  -- A present is bought by a person, who may have no account of a family.
  ALTER COLUMN tenant_id DROP NOT NULL,
  ALTER COLUMN amount_minor TYPE integer,
  ADD CONSTRAINT payments_amount CHECK (amount_minor > 0),
  -- What was paid is kept when a family goes, because the law asks for it.
  DROP CONSTRAINT payments_subscription_id_fkey,
  ADD CONSTRAINT payments_subscription_id_fkey FOREIGN KEY (subscription_id)
    REFERENCES subscriptions(id) ON DELETE SET NULL,
  DROP CONSTRAINT payments_tenant_id_fkey,
  ADD CONSTRAINT payments_tenant_id_fkey FOREIGN KEY (tenant_id)
    REFERENCES tenants(id) ON DELETE SET NULL,
  ADD COLUMN family_id uuid REFERENCES families(id) ON DELETE SET NULL,
  ADD COLUMN gift_id uuid REFERENCES gift_subscriptions(id),
  ADD COLUMN payer_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN purpose text NOT NULL CHECK (purpose IN ('start','renewal','change','gift')),
  ADD COLUMN plan_code text NOT NULL,
  ADD COLUMN plan_name text NOT NULL,
  ADD COLUMN billing_interval text NOT NULL CHECK (billing_interval IN ('month','year','once')),
  ADD COLUMN months integer NOT NULL CHECK (months BETWEEN 1 AND 36),
  -- What was left of the old plan and did not have to be paid again.
  ADD COLUMN credit_minor integer NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  -- The end of the period that a renewal follows, so that it can never pay for another one.
  ADD COLUMN renews_from timestamptz,
  ADD COLUMN vat_country char(2) NOT NULL,
  ADD COLUMN vat_rate_basis_points integer NOT NULL CHECK (vat_rate_basis_points >= 0),
  ADD COLUMN vat_minor integer NOT NULL CHECK (vat_minor >= 0),
  ADD COLUMN provider_customer_id text,
  ADD COLUMN checkout_url text,
  ADD COLUMN receipt_number text UNIQUE,
  ADD COLUMN refunded_at timestamptz,
  ADD COLUMN checked_at timestamptz,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT payments_gift CHECK ((purpose = 'gift') = (gift_id IS NOT NULL)),
  ADD CONSTRAINT payments_paid CHECK ((status IN ('paid','refunded')) = (paid_at IS NOT NULL)),
  ADD CONSTRAINT payments_receipt CHECK ((receipt_number IS NULL) = (paid_at IS NULL));
CREATE UNIQUE INDEX uq_payments_provider ON payments(provider, provider_payment_id);
CREATE INDEX idx_payments_family ON payments(family_id);
CREATE INDEX idx_payments_gift ON payments(gift_id);
CREATE INDEX idx_payments_open ON payments(created_at) WHERE status IN ('pending','authorized');

-- Receipts are numbered without gaps, one series a year.
CREATE TABLE receipt_counters (
  year integer PRIMARY KEY,
  last_number integer NOT NULL
);
