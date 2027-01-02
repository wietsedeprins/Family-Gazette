-- Sprint 10: support access, requests about somebody's own data, and row level security.

ALTER TABLE users DROP CONSTRAINT users_status_check,
  ADD CONSTRAINT users_status_check CHECK (status IN ('active','pending','disabled','deleted')),
  -- Whoever is gone left nothing that says who it was.
  ADD CONSTRAINT users_deleted CHECK (
    status <> 'deleted' OR (password_hash IS NULL AND phone IS NULL AND email LIKE '%@deleted.invalid')
  );

-- What was deleted loses its words when the retention period is over. The place in the room stays.
ALTER TABLE chat_messages DROP CONSTRAINT chat_messages_not_empty,
  ADD CONSTRAINT chat_messages_not_empty
    CHECK (body <> '' OR attachment_media_id IS NOT NULL OR deleted_at IS NOT NULL);

-- Somebody of the company who may look along with one family, for a while and for a reason.
CREATE TABLE support_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  operator_id uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at timestamptz,
  CONSTRAINT support_access_period
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '4 hours')
);
CREATE INDEX idx_support_access_family ON support_access(family_id, created_at DESC);
CREATE INDEX idx_support_access_operator ON support_access(operator_id, created_at DESC);

-- The reason and the end are what the family was told, so nobody changes them afterwards.
CREATE FUNCTION keep_support_access() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.family_id, NEW.operator_id, NEW.reason, NEW.created_at, NEW.expires_at)
      IS DISTINCT FROM (OLD.family_id, OLD.operator_id, OLD.reason, OLD.created_at, OLD.expires_at)
      OR OLD.ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'support access is kept as it was given';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER keep_support_access BEFORE UPDATE ON support_access
  FOR EACH ROW EXECUTE FUNCTION keep_support_access();

-- A copy of somebody's own data, or the end of their account.
CREATE TABLE data_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('export','deletion')),
  status text NOT NULL CHECK (status IN ('queued','ready','expired','scheduled','cancelled','done','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  scheduled_for timestamptz,
  completed_at timestamptz,
  expires_at timestamptz,
  storage_key text UNIQUE,
  file_size_bytes bigint,
  CONSTRAINT data_requests_ready CHECK (
    status <> 'ready' OR (storage_key IS NOT NULL AND file_size_bytes > 0 AND expires_at IS NOT NULL)
  ),
  CONSTRAINT data_requests_scheduled CHECK (kind <> 'deletion' OR scheduled_for IS NOT NULL)
);
CREATE INDEX idx_data_requests_user ON data_requests(user_id, created_at DESC);
-- Asking twice at the same moment gives one.
CREATE UNIQUE INDEX uq_data_requests_open ON data_requests(user_id, kind)
  WHERE status IN ('queued','scheduled');

CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);
CREATE INDEX idx_audit_logs_tenant ON audit_logs(tenant_id, id DESC);

-- ---------------------------------------------------------------------------------------------
-- Row level security. The API takes the role `fgos_scoped` for every query of a request about one
-- account or family, after it checked the membership. See ADR-045.
-- ---------------------------------------------------------------------------------------------

DO $$ BEGIN
  CREATE ROLE fgos_scoped NOLOGIN NOSUPERUSER NOBYPASSRLS;
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; -- Roles belong to the whole server.
END $$;
DO $$ BEGIN EXECUTE format('GRANT fgos_scoped TO %I', current_user); END $$;
GRANT USAGE ON SCHEMA public TO fgos_scoped;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO fgos_scoped;

CREATE FUNCTION scope_tenant() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE AS
  $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
CREATE FUNCTION scope_family() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE AS
  $$ SELECT nullif(current_setting('app.family_id', true), '')::uuid $$;

-- Who is on the other side of a link between a resident and a family. These read past the policies,
-- because a policy on recipients that asks about links that ask about recipients never ends.
CREATE FUNCTION scope_linked_recipients() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT recipient_id FROM resident_family_links WHERE family_id = scope_family() $$;
CREATE FUNCTION scope_linked_families() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT l.family_id FROM resident_family_links l JOIN recipients r ON r.id = l.recipient_id
     WHERE r.tenant_id = scope_tenant() AND scope_family() IS NULL $$;
