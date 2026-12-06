-- Central political party registry. Parties are reusable across elections/contests.
-- Stable UUID primary keys; uniqueness is enforced on normalized name/acronym.

CREATE TABLE political_parties (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  name_normalized TEXT NOT NULL,
  acronym TEXT NOT NULL,
  acronym_normalized TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'INACTIVE')),
  logo_object_key TEXT,
  logo_content_type TEXT,
  logo_byte_size INTEGER,
  logo_etag TEXT,
  logo_uploaded_at TEXT,
  created_by_user_id TEXT NOT NULL REFERENCES users (id),
  updated_by_user_id TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX political_parties_name_normalized
  ON political_parties (name_normalized);

CREATE UNIQUE INDEX political_parties_acronym_normalized
  ON political_parties (acronym_normalized);

CREATE INDEX political_parties_status
  ON political_parties (status);

CREATE INDEX political_parties_updated_at
  ON political_parties (updated_at);

CREATE INDEX political_parties_name
  ON political_parties (name);

CREATE INDEX political_parties_acronym
  ON political_parties (acronym);
