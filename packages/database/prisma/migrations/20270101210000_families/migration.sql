ALTER TABLE invitations ADD COLUMN revoked_at timestamptz;

-- One open invitation per address and family; sending again renews it instead of adding another.
CREATE UNIQUE INDEX uq_invitations_open_family_email ON invitations(family_id, email)
  WHERE family_id IS NOT NULL AND accepted_at IS NULL AND revoked_at IS NULL;
CREATE INDEX idx_recipients_family ON recipients(family_id);

-- Family accounts from Sprint 1 have no family yet. Each gets one with its own name, and the
-- members of the account become members of the family.
INSERT INTO families (tenant_id, name, slug, created_by)
SELECT t.id, t.name, t.slug, owner.user_id
FROM tenants t
CROSS JOIN LATERAL (
  SELECT m.user_id FROM tenant_memberships m
  WHERE m.tenant_id = t.id AND m.role = 'owner' AND m.status = 'active'
  ORDER BY m.created_at, m.id LIMIT 1
) owner
WHERE t.tenant_type = 'consumer'
  AND NOT EXISTS (SELECT 1 FROM families f WHERE f.tenant_id = t.id);

INSERT INTO family_members (family_id, user_id, role, joined_at)
SELECT f.id, m.user_id,
  CASE m.role
    WHEN 'owner' THEN 'family_admin'
    WHEN 'admin' THEN 'family_admin'
    WHEN 'editor' THEN 'editor'
    WHEN 'member' THEN 'contributor'
    ELSE 'reader'
  END,
  m.created_at
FROM families f
JOIN tenants t ON t.id = f.tenant_id AND t.tenant_type = 'consumer'
JOIN tenant_memberships m ON m.tenant_id = t.id AND m.status = 'active'
WHERE NOT EXISTS (SELECT 1 FROM family_members fm WHERE fm.family_id = f.id);
