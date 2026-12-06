-- Rename field role ELECTION_OFFICER -> POLLING_UNIT_OFFICER.
-- Preserves user_roles row ids, user_ids, and created_at.
-- SQLite cannot ALTER CHECK constraints in place; rebuild the table.

PRAGMA foreign_keys = OFF;

CREATE TABLE user_roles_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  role TEXT NOT NULL CHECK (role IN (
    'SUPER_ADMIN',
    'STATE_ADMIN',
    'LGA_ADMIN',
    'WARD_SUPERVISOR',
    'POLLING_UNIT_OFFICER'
  )),
  created_at TEXT NOT NULL,
  UNIQUE (user_id, role)
);

INSERT INTO user_roles_new (id, user_id, role, created_at)
SELECT
  id,
  user_id,
  CASE
    WHEN role = 'ELECTION_OFFICER' THEN 'POLLING_UNIT_OFFICER'
    ELSE role
  END,
  created_at
FROM user_roles;

DROP TABLE user_roles;

ALTER TABLE user_roles_new RENAME TO user_roles;

CREATE INDEX IF NOT EXISTS user_roles_user_id ON user_roles (user_id);

PRAGMA foreign_keys = ON;
