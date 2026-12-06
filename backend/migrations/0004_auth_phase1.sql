-- Phase 1: deleted account status, password reset tokens, login abuse tracking.
-- Preserve existing rows. SQLite requires table rebuild to widen CHECK constraints.

PRAGMA foreign_keys = OFF;

CREATE TABLE users_phase1 (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (
    account_status IN ('active', 'inactive', 'suspended', 'deleted')
  ),
  login_id TEXT UNIQUE,
  phone TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  temporary_password_expires_at TEXT,
  last_login_at TEXT,
  state_id TEXT REFERENCES geo_states (id),
  lga_id TEXT REFERENCES geo_lgas (id),
  ward_id TEXT REFERENCES geo_wards (id),
  polling_unit_id TEXT REFERENCES geo_polling_units (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO users_phase1 (
  id, full_name, email, password_hash, account_status, login_id, phone,
  must_change_password, temporary_password_expires_at, last_login_at,
  state_id, lga_id, ward_id, polling_unit_id, created_at, updated_at
)
SELECT
  id, full_name, email, password_hash, account_status, login_id, phone,
  must_change_password, temporary_password_expires_at, last_login_at,
  state_id, lga_id, ward_id, polling_unit_id, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_phase1 RENAME TO users;

CREATE INDEX users_state_id ON users (state_id);
CREATE INDEX users_lga_id ON users (lga_id);
CREATE INDEX users_ward_id ON users (ward_id);
CREATE INDEX users_polling_unit_id ON users (polling_unit_id);
CREATE INDEX users_account_status ON users (account_status);

PRAGMA foreign_keys = ON;

CREATE TABLE password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX password_reset_tokens_user_id ON password_reset_tokens (user_id);
CREATE INDEX password_reset_tokens_expires_at ON password_reset_tokens (expires_at);

CREATE TABLE auth_login_attempts (
  id TEXT PRIMARY KEY,
  attempt_key TEXT NOT NULL,
  attempt_type TEXT NOT NULL CHECK (
    attempt_type IN ('login', 'reset_request', 'reset_complete', 'refresh')
  ),
  succeeded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX auth_login_attempts_key_created
  ON auth_login_attempts (attempt_key, created_at);
CREATE INDEX auth_login_attempts_type_created
  ON auth_login_attempts (attempt_type, created_at);