CREATE FUNCTION scope_linked_organizations() RETURNS TABLE (tenant_id uuid, site_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT DISTINCT r.tenant_id, r.site_id FROM resident_family_links l
     JOIN recipients r ON r.id = l.recipient_id WHERE l.family_id = scope_family() $$;

DO $$
DECLARE
  item record;
  -- Rows of the account, and of the one family when the request is about a family.
  own text := 'tenant_id = scope_tenant() AND (scope_family() IS NULL OR family_id = scope_family())';
  of_family text := '(family_id = scope_family() OR (scope_family() IS NULL AND EXISTS
    (SELECT 1 FROM families f WHERE f.id = family_id AND f.tenant_id = scope_tenant())))';
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('tenants', 'id = scope_tenant()'),
    ('tenant_memberships', 'tenant_id = scope_tenant()'),
    ('invitations', own),
    ('families', 'tenant_id = scope_tenant() AND (scope_family() IS NULL OR id = scope_family())'),
    ('recipients', own),
    ('messages', own),
    ('media_assets', own),
    ('editions', own),
    ('layout_runs', own),
    ('subscriptions', own),
    ('payments', own),
    ('support_access', own),
    ('provider_calls', 'tenant_id = scope_tenant()'),
    ('organizations', 'tenant_id = scope_tenant()'),
    ('publication_templates', 'tenant_id = scope_tenant()'),
    ('family_members', of_family),
    ('family_contributions', of_family),
    ('chat_rooms', of_family),
    ('resident_family_links', 'family_id = scope_family() OR (scope_family() IS NULL AND EXISTS
      (SELECT 1 FROM recipients r WHERE r.id = recipient_id AND r.tenant_id = scope_tenant()))'),
    ('resident_link_invitations', 'EXISTS
      (SELECT 1 FROM recipients r WHERE r.id = recipient_id AND r.tenant_id = scope_tenant())'),
    ('organization_sites', 'EXISTS (SELECT 1 FROM organizations o
      WHERE o.id = organization_id AND o.tenant_id = scope_tenant())'),
    ('site_staff', 'EXISTS (SELECT 1 FROM tenant_memberships m WHERE m.id = membership_id)'),
    ('invitation_sites', 'EXISTS (SELECT 1 FROM invitations i WHERE i.id = invitation_id)'),
    ('message_media', 'EXISTS (SELECT 1 FROM messages m WHERE m.id = message_id)'),
    ('message_translations', 'EXISTS (SELECT 1 FROM messages m WHERE m.id = message_id)'),
    ('edition_messages', 'EXISTS (SELECT 1 FROM editions e WHERE e.id = edition_id)'),
    ('edition_media', 'EXISTS (SELECT 1 FROM editions e WHERE e.id = edition_id)'),
    ('generated_documents', 'EXISTS (SELECT 1 FROM editions e WHERE e.id = edition_id)'),
    ('print_orders', 'EXISTS (SELECT 1 FROM editions e WHERE e.id = edition_id)'),
    ('layout_suggestions', 'EXISTS (SELECT 1 FROM layout_runs r WHERE r.id = run_id)'),
    ('chat_room_members', 'EXISTS (SELECT 1 FROM chat_rooms r WHERE r.id = room_id)'),
    ('chat_messages', 'EXISTS (SELECT 1 FROM chat_rooms r WHERE r.id = room_id)'),
    ('chat_reports', 'EXISTS (SELECT 1 FROM chat_messages m WHERE m.id = message_id)'),
    ('gift_subscriptions', 'EXISTS (SELECT 1 FROM subscriptions s WHERE s.id = subscription_id)')
  ) AS list(name, rule)
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', item.name);
    EXECUTE format('CREATE POLICY in_scope ON %I TO fgos_scoped USING (%s) WITH CHECK (%s)',
      item.name, item.rule, item.rule);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO fgos_scoped', item.name);
  END LOOP;
END $$;

-- The other side of a link can be read, never changed.
CREATE POLICY linked ON recipients FOR SELECT TO fgos_scoped
  USING (id IN (SELECT scope_linked_recipients()));
CREATE POLICY linked ON families FOR SELECT TO fgos_scoped
  USING (id IN (SELECT scope_linked_families()));
CREATE POLICY linked ON tenants FOR SELECT TO fgos_scoped
  USING (id IN (SELECT tenant_id FROM scope_linked_organizations()));
CREATE POLICY linked ON organizations FOR SELECT TO fgos_scoped
  USING (tenant_id IN (SELECT tenant_id FROM scope_linked_organizations()));
CREATE POLICY linked ON organization_sites FOR SELECT TO fgos_scoped
  USING (id IN (SELECT site_id FROM scope_linked_organizations()));
CREATE POLICY shared ON publication_templates FOR SELECT TO fgos_scoped USING (tenant_id IS NULL);

-- The end of a link is written in the log of both sides. Nobody in a scope changes or removes a line.
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON audit_logs FOR SELECT TO fgos_scoped USING (tenant_id = scope_tenant());
CREATE POLICY add ON audit_logs FOR INSERT TO fgos_scoped WITH CHECK (true);
GRANT SELECT, INSERT ON audit_logs TO fgos_scoped;

-- Names of people stand next to what they wrote. Sessions, tokens, requests about data and the
-- bookkeeping of webhooks are out of reach.
GRANT SELECT ON users TO fgos_scoped;
