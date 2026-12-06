-- In-app notifications only. No email/SMS/push delivery.

CREATE TABLE notifications (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX notifications_user_created ON notifications (user_id, created_at);
CREATE INDEX notifications_user_read ON notifications (user_id, read_at);

-- Drop unused self-service password-reset tokens (admin reset uses temporary passwords).
DROP TABLE IF EXISTS password_reset_tokens;
