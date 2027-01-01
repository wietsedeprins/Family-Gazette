CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  tenant_type text NOT NULL CHECK (tenant_type IN ('consumer','care_organization','platform')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  default_locale varchar(10) NOT NULL DEFAULT 'nl-BE',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext UNIQUE NOT NULL,
  password_hash text,
  display_name text NOT NULL,
  phone text,
  preferred_locale varchar(10) NOT NULL DEFAULT 'nl-BE',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','disabled')),
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','editor','member','viewer','care_staff')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,user_id)
);

CREATE TABLE IF NOT EXISTS families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  timezone text NOT NULL DEFAULT 'Europe/Brussels',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,slug)
);

CREATE TABLE IF NOT EXISTS family_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('family_admin','editor','contributor','reader')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','removed')),
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id,user_id)
);

CREATE TABLE IF NOT EXISTS recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  family_id uuid REFERENCES families(id) ON DELETE CASCADE,
  organization_id uuid,
  resident_external_ref text,
  display_name text NOT NULL,
  postal_name text,
  address_line1 text,
  address_line2 text,
  postal_code text,
  city text,
  region text,
  country_code char(2) NOT NULL DEFAULT 'BE',
  email text,
  preferred_locale varchar(10) NOT NULL DEFAULT 'nl-BE',
  delivery_mode text NOT NULL DEFAULT 'print' CHECK (delivery_mode IN ('print','digital','both')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  legal_name text NOT NULL,
  registration_number text,
  billing_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organization_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  address jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS resident_family_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES recipients(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  relationship_label text,
  access_scope text NOT NULL DEFAULT 'content' CHECK (access_scope IN ('content','content_and_chat','admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipient_id,family_id)
);

CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  family_id uuid REFERENCES families(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id),
  message_type text NOT NULL DEFAULT 'family_update',
  body text NOT NULL,
  source_locale varchar(10) NOT NULL DEFAULT 'nl-BE',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','scheduled','published','archived','deleted')),
  scheduled_for timestamptz,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  storage_key text NOT NULL UNIQUE,
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  width integer,
  height integer,
  checksum_sha256 text,
  processing_status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS message_media (
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  media_asset_id uuid NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  caption text,
  PRIMARY KEY (message_id,media_asset_id)
);

CREATE TABLE IF NOT EXISTS message_translations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  locale varchar(10) NOT NULL,
  translated_body text NOT NULL,
  provider text NOT NULL,
  review_status text NOT NULL DEFAULT 'machine' CHECK (review_status IN ('machine','reviewed','approved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id,locale)
);

CREATE TABLE IF NOT EXISTS chat_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Familiechat',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_room_members (
  room_id uuid NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id,user_id)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL,
  attachment_media_id uuid REFERENCES media_assets(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz
);

CREATE TABLE IF NOT EXISTS publication_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  publication_type text NOT NULL CHECK (publication_type IN ('gazette','yearbook','special')),
  version integer NOT NULL DEFAULT 1,
  config jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS editions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES recipients(id),
  publication_type text NOT NULL CHECK (publication_type IN ('gazette','yearbook','special')),
  template_id uuid REFERENCES publication_templates(id),
  period_start date NOT NULL,
  period_end date NOT NULL,
  locale varchar(10) NOT NULL DEFAULT 'nl-BE',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','composing','review','approved','rendered','queued_for_print','printing','shipped','delivered','failed','cancelled')),
  content_snapshot jsonb,
  layout_snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS edition_messages (
  edition_id uuid NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (edition_id,message_id)
);

CREATE TABLE IF NOT EXISTS generated_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id uuid NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('print_pdf','digital_pdf','preview')),
  storage_key text NOT NULL,
  checksum_sha256 text,
  page_count integer,
  file_size_bytes bigint,
  validation_report jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  family_id uuid REFERENCES families(id) ON DELETE CASCADE,
  recipient_id uuid REFERENCES recipients(id),
  plan_code text NOT NULL,
  status text NOT NULL CHECK (status IN ('trialing','active','past_due','paused','cancelled','expired')),
  billing_interval text NOT NULL CHECK (billing_interval IN ('month','year','once')),
  provider text NOT NULL DEFAULT 'mock',
  provider_customer_id text,
  provider_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gift_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  purchaser_user_id uuid REFERENCES users(id),
  recipient_email text NOT NULL,
  gift_message text,
  redeem_token_hash text NOT NULL UNIQUE,
  redeemed_at timestamptz,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid REFERENCES subscriptions(id),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  provider text NOT NULL,
  provider_payment_id text,
  amount_minor bigint NOT NULL,
  currency char(3) NOT NULL DEFAULT 'EUR',
  status text NOT NULL CHECK (status IN ('pending','authorized','paid','failed','refunded','cancelled')),
  idempotency_key text NOT NULL UNIQUE,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS family_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  payment_id uuid REFERENCES payments(id),
  amount_minor bigint NOT NULL,
  currency char(3) NOT NULL DEFAULT 'EUR',
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS print_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id uuid NOT NULL REFERENCES editions(id),
  provider text NOT NULL,
  provider_order_id text,
  production_mode text NOT NULL CHECK (production_mode IN ('in_house','external')),
  status text NOT NULL DEFAULT 'queued',
  idempotency_key text NOT NULL UNIQUE,
  shipping_address_snapshot jsonb NOT NULL,
  tracking_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id bigserial PRIMARY KEY,
  tenant_id uuid REFERENCES tenants(id),
  actor_user_id uuid REFERENCES users(id),
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_members_user ON family_members(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_family_created ON messages(family_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_editions_family_period ON editions(family_id,period_start,period_end);
CREATE INDEX IF NOT EXISTS idx_chat_messages_room_created ON chat_messages(room_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_print_orders_status ON print_orders(status);
CREATE INDEX IF NOT EXISTS idx_payments_subscription ON payments(subscription_id);

