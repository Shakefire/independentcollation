import { sqliteTable, text, integer, blob, uniqueIndex, index } from "drizzle-orm/sqlite-core";

export const geoStates = sqliteTable("geo_states", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  regionId: text("region_id").notNull(),
  createdAt: text("created_at").notNull(),
});

export const geoLgas = sqliteTable(
  "geo_lgas",
  {
    id: text("id").primaryKey(),
    stateId: text("state_id")
      .notNull()
      .references(() => geoStates.id),
    name: text("name").notNull(),
    code: text("code").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("geo_lgas_state_code").on(table.stateId, table.code)],
);

export const geoWards = sqliteTable(
  "geo_wards",
  {
    id: text("id").primaryKey(),
    lgaId: text("lga_id")
      .notNull()
      .references(() => geoLgas.id),
    name: text("name").notNull(),
    code: text("code").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("geo_wards_lga_code").on(table.lgaId, table.code)],
);

export const geoPollingUnits = sqliteTable(
  "geo_polling_units",
  {
    id: text("id").primaryKey(),
    wardId: text("ward_id")
      .notNull()
      .references(() => geoWards.id),
    name: text("name").notNull(),
    code: text("code").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("geo_polling_units_ward_code").on(table.wardId, table.code)],
);

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    accountStatus: text("account_status").notNull().default("active"),
    loginId: text("login_id").unique(),
    phone: text("phone"),
    mustChangePassword: integer("must_change_password").notNull().default(0),
    temporaryPasswordExpiresAt: text("temporary_password_expires_at"),
    lastLoginAt: text("last_login_at"),
    stateId: text("state_id").references(() => geoStates.id),
    lgaId: text("lga_id").references(() => geoLgas.id),
    wardId: text("ward_id").references(() => geoWards.id),
    pollingUnitId: text("polling_unit_id").references(() => geoPollingUnits.id),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("users_state_id").on(table.stateId),
    index("users_lga_id").on(table.lgaId),
    index("users_ward_id").on(table.wardId),
    index("users_polling_unit_id").on(table.pollingUnitId),
    index("users_account_status").on(table.accountStatus),
    index("users_created_at").on(table.createdAt),
  ],
);

export const loginIdCounters = sqliteTable("login_id_counters", {
  prefix: text("prefix").primaryKey(),
  nextSerial: integer("next_serial").notNull(),
});

export const userRoles = sqliteTable(
  "user_roles",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("user_roles_user_role").on(table.userId, table.role)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    accessTokenHash: text("access_token_hash").notNull().unique(),
    refreshTokenHash: text("refresh_token_hash").notNull().unique(),
    accessExpiresAt: text("access_expires_at").notNull(),
    refreshExpiresAt: text("refresh_expires_at").notNull(),
    revokedAt: text("revoked_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("sessions_user_id").on(table.userId)],
);

export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id"),
    scopeJson: text("scope_json"),
    outcome: text("outcome").notNull(),
    detailJson: text("detail_json"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("audit_events_created_at").on(table.createdAt),
    index("audit_events_action").on(table.action),
  ],
);

export const userExports = sqliteTable(
  "user_exports",
  {
    id: text("id").primaryKey(),
    reference: text("reference").notNull().unique(),
    fileName: text("file_name").notNull(),
    format: text("format").notNull(),
    scope: text("scope").notNull(),
    stateId: text("state_id"),
    lgaId: text("lga_id"),
    wardId: text("ward_id"),
    pollingUnitId: text("polling_unit_id"),
    rolesJson: text("roles_json").notNull(),
    accountStatusFilter: text("account_status_filter").notNull(),
    userCount: integer("user_count").notNull().default(0),
    includesTemporaryPasswords: integer("includes_temporary_passwords").notNull().default(0),
    status: text("status").notNull(),
    createdByUserId: text("created_by_user_id").notNull(),
    createdAt: text("created_at").notNull(),
    completedAt: text("completed_at"),
    expiresAt: text("expires_at"),
    failureReason: text("failure_reason"),
    geographyLabel: text("geography_label"),
    fileContent: blob("file_content", { mode: "buffer" }),
    contentType: text("content_type"),
  },
  (table) => [
    index("user_exports_created_at").on(table.createdAt),
    index("user_exports_status").on(table.status),
  ],
);

