-- Nothing could write to the chat tables before this sprint, so they are still empty.

-- One room per family. Its counter numbers every message and every change to one.
ALTER TABLE chat_rooms
  ADD COLUMN last_revision integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT uq_chat_rooms_family UNIQUE (family_id);
INSERT INTO chat_rooms (family_id) SELECT id FROM families;

-- Access follows family_members. This table only remembers how far someone read, and a block.
ALTER TABLE chat_room_members
  -- Empty for someone who never opened the chat.
  ADD COLUMN last_read_sequence integer,
  ADD COLUMN blocked_at timestamptz,
  ADD COLUMN blocked_by uuid REFERENCES users(id),
  ADD CONSTRAINT chat_room_members_blocked CHECK ((blocked_at IS NULL) = (blocked_by IS NULL));

ALTER TABLE chat_messages
  ADD COLUMN sequence integer NOT NULL,
  ADD COLUMN revision integer NOT NULL,
  ADD COLUMN client_message_id uuid,
  ADD COLUMN deleted_at timestamptz,
  ADD CONSTRAINT chat_messages_not_empty CHECK (body <> '' OR attachment_media_id IS NOT NULL),
  ADD CONSTRAINT chat_messages_body_length CHECK (char_length(body) <= 2000),
  ADD CONSTRAINT uq_chat_messages_sequence UNIQUE (room_id, sequence),
  ADD CONSTRAINT uq_chat_messages_revision UNIQUE (room_id, revision),
  ADD CONSTRAINT uq_chat_messages_client UNIQUE (room_id, author_id, client_message_id),
  ADD CONSTRAINT uq_chat_messages_attachment UNIQUE (attachment_media_id);
DROP INDEX idx_chat_messages_room_created;

CREATE TABLE chat_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL CHECK (reason IN ('hurtful','too_personal','other')),
  note text,
  -- What it said when it was reported: the author can still change or delete the message.
  reported_body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  outcome text CHECK (outcome IN ('dismissed','handled')),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users(id),
  CONSTRAINT uq_chat_reports_reporter UNIQUE (message_id, reporter_id),
  CONSTRAINT chat_reports_resolved CHECK (
    (outcome IS NULL) = (resolved_at IS NULL) AND (outcome IS NULL) = (resolved_by IS NULL)
  )
);
