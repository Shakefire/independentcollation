-- Phase 7b: durable verification outbox for async evidence integrity checks.
-- Upload bytes go client → R2 via presigned URLs; Workers only control and verify.

CREATE TABLE evidence_verification_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  evidence_id TEXT NOT NULL REFERENCES submission_evidence (id) ON DELETE CASCADE,
  upload_session_id TEXT NOT NULL REFERENCES evidence_upload_sessions (id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (
    state IN ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED')
  ),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  expected_checksum_sha256 TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  processed_at TEXT
);

CREATE INDEX evidence_verification_jobs_state ON evidence_verification_jobs (state);
CREATE INDEX evidence_verification_jobs_evidence ON evidence_verification_jobs (evidence_id);
CREATE INDEX evidence_verification_jobs_created ON evidence_verification_jobs (created_at);