export const userExportSecrets = sqliteTable("user_export_secrets", {
  exportId: text("export_id")
    .primaryKey()
    .references(() => userExports.id),
  ciphertext: text("ciphertext").notNull(),
  iv: text("iv").notNull(),
  expiresAt: text("expires_at").notNull(),
  consumedAt: text("consumed_at"),
  createdAt: text("created_at").notNull(),
});

export const authLoginAttempts = sqliteTable(
  "auth_login_attempts",
  {
    id: text("id").primaryKey(),
    attemptKey: text("attempt_key").notNull(),
    attemptType: text("attempt_type").notNull(),
    succeeded: integer("succeeded").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("auth_login_attempts_key_created").on(table.attemptKey, table.createdAt),
    index("auth_login_attempts_type_created").on(table.attemptType, table.createdAt),
  ],
);

export const politicalParties = sqliteTable(
  "political_parties",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    nameNormalized: text("name_normalized").notNull(),
    acronym: text("acronym").notNull(),
    acronymNormalized: text("acronym_normalized").notNull(),
    description: text("description"),
    status: text("status").notNull(),
    logoObjectKey: text("logo_object_key"),
    logoContentType: text("logo_content_type"),
    logoByteSize: integer("logo_byte_size"),
    logoEtag: text("logo_etag"),
    logoUploadedAt: text("logo_uploaded_at"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => users.id),
    updatedByUserId: text("updated_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("political_parties_name_normalized").on(table.nameNormalized),
    uniqueIndex("political_parties_acronym_normalized").on(table.acronymNormalized),
    index("political_parties_status").on(table.status),
    index("political_parties_updated_at").on(table.updatedAt),
    index("political_parties_name").on(table.name),
    index("political_parties_acronym").on(table.acronym),
  ],
);

export const elections = sqliteTable(
  "elections",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    electionType: text("election_type").notNull(),
    electionDate: text("election_date").notNull(),
    year: integer("year").notNull(),
    description: text("description"),
    coverageLevel: text("coverage_level").notNull(),
    status: text("status").notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => users.id),
    updatedByUserId: text("updated_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("elections_status").on(table.status),
    index("elections_year").on(table.year),
    index("elections_election_date").on(table.electionDate),
    index("elections_updated_at").on(table.updatedAt),
    index("elections_name").on(table.name),
    index("elections_election_type").on(table.electionType),
  ],
);

