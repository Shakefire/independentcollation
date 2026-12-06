-- Geography hierarchy
CREATE TABLE geo_states (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  region_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE geo_lgas (
  id TEXT PRIMARY KEY,
  state_id TEXT NOT NULL REFERENCES geo_states (id),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (state_id, code)
);

CREATE TABLE geo_wards (
  id TEXT PRIMARY KEY,
  lga_id TEXT NOT NULL REFERENCES geo_lgas (id),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (lga_id, code)
);

CREATE TABLE geo_polling_units (
  id TEXT PRIMARY KEY,
  ward_id TEXT NOT NULL REFERENCES geo_wards (id),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (ward_id, code)
);

CREATE INDEX geo_lgas_state_id ON geo_lgas (state_id);
CREATE INDEX geo_wards_lga_id ON geo_wards (lga_id);
CREATE INDEX geo_polling_units_ward_id ON geo_polling_units (ward_id);

-- Expand users for jurisdiction, login IDs, and temporary credentials
PRAGMA foreign_keys = OFF;

CREATE TABLE users_new (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'inactive', 'suspended')),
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

INSERT INTO users_new (
  id, full_name, email, password_hash, account_status, login_id, phone,
  must_change_password, temporary_password_expires_at, last_login_at,
  state_id, lga_id, ward_id, polling_unit_id, created_at, updated_at
)
SELECT
  id,
  full_name,
  email,
  password_hash,
  CASE WHEN account_status = 'disabled' THEN 'inactive' ELSE 'active' END,
  NULL,
  NULL,
  0,
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  created_at,
  updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

PRAGMA foreign_keys = ON;

CREATE INDEX users_state_id ON users (state_id);
CREATE INDEX users_lga_id ON users (lga_id);
CREATE INDEX users_ward_id ON users (ward_id);
CREATE INDEX users_polling_unit_id ON users (polling_unit_id);
CREATE INDEX users_account_status ON users (account_status);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  scope_json TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure')),
  detail_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX audit_events_created_at ON audit_events (created_at);
CREATE INDEX audit_events_action ON audit_events (action);
CREATE INDEX audit_events_actor ON audit_events (actor_user_id);

CREATE TABLE user_exports (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('xlsx', 'csv')),
  scope TEXT NOT NULL CHECK (scope IN ('all', 'state', 'lga', 'ward', 'polling_unit')),
  state_id TEXT,
  lga_id TEXT,
  ward_id TEXT,
  polling_unit_id TEXT,
  roles_json TEXT NOT NULL,
  account_status_filter TEXT NOT NULL,
  user_count INTEGER NOT NULL DEFAULT 0,
  includes_temporary_passwords INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('processing', 'completed', 'failed', 'expired')),
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  expires_at TEXT,
  failure_reason TEXT,
  geography_label TEXT,
  file_content BLOB,
  content_type TEXT
);

CREATE INDEX user_exports_created_at ON user_exports (created_at);
CREATE INDEX user_exports_status ON user_exports (status);
CREATE INDEX user_exports_created_by ON user_exports (created_by_user_id);

-- Encrypted temporary credential payloads (never plaintext in history UI)
CREATE TABLE user_export_secrets (
  export_id TEXT PRIMARY KEY REFERENCES user_exports (id),
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);

-- Illustrative fixture geography only. Cleared by 0005; full INEC register
-- is loaded via scripts/import-geography.mjs (see docs/GEOGRAPHY.md).
INSERT INTO geo_states (id, name, code, region_id, created_at) VALUES
  ('st-fct', 'FCT', 'FCT', 'north-central', '2026-01-01T00:00:00.000Z'),
  ('st-nig', 'Niger', 'NIG', 'north-central', '2026-01-01T00:00:00.000Z'),
  ('st-bau', 'Bauchi', 'BAU', 'north-east', '2026-01-01T00:00:00.000Z'),
  ('st-bor', 'Borno', 'BOR', 'north-east', '2026-01-01T00:00:00.000Z'),
  ('st-kan', 'Kano', 'KAN', 'north-west', '2026-01-01T00:00:00.000Z'),
  ('st-kad', 'Kaduna', 'KAD', 'north-west', '2026-01-01T00:00:00.000Z'),
  ('st-enu', 'Enugu', 'ENU', 'south-east', '2026-01-01T00:00:00.000Z'),
  ('st-riv', 'Rivers', 'RIV', 'south-south', '2026-01-01T00:00:00.000Z'),
  ('st-lag', 'Lagos', 'LAG', 'south-west', '2026-01-01T00:00:00.000Z'),
  ('st-oyo', 'Oyo', 'OYO', 'south-west', '2026-01-01T00:00:00.000Z');

