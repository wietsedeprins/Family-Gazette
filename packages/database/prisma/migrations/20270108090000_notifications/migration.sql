-- Notifications on the phone.

-- The phone that belongs to a session. Signing out ends the session, and with it the notifications.
CREATE TABLE push_devices (
  session_id uuid PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- What somebody wants to hear about. Without a row, the defaults count.
CREATE TABLE notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  closing boolean NOT NULL DEFAULT true,
  birthdays boolean NOT NULL DEFAULT true,
  messages boolean NOT NULL DEFAULT true,
  chat boolean NOT NULL DEFAULT false,
  gazette boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- What was told to whom, so nobody hears the same thing twice. Holds ids and no words.
CREATE TABLE push_notifications (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, subject)
);
CREATE INDEX idx_push_notifications_created ON push_notifications(created_at);

-- Only later does the push service tell whether a phone is still there. Until then we keep its number.
CREATE TABLE push_tickets (
  id text PRIMARY KEY CHECK (char_length(id) BETWEEN 1 AND 100),
  session_id uuid NOT NULL REFERENCES push_devices(session_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_push_tickets_created ON push_tickets(created_at);
CREATE INDEX idx_push_tickets_session ON push_tickets(session_id);

-- Of a person and never of a family, so no policy and no rights for the part that works for one.
ALTER TABLE push_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_tickets ENABLE ROW LEVEL SECURITY;
