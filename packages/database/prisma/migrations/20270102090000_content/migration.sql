-- Nothing could write messages or media before this sprint, so both tables are still empty.
ALTER TABLE messages
  ADD COLUMN deleted_at timestamptz,
  ADD CONSTRAINT messages_type_check
    CHECK (message_type IN ('family_update','birthday','memory','pet')),
  ADD CONSTRAINT messages_submitted_at CHECK (status <> 'submitted' OR submitted_at IS NOT NULL),
  ADD CONSTRAINT messages_deleted_at CHECK ((status = 'deleted') = (deleted_at IS NOT NULL));

CREATE INDEX idx_messages_feed ON messages(family_id, status, submitted_at DESC, id DESC);

-- An account can hold several families, so the account alone does not say who may see a photo.
ALTER TABLE media_assets
  ADD COLUMN family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  ADD COLUMN rejection_reason text,
  ADD CONSTRAINT media_assets_status_check
    CHECK (processing_status IN ('pending','processing','ready','rejected','failed')),
  ADD CONSTRAINT media_assets_ready CHECK (
    processing_status <> 'ready'
    OR (width IS NOT NULL AND height IS NOT NULL AND checksum_sha256 IS NOT NULL)
  ),
  ADD CONSTRAINT media_assets_rejected
    CHECK ((processing_status = 'rejected') = (rejection_reason IS NOT NULL));

CREATE INDEX idx_media_assets_family ON media_assets(family_id);

-- A photo belongs to one message, so whoever may see that message may see the photo.
CREATE UNIQUE INDEX uq_message_media_asset ON message_media(media_asset_id);
CREATE INDEX idx_edition_messages_message ON edition_messages(message_id);
