-- Extra sprint: forgotten passwords, birthdays, reminders before a gazette closes, and statistics.

-- Links that we mail to somebody: for another password, or to prove the address. Only a hash is kept.
CREATE TABLE account_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('reset_password','confirm_email')),
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CONSTRAINT account_tokens_period CHECK (expires_at > created_at)
);
CREATE INDEX idx_account_tokens_user ON account_tokens(user_id, purpose);

-- The birthdays that a family keeps. The year is nobody's business unless the family wants it.
CREATE TABLE birthdays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  day smallint NOT NULL,
  month smallint NOT NULL,
  year smallint CHECK (year BETWEEN 1880 AND 2200),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- 2000 has a 29 February, so somebody of whom we do not know the year can be born on it.
  CONSTRAINT birthdays_date CHECK (
    month BETWEEN 1 AND 12 AND day BETWEEN 1 AND 31
    AND day <= extract(day FROM make_date(coalesce(year, 2000)::int, month::int, 1)
      + interval '1 month' - interval '1 day')
  )
);
CREATE INDEX idx_birthdays_family ON birthdays(family_id, month, day, id);

-- The day of the month on which a family wants to have everything. A shorter month ends earlier,
-- so 31 is the last day. Without a day there are no reminders.
ALTER TABLE families ADD COLUMN closing_day smallint DEFAULT 31
  CONSTRAINT families_closing_day CHECK (closing_day BETWEEN 1 AND 31);
ALTER TABLE family_members ADD COLUMN closing_mail boolean NOT NULL DEFAULT true;

-- Who was reminded of which closing day, so nobody gets the same mail twice.
CREATE TABLE closing_reminders (
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  closes_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, user_id, closes_on)
);
CREATE INDEX idx_closing_reminders_user ON closing_reminders(user_id);

-- What people do on the website who said yes to the cookie. The visitor is a random number from that
-- cookie: no account, no address, no text, and for a page only which kind it is.
CREATE TABLE visit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  visitor_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('page','account','error')),
  page text NOT NULL CHECK (page ~ '^[a-z-]{1,40}$'),
  source text CHECK (source IN ('invitation','search','social','other','direct')),
  load_ms integer CHECK (load_ms BETWEEN 0 AND 60000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_visit_events_created ON visit_events(created_at);
CREATE INDEX idx_visit_events_visitor ON visit_events(visitor_id);

-- Bare numbers per day, of which nobody can tell who was in them.
CREATE TABLE daily_counts (
  day date NOT NULL,
  name text NOT NULL CHECK (name IN ('consent_yes','consent_no','server_error')),
  count integer NOT NULL CHECK (count > 0),
  PRIMARY KEY (day, name)
);

ALTER TABLE birthdays ENABLE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON birthdays TO fgos_scoped
  USING (tenant_id = scope_tenant() AND (scope_family() IS NULL OR family_id = scope_family()))
  WITH CHECK (tenant_id = scope_tenant() AND (scope_family() IS NULL OR family_id = scope_family()));
GRANT SELECT, INSERT, UPDATE, DELETE ON birthdays TO fgos_scoped;
-- For the worker only, so no policy and no rights.
ALTER TABLE closing_reminders ENABLE ROW LEVEL SECURITY;
