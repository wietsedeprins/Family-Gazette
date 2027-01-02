-- An edited photo is a photo of its own, made from another one that stays as it was. So nothing that
-- shows or printed a photo ever sees it change.
ALTER TABLE media_assets
  ADD COLUMN source_media_id uuid,
  ADD COLUMN edit jsonb,
  -- Checked at the end of a transaction, so that a whole family can go at once.
  ADD CONSTRAINT media_assets_source_fkey FOREIGN KEY (source_media_id)
    REFERENCES media_assets(id) DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT media_assets_edit CHECK ((source_media_id IS NULL) = (edit IS NULL)),
  ADD CONSTRAINT media_assets_source_other CHECK (source_media_id <> id);

CREATE INDEX idx_media_assets_source ON media_assets(source_media_id)
  WHERE source_media_id IS NOT NULL;
