-- Phase 6: result submissions (EC8A-inspired). Evidence files are Phase 7.

CREATE TABLE result_submissions (
  id TEXT PRIMARY KEY NOT NULL,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE RESTRICT,
  contest_id TEXT NOT NULL REFERENCES election_contests (id) ON DELETE RESTRICT,
  polling_unit_id TEXT NOT NULL REFERENCES geo_polling_units (id) ON DELETE RESTRICT,
  submitted_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  submission_reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('SUBMITTED', 'CORRECTED', 'DELETED')),
  registered_voters INTEGER NOT NULL CHECK (registered_voters >= 0),
  accredited_voters INTEGER NOT NULL CHECK (accredited_voters >= 0),
  ballot_papers_issued INTEGER NOT NULL CHECK (ballot_papers_issued >= 0),
  unused_ballot_papers INTEGER NOT NULL CHECK (unused_ballot_papers >= 0),
  spoilt_ballot_papers INTEGER NOT NULL CHECK (spoilt_ballot_papers >= 0),
  rejected_ballots INTEGER NOT NULL CHECK (rejected_ballots >= 0),
  total_valid_votes INTEGER NOT NULL CHECK (total_valid_votes >= 0),
  total_votes_cast INTEGER NOT NULL CHECK (total_votes_cast >= 0),
  version INTEGER NOT NULL DEFAULT 1,
  submitted_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- One active (non-deleted) submission per election/contest/PU.
CREATE UNIQUE INDEX result_submissions_active_unique
  ON result_submissions (election_id, contest_id, polling_unit_id)
  WHERE status IN ('SUBMITTED', 'CORRECTED');

CREATE INDEX result_submissions_election ON result_submissions (election_id);
CREATE INDEX result_submissions_contest ON result_submissions (contest_id);
CREATE INDEX result_submissions_polling_unit ON result_submissions (polling_unit_id);
CREATE INDEX result_submissions_submitted_by ON result_submissions (submitted_by_user_id);
CREATE INDEX result_submissions_submitted_at ON result_submissions (submitted_at);
CREATE INDEX result_submissions_status ON result_submissions (status);

CREATE TABLE result_party_votes (
  id TEXT PRIMARY KEY NOT NULL,
  submission_id TEXT NOT NULL REFERENCES result_submissions (id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES political_parties (id) ON DELETE RESTRICT,
  votes INTEGER NOT NULL CHECK (votes >= 0),
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX result_party_votes_unique
  ON result_party_votes (submission_id, party_id);

CREATE INDEX result_party_votes_submission ON result_party_votes (submission_id);
CREATE INDEX result_party_votes_party ON result_party_votes (party_id);

CREATE TABLE result_submission_history (
  id TEXT PRIMARY KEY NOT NULL,
  submission_id TEXT NOT NULL REFERENCES result_submissions (id) ON DELETE RESTRICT,
  operation TEXT NOT NULL CHECK (operation IN ('SUBMITTED', 'CORRECTED', 'DELETED')),
  actor_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  reason TEXT,
  previous_snapshot_json TEXT,
  next_snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX result_submission_history_submission
  ON result_submission_history (submission_id);
CREATE INDEX result_submission_history_created
  ON result_submission_history (created_at);

CREATE TABLE result_submission_idempotency (
  id TEXT PRIMARY KEY NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  submission_id TEXT NOT NULL REFERENCES result_submissions (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX result_submission_idempotency_unique
  ON result_submission_idempotency (actor_user_id, idempotency_key);

CREATE INDEX result_submission_idempotency_submission
  ON result_submission_idempotency (submission_id);