export const electionCoverageItems = sqliteTable(
  "election_coverage_items",
  {
    id: text("id").primaryKey(),
    electionId: text("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    geoType: text("geo_type").notNull(),
    geoId: text("geo_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("election_coverage_items_unique").on(table.electionId, table.geoType, table.geoId),
    index("election_coverage_items_election").on(table.electionId),
  ],
);

export const electionContests = sqliteTable(
  "election_contests",
  {
    id: text("id").primaryKey(),
    electionId: text("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameNormalized: text("name_normalized").notNull(),
    position: text("position").notNull(),
    constituency: text("constituency"),
    scopeLevel: text("scope_level").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => users.id),
    updatedByUserId: text("updated_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("election_contests_election_name").on(table.electionId, table.nameNormalized),
    index("election_contests_election").on(table.electionId),
  ],
);

export const contestCoverageItems = sqliteTable(
  "contest_coverage_items",
  {
    id: text("id").primaryKey(),
    contestId: text("contest_id")
      .notNull()
      .references(() => electionContests.id, { onDelete: "cascade" }),
    geoType: text("geo_type").notNull(),
    geoId: text("geo_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("contest_coverage_items_unique").on(table.contestId, table.geoType, table.geoId),
    index("contest_coverage_items_contest").on(table.contestId),
  ],
);

export const contestParties = sqliteTable(
  "contest_parties",
  {
    id: text("id").primaryKey(),
    contestId: text("contest_id")
      .notNull()
      .references(() => electionContests.id, { onDelete: "cascade" }),
    partyId: text("party_id")
      .notNull()
      .references(() => politicalParties.id),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("contest_parties_unique").on(table.contestId, table.partyId),
    index("contest_parties_contest").on(table.contestId),
    index("contest_parties_party").on(table.partyId),
  ],
);

export const resultSubmissions = sqliteTable(
  "result_submissions",
  {
    id: text("id").primaryKey(),
    electionId: text("election_id")
      .notNull()
      .references(() => elections.id),
    contestId: text("contest_id")
      .notNull()
      .references(() => electionContests.id),
    pollingUnitId: text("polling_unit_id")
      .notNull()
      .references(() => geoPollingUnits.id),
    submittedByUserId: text("submitted_by_user_id")
      .notNull()
      .references(() => users.id),
    submissionReference: text("submission_reference").notNull().unique(),
    status: text("status").notNull(),
    registeredVoters: integer("registered_voters").notNull(),
    accreditedVoters: integer("accredited_voters").notNull(),
    ballotPapersIssued: integer("ballot_papers_issued").notNull(),
    unusedBallotPapers: integer("unused_ballot_papers").notNull(),
    spoiltBallotPapers: integer("spoilt_ballot_papers").notNull(),
    rejectedBallots: integer("rejected_ballots").notNull(),
    totalValidVotes: integer("total_valid_votes").notNull(),
    totalVotesCast: integer("total_votes_cast").notNull(),
    version: integer("version").notNull().default(1),
    submittedAt: text("submitted_at").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    evidenceStatus: text("evidence_status").notNull().default("PENDING"),
    evidenceCompletedAt: text("evidence_completed_at"),
  },
  (table) => [
    index("result_submissions_election").on(table.electionId),
    index("result_submissions_contest").on(table.contestId),
    index("result_submissions_polling_unit").on(table.pollingUnitId),
    index("result_submissions_submitted_by").on(table.submittedByUserId),
    index("result_submissions_submitted_at").on(table.submittedAt),
    index("result_submissions_status").on(table.status),
    index("result_submissions_evidence_status").on(table.evidenceStatus),
  ],
);

export const submissionEvidence = sqliteTable(
  "submission_evidence",
  {
    id: text("id").primaryKey(),
    submissionId: text("submission_id")
      .notNull()
      .references(() => resultSubmissions.id),
    electionId: text("election_id")
      .notNull()
      .references(() => elections.id),
    contestId: text("contest_id")
      .notNull()
      .references(() => electionContests.id),
    pollingUnitId: text("polling_unit_id")
      .notNull()
      .references(() => geoPollingUnits.id),
    uploadedByUserId: text("uploaded_by_user_id")
      .notNull()
      .references(() => users.id),
    evidenceType: text("evidence_type").notNull(),
    originalFilename: text("original_filename").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    mimeType: text("mime_type"),
    fileExtension: text("file_extension"),
    fileSizeBytes: integer("file_size_bytes"),
    checksumSha256: text("checksum_sha256"),
    uploadStatus: text("upload_status").notNull(),
    verificationStatus: text("verification_status").notNull(),
    verifiedAt: text("verified_at"),
    rejectedReason: text("rejected_reason"),
    replacesEvidenceId: text("replaces_evidence_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("submission_evidence_submission").on(table.submissionId),
    index("submission_evidence_type").on(table.evidenceType),
    index("submission_evidence_status").on(table.uploadStatus),
    index("submission_evidence_polling_unit").on(table.pollingUnitId),
    index("submission_evidence_uploaded_by").on(table.uploadedByUserId),
  ],
);

export const evidenceUploadSessions = sqliteTable(
  "evidence_upload_sessions",
  {
    id: text("id").primaryKey(),
    evidenceId: text("evidence_id")
      .notNull()
      .references(() => submissionEvidence.id, { onDelete: "cascade" }),
    uploadedByUserId: text("uploaded_by_user_id")
      .notNull()
      .references(() => users.id),
    submissionId: text("submission_id")
      .notNull()
      .references(() => resultSubmissions.id),
    storageKey: text("storage_key").notNull(),
    uploadMethod: text("upload_method").notNull(),
    expectedSizeBytes: integer("expected_size_bytes").notNull(),
    expectedChecksumSha256: text("expected_checksum_sha256"),
    declaredMimeType: text("declared_mime_type").notNull(),
    multipartUploadId: text("multipart_upload_id"),
    uploadTokenHash: text("upload_token_hash").notNull(),
    expiresAt: text("expires_at").notNull(),
    state: text("state").notNull(),
    bytesReceived: integer("bytes_received").notNull().default(0),
    partCount: integer("part_count").notNull().default(0),
    completedPartsJson: text("completed_parts_json"),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    completedAt: text("completed_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("evidence_upload_sessions_evidence").on(table.evidenceId),
    index("evidence_upload_sessions_owner").on(table.uploadedByUserId),
    index("evidence_upload_sessions_state").on(table.state),
    index("evidence_upload_sessions_expires").on(table.expiresAt),
  ],
);

export const evidenceCleanupRuns = sqliteTable("evidence_cleanup_runs", {
  id: text("id").primaryKey(),
  startedAt: text("started_at").notNull(),
  finishedAt: text("finished_at"),
  expiredSessions: integer("expired_sessions").notNull().default(0),
  orphanObjectsNoted: integer("orphan_objects_noted").notNull().default(0),
  abortedMultiparts: integer("aborted_multiparts").notNull().default(0),
  detailJson: text("detail_json"),
  createdAt: text("created_at").notNull(),
});

export const evidenceVerificationJobs = sqliteTable(
  "evidence_verification_jobs",
  {
    id: text("id").primaryKey(),
    evidenceId: text("evidence_id")
      .notNull()
      .references(() => submissionEvidence.id, { onDelete: "cascade" }),
    uploadSessionId: text("upload_session_id")
      .notNull()
      .references(() => evidenceUploadSessions.id, { onDelete: "cascade" }),
    state: text("state").notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    expectedChecksumSha256: text("expected_checksum_sha256"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    processedAt: text("processed_at"),
  },
  (table) => [
    index("evidence_verification_jobs_state").on(table.state),
    index("evidence_verification_jobs_evidence").on(table.evidenceId),
    index("evidence_verification_jobs_created").on(table.createdAt),
  ],
);

export const resultPartyVotes = sqliteTable(
  "result_party_votes",
  {
    id: text("id").primaryKey(),
    submissionId: text("submission_id")
      .notNull()
      .references(() => resultSubmissions.id, { onDelete: "cascade" }),
    partyId: text("party_id")
      .notNull()
      .references(() => politicalParties.id),
    votes: integer("votes").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("result_party_votes_unique").on(table.submissionId, table.partyId),
    index("result_party_votes_submission").on(table.submissionId),
    index("result_party_votes_party").on(table.partyId),
  ],
);

export const resultSubmissionHistory = sqliteTable(
  "result_submission_history",
  {
    id: text("id").primaryKey(),
    submissionId: text("submission_id")
      .notNull()
      .references(() => resultSubmissions.id),
    operation: text("operation").notNull(),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason"),
    previousSnapshotJson: text("previous_snapshot_json"),
    nextSnapshotJson: text("next_snapshot_json").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("result_submission_history_submission").on(table.submissionId),
    index("result_submission_history_created").on(table.createdAt),
  ],
);

export const resultSubmissionIdempotency = sqliteTable(
  "result_submission_idempotency",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    submissionId: text("submission_id")
      .notNull()
      .references(() => resultSubmissions.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("result_submission_idempotency_unique").on(
      table.actorUserId,
      table.idempotencyKey,
    ),
    index("result_submission_idempotency_submission").on(table.submissionId),
  ],
);

/** Official publication gate for public website (Phase 10). */
export const resultPublications = sqliteTable(
  "result_publications",
  {
    id: text("id").primaryKey(),
    electionId: text("election_id")
      .notNull()
      .references(() => elections.id),
    contestId: text("contest_id")
      .notNull()
      .references(() => electionContests.id),
    status: text("status").notNull(),
    version: integer("version").notNull().default(1),
    includeReportingProgress: integer("include_reporting_progress").notNull().default(1),
    includePublicEvidence: integer("include_public_evidence").notNull().default(0),
    publishedByUserId: text("published_by_user_id")
      .notNull()
      .references(() => users.id),
    publishedAt: text("published_at").notNull(),
    updatedByUserId: text("updated_by_user_id")
      .notNull()
      .references(() => users.id),
    updatedAt: text("updated_at").notNull(),
    withdrawnByUserId: text("withdrawn_by_user_id").references(() => users.id),
    withdrawnAt: text("withdrawn_at"),
    withdrawReason: text("withdraw_reason"),
    lastUpdateReason: text("last_update_reason"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("result_publications_election").on(table.electionId),
    index("result_publications_contest").on(table.contestId),
    index("result_publications_status").on(table.status),
    index("result_publications_updated_at").on(table.updatedAt),
  ],
);

export const resultPublicationEvents = sqliteTable(
  "result_publication_events",
  {
    id: text("id").primaryKey(),
    publicationId: text("publication_id")
      .notNull()
      .references(() => resultPublications.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason"),
    detailJson: text("detail_json"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("result_publication_events_publication").on(table.publicationId),
    index("result_publication_events_created").on(table.createdAt),
  ],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    readAt: text("read_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("notifications_user_created").on(table.userId, table.createdAt),
    index("notifications_user_read").on(table.userId, table.readAt),
  ],
);
