-- Phase 10: official result publication (gate for public website).
-- Submitting or closing an election does NOT publish. Only Super Admin publication does.

CREATE TABLE result_publications (
  id TEXT PRIMARY KEY NOT NULL,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE RESTRICT,
  contest_id TEXT NOT NULL REFERENCES election_contests (id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('PUBLISHED', 'WITHDRAWN')),
  version INTEGER NOT NULL DEFAULT 1,
  include_reporting_progress INTEGER NOT NULL DEFAULT 1,
  include_public_evidence INTEGER NOT NULL DEFAULT 0,
  published_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  published_at TEXT NOT NULL,
  updated_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL,
  withdrawn_by_user_id TEXT REFERENCES users (id) ON DELETE RESTRICT,
  withdrawn_at TEXT,
  withdraw_reason TEXT,
  last_update_reason TEXT,
  created_at TEXT NOT NULL
);

-- At most one active publication per election+contest.
CREATE UNIQUE INDEX result_publications_active_unique
  ON result_publications (election_id, contest_id)
  WHERE status = 'PUBLISHED';

CREATE INDEX result_publications_election ON result_publications (election_id);
CREATE INDEX result_publications_contest ON result_publications (contest_id);
CREATE INDEX result_publications_status ON result_publications (status);
CREATE INDEX result_publications_updated_at ON result_publications (updated_at);

CREATE TABLE result_publication_events (
  id TEXT PRIMARY KEY NOT NULL,
  publication_id TEXT NOT NULL REFERENCES result_publications (id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('PUBLISH', 'UPDATE', 'WITHDRAW')),
  actor_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  reason TEXT,
  detail_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX result_publication_events_publication
  ON result_publication_events (publication_id);
CREATE INDEX result_publication_events_created
  ON result_publication_events (created_at);
