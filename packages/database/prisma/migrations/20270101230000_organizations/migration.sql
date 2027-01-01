ALTER TABLE organizations ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

-- Care organizations from Sprint 1 are accounts without a profile yet.
INSERT INTO organizations (tenant_id, legal_name)
SELECT t.id, t.name FROM tenants t
WHERE t.tenant_type = 'care_organization'
  AND NOT EXISTS (SELECT 1 FROM organizations o WHERE o.tenant_id = t.id);

ALTER TABLE organization_sites
  ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT uq_organization_sites_id_organization UNIQUE (id, organization_id);
CREATE INDEX idx_organization_sites_organization ON organization_sites(organization_id);

-- A resident is a recipient of an organization instead of a family. The double key makes the
-- database refuse a site of another organization.
ALTER TABLE recipients
  ADD COLUMN site_id uuid,
  ADD COLUMN room text,
  ADD COLUMN consent_given_by text CHECK (consent_given_by IN ('resident','representative')),
  ADD COLUMN consent_recorded_at timestamptz,
  ADD COLUMN consent_recorded_by uuid REFERENCES users(id),
  ADD CONSTRAINT recipients_organization_id_fkey
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  ADD CONSTRAINT recipients_site_id_organization_id_fkey
    FOREIGN KEY (site_id, organization_id) REFERENCES organization_sites(id, organization_id),
  ADD CONSTRAINT recipients_one_owner CHECK (family_id IS NULL OR organization_id IS NULL),
  ADD CONSTRAINT recipients_resident_complete CHECK (
    organization_id IS NULL OR (
      site_id IS NOT NULL AND consent_given_by IS NOT NULL
      AND consent_recorded_at IS NOT NULL AND consent_recorded_by IS NOT NULL
    )
  );
CREATE INDEX idx_recipients_organization_site ON recipients(organization_id, site_id)
  WHERE organization_id IS NOT NULL;

CREATE TABLE site_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES organization_sites(id) ON DELETE CASCADE,
  membership_id uuid NOT NULL REFERENCES tenant_memberships(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('site_manager','site_staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, membership_id)
);
CREATE INDEX idx_site_staff_membership ON site_staff(membership_id);

-- The sites that an invited colleague gets on accepting.
CREATE TABLE invitation_sites (
  invitation_id uuid NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES organization_sites(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('site_manager','site_staff')),
  PRIMARY KEY (invitation_id, site_id)
);

-- A link without recorded consent never counts as active.
ALTER TABLE resident_family_links
  ADD COLUMN status text NOT NULL DEFAULT 'revoked' CHECK (status IN ('active','revoked')),
  ADD COLUMN organization_may_print boolean NOT NULL DEFAULT false,
  ADD COLUMN consented_by uuid REFERENCES users(id),
  ADD COLUMN consented_at timestamptz,
  ADD COLUMN consent_version text,
  ADD COLUMN revoked_by uuid REFERENCES users(id),
  ADD COLUMN revoked_at timestamptz,
  ADD COLUMN revoked_side text CHECK (revoked_side IN ('organization','family')),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT resident_family_links_consent CHECK (
    status <> 'active'
    OR (consented_by IS NOT NULL AND consented_at IS NOT NULL AND consent_version IS NOT NULL)
  );
ALTER TABLE resident_family_links ALTER COLUMN status SET DEFAULT 'active';

-- A family that left can come back; the earlier row keeps the earlier consent.
ALTER TABLE resident_family_links DROP CONSTRAINT resident_family_links_recipient_id_family_id_key;
CREATE UNIQUE INDEX uq_resident_family_links_active ON resident_family_links(recipient_id, family_id)
  WHERE status = 'active';
CREATE INDEX idx_resident_family_links_recipient ON resident_family_links(recipient_id);
CREATE INDEX idx_resident_family_links_family ON resident_family_links(family_id);

CREATE TABLE resident_link_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES recipients(id) ON DELETE CASCADE,
  email text NOT NULL,
  relationship_label text NOT NULL,
  access_scope text NOT NULL CHECK (access_scope IN ('content','content_and_chat')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  declined_at timestamptz,
  revoked_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_resident_link_invitations_open
  ON resident_link_invitations(recipient_id, email)
  WHERE accepted_at IS NULL AND declined_at IS NULL AND revoked_at IS NULL;
