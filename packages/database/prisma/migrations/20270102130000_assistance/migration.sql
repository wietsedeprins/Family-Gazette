-- Whether content of this account may go to translation or AI software of another company.
ALTER TABLE tenants ADD COLUMN external_ai_enabled boolean NOT NULL DEFAULT true;

-- Nothing could write translations before this sprint, so the table is still empty.
ALTER TABLE message_translations
  DROP CONSTRAINT message_translations_message_id_locale_key,
  ALTER COLUMN translated_body DROP NOT NULL,
  ALTER COLUMN provider DROP NOT NULL,
  -- A new attempt at a finished translation gets a new row, so an approved text is never replaced.
  ADD COLUMN version integer NOT NULL,
  ADD COLUMN status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','ready','failed')),
  ADD COLUMN failure text CHECK (failure IN ('unavailable','disabled','budget','gone')),
  -- What was translated. A different text in the message means that the translation is outdated.
  ADD COLUMN source_locale varchar(10) NOT NULL,
  ADD COLUMN source_body text NOT NULL,
  ADD COLUMN provider_version text,
  ADD COLUMN requested_by uuid NOT NULL REFERENCES users(id),
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN reviewed_by uuid REFERENCES users(id),
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT uq_message_translations_version UNIQUE (message_id, locale, version),
  ADD CONSTRAINT message_translations_ready CHECK (
    (status = 'ready') = (translated_body IS NOT NULL)
    AND (status <> 'ready' OR (provider IS NOT NULL AND completed_at IS NOT NULL))
  ),
  ADD CONSTRAINT message_translations_failed CHECK ((status = 'failed') = (failure IS NOT NULL)),
  -- Only a person can take a translation past 'machine'.
  ADD CONSTRAINT message_translations_reviewed CHECK (
    (review_status = 'machine') = (reviewed_by IS NULL)
    AND (reviewed_by IS NULL) = (reviewed_at IS NULL)
    AND (review_status = 'machine' OR status = 'ready')
  );

CREATE TABLE layout_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES recipients(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  locale varchar(10) NOT NULL,
  -- The messages that the suggestions are about, in the order of the gazette.
  message_ids uuid[] NOT NULL CHECK (cardinality(message_ids) > 0),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','ready','failed')),
  failure text CHECK (failure IN ('unavailable','gone')),
  provider text,
  provider_version text,
  prompt_version text,
  requested_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT layout_runs_period CHECK (period_end >= period_start),
  CONSTRAINT layout_runs_ready
    CHECK (status <> 'ready' OR (provider IS NOT NULL AND completed_at IS NOT NULL)),
  CONSTRAINT layout_runs_failed CHECK ((status = 'failed') = (failure IS NOT NULL))
);
CREATE INDEX idx_layout_runs_recipient ON layout_runs(family_id, recipient_id, created_at DESC);

CREATE TABLE layout_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES layout_runs(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('template','grouping','crop','headline')),
  sort_order integer NOT NULL,
  proposal jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  CONSTRAINT uq_layout_suggestions_order UNIQUE (run_id, sort_order),
  -- No suggestion is accepted without a person who did so.
  CONSTRAINT layout_suggestions_decided CHECK (
    (status = 'pending') = (decided_by IS NULL) AND (decided_by IS NULL) = (decided_at IS NULL)
  )
);

-- Every time content goes to a provider: for the budget, and to answer what left the building.
CREATE TABLE provider_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('translation','layout')),
  -- The translation or the layout run.
  resource_id uuid NOT NULL,
  provider text NOT NULL,
  provider_version text NOT NULL,
  prompt_version text,
  outcome text NOT NULL DEFAULT 'started'
    CHECK (outcome IN ('started','ok','failed','timeout','invalid')),
  -- Millionths of a euro. The estimate until the provider says what it was.
  cost_micros integer NOT NULL CHECK (cost_micros >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX idx_provider_calls_budget ON provider_calls(tenant_id, started_at);