INSERT INTO geo_lgas (id, state_id, name, code, created_at) VALUES
  ('lga-amc', 'st-fct', 'Municipal', 'AMC', '2026-01-01T00:00:00.000Z'),
  ('lga-min', 'st-nig', 'Minna', 'MIN', '2026-01-01T00:00:00.000Z'),
  ('lga-kat', 'st-bau', 'Katagum', 'KAT', '2026-01-01T00:00:00.000Z'),
  ('lga-gan', 'st-bau', 'Ganjuwa', 'GAN', '2026-01-01T00:00:00.000Z'),
  ('lga-dar', 'st-bau', 'Darazo', 'DAR', '2026-01-01T00:00:00.000Z'),
  ('lga-zak', 'st-bau', 'Zaki', 'ZAK', '2026-01-01T00:00:00.000Z'),
  ('lga-mmc', 'st-bor', 'Maiduguri', 'MMC', '2026-01-01T00:00:00.000Z'),
  ('lga-nas', 'st-kan', 'Nassarawa', 'NAS', '2026-01-01T00:00:00.000Z'),
  ('lga-fal', 'st-kan', 'Fagge', 'FAL', '2026-01-01T00:00:00.000Z'),
  ('lga-kdn', 'st-kad', 'Kaduna North', 'KDN', '2026-01-01T00:00:00.000Z'),
  ('lga-ens', 'st-enu', 'Enugu South', 'ENS', '2026-01-01T00:00:00.000Z'),
  ('lga-phc', 'st-riv', 'Port Harcourt', 'PHC', '2026-01-01T00:00:00.000Z'),
  ('lga-ike', 'st-lag', 'Ikeja', 'IKE', '2026-01-01T00:00:00.000Z'),
  ('lga-eti', 'st-lag', 'Eti-Osa', 'ETI', '2026-01-01T00:00:00.000Z'),
  ('lga-iba', 'st-oyo', 'Ibadan North', 'IBA', '2026-01-01T00:00:00.000Z');

INSERT INTO geo_wards (id, lga_id, name, code, created_at) VALUES
  ('wrd-04', 'lga-kat', 'Ward 04', 'W04', '2026-01-01T00:00:00.000Z'),
  ('wrd-01', 'lga-kat', 'Ward 01', 'W01', '2026-01-01T00:00:00.000Z'),
  ('wrd-02', 'lga-kat', 'Ward 02', 'W02', '2026-01-01T00:00:00.000Z'),
  ('wrd-g1', 'lga-gan', 'Ward 01', 'W01', '2026-01-01T00:00:00.000Z'),
  ('wrd-g2', 'lga-gan', 'Ward 02', 'W02', '2026-01-01T00:00:00.000Z'),
  ('wrd-z1', 'lga-zak', 'Ward 01', 'W01', '2026-01-01T00:00:00.000Z'),
  ('wrd-amc', 'lga-amc', 'Ward 01', 'W01', '2026-01-01T00:00:00.000Z'),
  ('wrd-ike1', 'lga-ike', 'Ward 01', 'W01', '2026-01-01T00:00:00.000Z');

INSERT INTO geo_polling_units (id, ward_id, name, code, created_at) VALUES
  ('pu-001', 'wrd-04', 'PU 001 — Central Primary School', 'PU001', '2026-01-01T00:00:00.000Z'),
  ('pu-002', 'wrd-04', 'PU 002', 'PU002', '2026-01-01T00:00:00.000Z'),
  ('pu-003', 'wrd-04', 'PU 003', 'PU003', '2026-01-01T00:00:00.000Z'),
  ('pu-004', 'wrd-04', 'PU 004', 'PU004', '2026-01-01T00:00:00.000Z'),
  ('pu-101', 'wrd-01', 'PU 101', 'PU101', '2026-01-01T00:00:00.000Z'),
  ('pu-102', 'wrd-01', 'PU 102', 'PU102', '2026-01-01T00:00:00.000Z'),
  ('pu-z01', 'wrd-z1', 'PU 201', 'PU201', '2026-01-01T00:00:00.000Z'),
  ('pu-fct1', 'wrd-amc', 'PU 301', 'PU301', '2026-01-01T00:00:00.000Z'),
  ('pu-ike1', 'wrd-ike1', 'PU 401', 'PU401', '2026-01-01T00:00:00.000Z');
