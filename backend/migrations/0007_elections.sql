-- Election and contest management. Parties join via contest_parties (stable party ids).
-- Structural edits are application-gated to DRAFT; FKs protect referential integrity.

CREATE TABLE elections (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  election_type TEXT NOT NULL CHECK (
    election_type IN (
      'Presidential Election',
      'Governorship Election',
      'National Assembly Election',
      'State Assembly Election',
      'FCT Area Council Election',
      'Local Government Election'
    )
  ),
  election_date TEXT NOT NULL,
  year INTEGER NOT NULL,
  description TEXT,
  coverage_level TEXT NOT NULL CHECK (
    coverage_level IN ('national', 'regional', 'state', 'lga', 'ward', 'polling_unit')
  ),
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'OPEN', 'CLOSED')),
  created_by_user_id TEXT NOT NULL REFERENCES users (id),
  updated_by_user_id TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX elections_status ON elections (status);
CREATE INDEX elections_year ON elections (year);
CREATE INDEX elections_election_date ON elections (election_date);
CREATE INDEX elections_updated_at ON elections (updated_at);
CREATE INDEX elections_name ON elections (name);
CREATE INDEX elections_election_type ON elections (election_type);

CREATE TABLE election_coverage_items (
  id TEXT PRIMARY KEY NOT NULL,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  geo_type TEXT NOT NULL CHECK (
    geo_type IN ('region', 'state', 'lga', 'ward', 'polling_unit')
  ),
  geo_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX election_coverage_items_unique
  ON election_coverage_items (election_id, geo_type, geo_id);

CREATE INDEX election_coverage_items_election
  ON election_coverage_items (election_id);

CREATE TABLE election_contests (
  id TEXT PRIMARY KEY NOT NULL,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_normalized TEXT NOT NULL,
  position TEXT NOT NULL,
  constituency TEXT,
  scope_level TEXT NOT NULL CHECK (
    scope_level IN (
      'national',
      'regional',
      'state',
      'lga',
      'ward',
      'polling_unit',
      'constituency_label'
    )
  ),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by_user_id TEXT NOT NULL REFERENCES users (id),
  updated_by_user_id TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX election_contests_election_name
  ON election_contests (election_id, name_normalized);

CREATE INDEX election_contests_election
  ON election_contests (election_id);

CREATE TABLE contest_coverage_items (
  id TEXT PRIMARY KEY NOT NULL,
  contest_id TEXT NOT NULL REFERENCES election_contests (id) ON DELETE CASCADE,
  geo_type TEXT NOT NULL CHECK (
    geo_type IN ('region', 'state', 'lga', 'ward', 'polling_unit')
  ),
  geo_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX contest_coverage_items_unique
  ON contest_coverage_items (contest_id, geo_type, geo_id);

CREATE INDEX contest_coverage_items_contest
  ON contest_coverage_items (contest_id);

CREATE TABLE contest_parties (
  id TEXT PRIMARY KEY NOT NULL,
  contest_id TEXT NOT NULL REFERENCES election_contests (id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES political_parties (id),
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX contest_parties_unique
  ON contest_parties (contest_id, party_id);

CREATE INDEX contest_parties_contest ON contest_parties (contest_id);
CREATE INDEX contest_parties_party ON contest_parties (party_id);
