-- Phase 7: evidence & media for result submissions (private R2 via EVIDENCE_BUCKET).

-- Distinguish result-received from evidence-complete without changing SUBMITTED semantics.
-- Allowed values enforced in application code: PENDING | COMPLETE.
ALTER TABLE result_submissions ADD COLUMN evidence_status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE result_submissions ADD COLUMN evidence_completed_at TEXT;

CREATE INDEX result_submissions_evidence_status ON result_submissions (evidence_status);

CREATE TABLE submission_evidence (
  id TEXT PRIMARY KEY NOT NULL,
  submission_id TEXT NOT NULL REFERENCES result_submissions (id) ON DELETE RESTRICT,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE RESTRICT,
  contest_id TEXT NOT NULL REFERENCES election_contests (id) ON DELETE RESTRICT,
  polling_unit_id TEXT NOT NULL REFERENCES geo_polling_units (id) ON DELETE RESTRICT,
  uploaded_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  evidence_type TEXT NOT NULL CHECK (
    evidence_type IN ('EC8A_IMAGE', 'DECLARATION_VIDEO', 'SUPPORTING_DOCUMENT')
  ),
  original_filename TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT,
  file_extension TEXT,
  file_size_bytes INTEGER CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  checksum_sha256 TEXT,
  upload_status TEXT NOT NULL CHECK (
    upload_status IN (
      'PENDING_UPLOAD',
      'UPLOADED',
      'VERIFYING',
      'VERIFIED',
      'REJECTED',
      'FAILED',
      'DELETED'
    )
  ),
  verification_status TEXT NOT NULL CHECK (
    verification_status IN ('PENDING', 'PASSED', 'FAILED', 'NOT_APPLICABLE')
  ),
  verified_at TEXT,
  rejected_reason TEXT,
  replaces_evidence_id TEXT REFERENCES submission_evidence (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- At most one active (non-terminal) mandatory evidence row per type per submission.
CREATE UNIQUE INDEX submission_evidence_active_mandatory
  ON submission_evidence (submission_id, evidence_type)
  WHERE evidence_type IN ('EC8A_IMAGE', 'DECLARATION_VIDEO')
    AND upload_status IN ('PENDING_UPLOAD', 'UPLOADED', 'VERIFYING', 'VERIFIED');

CREATE INDEX submission_evidence_submission ON submission_evidence (submission_id);
CREATE INDEX submission_evidence_type ON submission_evidence (evidence_type);
CREATE INDEX submission_evidence_status ON submission_evidence (upload_status);
CREATE INDEX submission_evidence_polling_unit ON submission_evidence (polling_unit_id);
CREATE INDEX submission_evidence_uploaded_by ON submission_evidence (uploaded_by_user_id);

CREATE TABLE evidence_upload_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  evidence_id TEXT NOT NULL REFERENCES submission_evidence (id) ON DELETE CASCADE,
  uploaded_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  submission_id TEXT NOT NULL REFERENCES result_submissions (id) ON DELETE RESTRICT,
  storage_key TEXT NOT NULL,
  upload_method TEXT NOT NULL CHECK (upload_method IN ('DIRECT', 'MULTIPART')),
  expected_size_bytes INTEGER NOT NULL CHECK (expected_size_bytes > 0),
  expected_checksum_sha256 TEXT,
  declared_mime_type TEXT NOT NULL,
  multipart_upload_id TEXT,
  upload_token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK (
    state IN ('AUTHORIZED', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED', 'ABORTED', 'FAILED')
  ),
  bytes_received INTEGER NOT NULL DEFAULT 0,
  part_count INTEGER NOT NULL DEFAULT 0,
  completed_parts_json TEXT,
  failure_code TEXT,
  failure_message TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX evidence_upload_sessions_evidence ON evidence_upload_sessions (evidence_id);
CREATE INDEX evidence_upload_sessions_owner ON evidence_upload_sessions (uploaded_by_user_id);
CREATE INDEX evidence_upload_sessions_state ON evidence_upload_sessions (state);
CREATE INDEX evidence_upload_sessions_expires ON evidence_upload_sessions (expires_at);

CREATE TABLE evidence_cleanup_runs (
  id TEXT PRIMARY KEY NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  expired_sessions INTEGER NOT NULL DEFAULT 0,
  orphan_objects_noted INTEGER NOT NULL DEFAULT 0,
  aborted_multiparts INTEGER NOT NULL DEFAULT 0,
  detail_json TEXT,
  created_at TEXT NOT NULL
);
