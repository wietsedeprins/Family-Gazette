-- Each version of an edition is a row of its own, so what was approved before stays as it was.
ALTER TABLE editions
  ADD COLUMN series_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  ADD COLUMN title text,
  ADD COLUMN grouping text NOT NULL DEFAULT 'month' CHECK (grouping IN ('month','topic')),
  ADD COLUMN created_by uuid REFERENCES users(id),
  ADD COLUMN composed_at timestamptz,
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN approved_by uuid REFERENCES users(id),
  ADD COLUMN failure text CHECK (failure IN ('unavailable','invalid')),
  ADD CONSTRAINT uq_editions_version UNIQUE (series_id, version),
  ADD CONSTRAINT editions_period CHECK (period_end >= period_start);

-- Nothing in the product could make editions before, but tests may have left some.
UPDATE editions e SET created_by = f.created_by FROM families f WHERE f.id = e.family_id;
UPDATE editions SET approved_at = updated_at, approved_by = created_by
  WHERE status IN ('approved','rendered','queued_for_print','printing','shipped','delivered');
UPDATE editions SET failure = 'unavailable' WHERE status = 'failed';
ALTER TABLE editions ALTER COLUMN created_by SET NOT NULL;

ALTER TABLE editions
  ADD CONSTRAINT editions_failed CHECK ((status = 'failed') = (failure IS NOT NULL)),
  -- Nothing is made or printed without a person who agreed.
  ADD CONSTRAINT editions_approved CHECK (
    (approved_at IS NULL) = (approved_by IS NULL)
    AND (status NOT IN ('approved','rendered','queued_for_print','printing','shipped','delivered')
      OR approved_at IS NOT NULL)
    AND (status NOT IN ('draft','composing','review') OR approved_at IS NULL)
  ),
  ADD CONSTRAINT editions_snapshots CHECK (
    (content_snapshot IS NULL) = (composed_at IS NULL)
    AND (layout_snapshot IS NULL OR content_snapshot IS NOT NULL)
    AND (status <> 'composing' OR content_snapshot IS NOT NULL)
    AND (layout_snapshot IS NOT NULL OR (approved_at IS NULL AND status <> 'review'))
  ) NOT VALID;

CREATE INDEX idx_editions_recipient ON editions(recipient_id);
-- Two people who start the same gazette work on one.
CREATE UNIQUE INDEX uq_editions_open
  ON editions(family_id, recipient_id, publication_type, period_start, period_end)
  WHERE status IN ('draft','composing','review');

CREATE FUNCTION keep_edition_snapshots() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.content_snapshot IS NOT NULL AND NEW.content_snapshot IS DISTINCT FROM OLD.content_snapshot)
    OR (OLD.layout_snapshot IS NOT NULL AND NEW.layout_snapshot IS DISTINCT FROM OLD.layout_snapshot)
  THEN
    RAISE EXCEPTION 'The snapshot of an edition never changes.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER keep_edition_snapshots BEFORE UPDATE OF content_snapshot, layout_snapshot ON editions
  FOR EACH ROW EXECUTE FUNCTION keep_edition_snapshots();

-- The photos of an edition stay in the storage, also when a message lets go of them. Checked at the
-- end of a transaction, so that a whole family can go at once.
CREATE TABLE edition_media (
  edition_id uuid NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
  media_asset_id uuid NOT NULL REFERENCES media_assets(id) DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (edition_id, media_asset_id)
);
CREATE INDEX idx_edition_media_asset ON edition_media(media_asset_id);

-- Still refuses to delete a message that is in an edition, but lets a whole family go at once.
ALTER TABLE edition_messages
  DROP CONSTRAINT edition_messages_message_id_fkey,
  ADD CONSTRAINT edition_messages_message_id_fkey FOREIGN KEY (message_id)
    REFERENCES messages(id) DEFERRABLE INITIALLY DEFERRED;

-- Nothing could make documents before this sprint, so the table is still empty.
ALTER TABLE generated_documents
  ALTER COLUMN checksum_sha256 SET NOT NULL,
  ALTER COLUMN page_count SET NOT NULL,
  ALTER COLUMN file_size_bytes SET NOT NULL,
  ALTER COLUMN validation_report SET NOT NULL,
  ADD CONSTRAINT uq_generated_documents_type UNIQUE (edition_id, document_type),
  ADD CONSTRAINT uq_generated_documents_key UNIQUE (storage_key);

CREATE FUNCTION keep_generated_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'A generated document never changes.';
END $$;
CREATE TRIGGER keep_generated_document BEFORE UPDATE ON generated_documents
  FOR EACH ROW EXECUTE FUNCTION keep_generated_document();
