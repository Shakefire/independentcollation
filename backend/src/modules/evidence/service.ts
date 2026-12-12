import type {
  AuthUser,
  CompleteEvidenceUploadRequest,
  CreateEvidenceUploadRequest,
  EvidenceDto,
  EvidenceListResponse,
  EvidenceRequirementsResponse,
  EvidenceType,
  EvidenceUploadAuthorization,
} from "@election/api-contracts";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { createDb } from "../../db/client";
import {
  evidenceUploadSessions,
  resultSubmissions,
  submissionEvidence,
} from "../../db/schema";
import { AppError } from "../../shared/errors";
import { normalizeUploadedPartEtag } from "./etag";
import { requireSessionSecret } from "../../shared/types";
import { hashToken, randomToken } from "../../shared/security/token-generation";
import { recordAuditEvent } from "../audit/service";
import { assertCanViewEvidence, assertPuoOwnsSubmission, assertSuperAdmin } from "./access";
import { isSha256Hex, normalizeChecksumHex } from "./checksum";
import { mandatoryEvidenceVerified, refreshSubmissionEvidenceStatus } from "./completeness";
import { EVIDENCE_POLICY, buildEvidenceStorageKey, getCategoryConfig } from "./policy";
import {
  presignGetObject,
  presignPutObject,
  presignUploadPart,
  readR2S3Config,
  requireR2S3Config,
  useBindingUploadSimulation,
} from "./presign";
import { sniffEvidenceContent } from "./signatures";
import {
  createMultipartEvidenceUpload,
  deleteEvidenceObject,
  getEvidenceObject,
  getEvidenceObjectRange,
  headEvidenceObject,
  resumeMultipartEvidenceUpload,
} from "./storage";
import { enqueueEvidenceVerification } from "./verification";

type EvidenceRow = typeof submissionEvidence.$inferSelect;
type SessionRow = typeof evidenceUploadSessions.$inferSelect;

function toEvidenceDto(row: EvidenceRow): EvidenceDto {
  const downloadable = row.uploadStatus === "VERIFIED" && row.verificationStatus === "PASSED";
  return {
    id: row.id,
    submissionId: row.submissionId,
    electionId: row.electionId,
    contestId: row.contestId,
    pollingUnitId: row.pollingUnitId,
    uploadedByUserId: row.uploadedByUserId,
    evidenceType: row.evidenceType as EvidenceType,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    fileExtension: row.fileExtension,
    fileSizeBytes: row.fileSizeBytes,
    checksumSha256: row.checksumSha256,
    uploadStatus: row.uploadStatus as EvidenceDto["uploadStatus"],
    verificationStatus: row.verificationStatus as EvidenceDto["verificationStatus"],
    verifiedAt: row.verifiedAt,
    rejectedReason: row.rejectedReason,
    replacesEvidenceId: row.replacesEvidenceId,
    downloadPath: downloadable ? `/api/v1/evidence/${row.id}/download` : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function getEvidenceRequirements(): EvidenceRequirementsResponse {
  const categories = (Object.keys(EVIDENCE_POLICY.categories) as EvidenceType[]).map((type) => {
    const cfg = getCategoryConfig(type);
    return {
      evidenceType: type,
      required: cfg.required,
      label: cfg.label,
      acceptedMimeTypes: [...cfg.mimeTypes],
      maxBytes: cfg.maxBytes,
      uploadMethod: cfg.uploadMethod,
      durationLimitSeconds: cfg.durationLimitSeconds,
      durationEnforced: cfg.durationEnforced,
    };
  });
  return {
    categories,
    uploadAuthorizationTtlSeconds: Math.floor(EVIDENCE_POLICY.uploadTtlMs / 1000),
    multipartMinPartBytes: EVIDENCE_POLICY.multipart.minPartBytes,
    multipartMaxPartBytes: EVIDENCE_POLICY.multipart.maxPartBytes,
    recommendedPartBytes: EVIDENCE_POLICY.multipart.recommendedPartBytes,
    concurrentPartsPerVideo: EVIDENCE_POLICY.clientHints.concurrentPartsPerVideo,
    concurrentFilesPerOfficer: EVIDENCE_POLICY.clientHints.concurrentFilesPerOfficer,
    notes: [
      "File bytes upload directly to private R2 using short-lived presigned URLs. The API Worker is control plane only.",
      "Declaration videos use resumable multipart uploads. Persist uploadId, part numbers and ETags locally for resume.",
      "Client-supplied checksums detect transfer errors; the server independently verifies integrity asynchronously.",
      "Video duration is not verified server-side (no media-processing service).",
      "A submission is evidence-complete only after both EC8A_IMAGE and DECLARATION_VIDEO are verified.",
    ],
  };
}

async function loadSubmission(database: D1Database, submissionId: string) {
  const [row] = await createDb(database)
    .select()
    .from(resultSubmissions)
    .where(eq(resultSubmissions.id, submissionId))
    .limit(1);
  if (!row) throw new AppError(404, "NOT_FOUND", "Submission not found.");
  return row;
}

async function loadEvidence(database: D1Database, evidenceId: string) {
  const [row] = await createDb(database)
    .select()
    .from(submissionEvidence)
    .where(eq(submissionEvidence.id, evidenceId))
    .limit(1);
  if (!row) throw new AppError(404, "NOT_FOUND", "Evidence not found.");
  return row;
}

async function loadSession(database: D1Database, uploadId: string) {
  const [row] = await createDb(database)
    .select()
    .from(evidenceUploadSessions)
    .where(eq(evidenceUploadSessions.id, uploadId))
    .limit(1);
  if (!row) throw new AppError(404, "NOT_FOUND", "Upload session not found.");
  return row;
}

async function assertUploadRateLimit(database: D1Database, userId: string): Promise<void> {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const rows = await createDb(database)
    .select({ count: sql<number>`count(*)` })
    .from(evidenceUploadSessions)
    .where(
      and(
        eq(evidenceUploadSessions.uploadedByUserId, userId),
        gt(evidenceUploadSessions.createdAt, since),
      ),
    );
  const count = Number(rows[0]?.count ?? 0);
  if (count >= EVIDENCE_POLICY.maxUploadInitiationsPerHour) {
    throw new AppError(
      429,
      "RATE_LIMITED",
      "Too many evidence upload authorizations. Try again later.",
    );
  }
}

function assertDeclaredMime(type: EvidenceType, declared: string, filename: string): void {
  const cfg = getCategoryConfig(type);
  const normalized = declared.trim().toLowerCase();
  if (!(cfg.mimeTypes as readonly string[]).includes(normalized)) {
    throw new AppError(
      400,
      "INVALID_EVIDENCE",
      `Declared MIME type is not allowed for ${type}.`,
    );
  }
  const idx = filename.lastIndexOf(".");
  const ext = idx >= 0 ? filename.slice(idx + 1).toLowerCase() : "";
  if (ext && !(cfg.extensions as readonly string[]).includes(ext)) {
    throw new AppError(
      400,
      "INVALID_EVIDENCE",
      `File extension .${ext} is not allowed for ${type}.`,
    );
  }
}

async function assertSessionOwnerToken(
  env: Env,
  session: SessionRow,
  uploadToken: string,
  actor: AuthUser,
): Promise<void> {
  if (session.uploadedByUserId !== actor.id) {
    throw new AppError(403, "FORBIDDEN", "Upload session belongs to another user.");
  }
  if (session.state === "ABORTED" || session.state === "FAILED" || session.state === "EXPIRED") {
    throw new AppError(409, "UPLOAD_SESSION_INVALID", `Upload session is ${session.state}.`);
  }
  if (new Date(session.expiresAt).getTime() < Date.now() && session.state !== "COMPLETED") {
    await createDb(env.DB)
      .update(evidenceUploadSessions)
      .set({ state: "EXPIRED", updatedAt: new Date().toISOString() })
      .where(eq(evidenceUploadSessions.id, session.id));
    throw new AppError(409, "UPLOAD_EXPIRED", "Upload authorization has expired.");
  }
  const hash = await hashToken(uploadToken, requireSessionSecret(env));
  if (hash !== session.uploadTokenHash) {
    throw new AppError(403, "FORBIDDEN", "Invalid upload token.");
  }
}

async function tryResumeActiveUpload(
  env: Env,
  actor: AuthUser,
  input: CreateEvidenceUploadRequest,
): Promise<EvidenceUploadAuthorization | null> {
  const active = await env.DB.prepare(
    `SELECT id, upload_status AS uploadStatus, uploaded_by_user_id AS uploadedByUserId
     FROM submission_evidence
     WHERE submission_id = ? AND evidence_type = ?
       AND upload_status IN ('PENDING_UPLOAD','UPLOADED','VERIFYING','VERIFIED')
     LIMIT 1`,
  )
    .bind(input.submissionId, input.evidenceType)
    .first<{ id: string; uploadStatus: string; uploadedByUserId: string }>();
  if (!active) return null;
  if (active.uploadStatus === "VERIFYING" || active.uploadStatus === "VERIFIED") {
    throw new AppError(
      409,
      "EVIDENCE_EXISTS",
      `An active ${input.evidenceType} already exists for this submission.`,
    );
  }
  if (active.uploadedByUserId !== actor.id) {
    throw new AppError(
      409,
      "EVIDENCE_EXISTS",
      `An active ${input.evidenceType} already exists for this submission.`,
    );
  }

  const [session] = await createDb(env.DB)
    .select()
    .from(evidenceUploadSessions)
    .where(eq(evidenceUploadSessions.evidenceId, active.id))
    .orderBy(desc(evidenceUploadSessions.createdAt))
    .limit(1);
  if (!session || session.state === "ABORTED" || session.state === "FAILED" || session.state === "COMPLETED") {
    throw new AppError(
      409,
      "EVIDENCE_EXISTS",
      `An active ${input.evidenceType} already exists for this submission.`,
    );
  }

  const declaredMime = input.declaredMimeType.trim().toLowerCase();
  const checksum = input.expectedChecksumSha256
    ? normalizeChecksumHex(input.expectedChecksumSha256)
    : null;
  if (
    session.expectedSizeBytes !== input.expectedSizeBytes ||
    session.declaredMimeType !== declaredMime ||
    (session.expectedChecksumSha256 && checksum && session.expectedChecksumSha256 !== checksum)
  ) {
    throw new AppError(
      409,
      "CONFLICT",
      "An upload is already in progress for a different file. Finish or abort that upload first.",
    );
  }

  const cfg = getCategoryConfig(input.evidenceType);
  const simulate = useBindingUploadSimulation(env);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + EVIDENCE_POLICY.uploadTtlMs).toISOString();
  const expiresSeconds = Math.floor(EVIDENCE_POLICY.uploadTtlMs / 1000);
  const uploadToken = randomToken(32);
  const uploadTokenHash = await hashToken(uploadToken, requireSessionSecret(env));

  let presignedPutUrl: string | null = null;
  let putHeaders: Record<string, string> | null = null;
  if (cfg.uploadMethod === "DIRECT") {
    if (simulate) {
      presignedPutUrl = `binding-simulate://evidence/${session.id}`;
      putHeaders = {
        "content-type": declaredMime,
        "content-length": String(input.expectedSizeBytes),
      };
    } else {
      const signed = await presignPutObject(requireR2S3Config(env), {
        key: session.storageKey,
        contentType: declaredMime,
        expiresSeconds,
        contentLength: input.expectedSizeBytes,
      });
      presignedPutUrl = signed.url;
      putHeaders = signed.headers;
    }
  }

  await createDb(env.DB)
    .update(evidenceUploadSessions)
    .set({
      uploadTokenHash,
      expiresAt,
      state: session.bytesReceived > 0 || session.state === "IN_PROGRESS" ? "IN_PROGRESS" : "AUTHORIZED",
      failureCode: null,
      failureMessage: null,
      updatedAt: nowIso,
    })
    .where(eq(evidenceUploadSessions.id, session.id));

  await recordAuditEvent(env.DB, {
    actorUserId: actor.id,
    action: "evidence.upload_resumed",
    resourceType: "submission_evidence",
    resourceId: active.id,
    outcome: "success",
    detail: {
      submissionId: input.submissionId,
      evidenceType: input.evidenceType,
      uploadId: session.id,
      expectedSizeBytes: input.expectedSizeBytes,
    },
  });

  return {
    uploadId: session.id,
    evidenceId: active.id,
    evidenceType: input.evidenceType,
    uploadMethod: cfg.uploadMethod,
    storageKey: session.storageKey,
    expiresAt,
    maxBytes: cfg.maxBytes,
    uploadToken,
    contentUploadPath: null,
    partUploadPathTemplate: null,
    presignedPutUrl,
    putHeaders,
    multipartUploadId: session.multipartUploadId,
    minPartBytes: cfg.uploadMethod === "MULTIPART" ? EVIDENCE_POLICY.multipart.minPartBytes : null,
    maxPartBytes: cfg.uploadMethod === "MULTIPART" ? EVIDENCE_POLICY.multipart.maxPartBytes : null,
    recommendedPartBytes:
      cfg.uploadMethod === "MULTIPART" ? EVIDENCE_POLICY.multipart.recommendedPartBytes : null,
    bindingUploadSimulation: simulate,
  };
}

export async function createUploadAuthorization(
  env: Env,
  actor: AuthUser,
  input: CreateEvidenceUploadRequest,
): Promise<EvidenceUploadAuthorization> {
  const submission = await loadSubmission(env.DB, input.submissionId);
  assertPuoOwnsSubmission(actor, submission);

  const cfg = getCategoryConfig(input.evidenceType);
  assertDeclaredMime(input.evidenceType, input.declaredMimeType, input.originalFilename);
  if (input.expectedSizeBytes > cfg.maxBytes) {
    throw new AppError(
      400,
      "EVIDENCE_TOO_LARGE",
      `${cfg.label} must be ${cfg.maxBytes} bytes or smaller.`,
    );
  }
  if (input.expectedChecksumSha256 && !isSha256Hex(input.expectedChecksumSha256)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid checksum format.");
  }

  const simulate = useBindingUploadSimulation(env);
  if (!simulate) {
    requireR2S3Config(env);
  }

  if (!input.replacesEvidenceId && cfg.required) {
    const resumed = await tryResumeActiveUpload(env, actor, input);
    if (resumed) return resumed;
  }

  await assertUploadRateLimit(env.DB, actor.id);

  if (input.replacesEvidenceId) {
    const previous = await loadEvidence(env.DB, input.replacesEvidenceId);
    if (previous.submissionId !== submission.id) {
      throw new AppError(400, "VALIDATION_ERROR", "Replacement evidence must belong to this submission.");
    }
    if (previous.evidenceType !== input.evidenceType) {
      throw new AppError(400, "VALIDATION_ERROR", "Replacement must match the evidence type.");
    }
    if (!["REJECTED", "FAILED", "DELETED"].includes(previous.uploadStatus)) {
      if (previous.uploadStatus === "VERIFIED") {
        throw new AppError(
          409,
          "EVIDENCE_LOCKED",
          "Verified evidence cannot be replaced by a Polling Unit Officer.",
        );
      }
      throw new AppError(
        409,
        "CONFLICT",
        "Only rejected, failed, or deleted evidence can be replaced.",
      );
    }
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + EVIDENCE_POLICY.uploadTtlMs).toISOString();
  const expiresSeconds = Math.floor(EVIDENCE_POLICY.uploadTtlMs / 1000);
  const evidenceId = crypto.randomUUID();
  const uploadId = crypto.randomUUID();
  const keyToken = randomToken(18);
  const storageKey = buildEvidenceStorageKey(submission.id, evidenceId, keyToken);
  const uploadToken = randomToken(32);
  const uploadTokenHash = await hashToken(uploadToken, requireSessionSecret(env));
  const declaredMime = input.declaredMimeType.trim().toLowerCase();

  let multipartUploadId: string | null = null;
  if (cfg.uploadMethod === "MULTIPART") {
    const multipart = await createMultipartEvidenceUpload(env.EVIDENCE_BUCKET, storageKey, {
      contentType: declaredMime,
      submissionId: submission.id,
      evidenceId,
      uploadedByUserId: actor.id,
      evidenceType: input.evidenceType,
    });
    multipartUploadId = multipart.uploadId;
  }

  let presignedPutUrl: string | null = null;
  let putHeaders: Record<string, string> | null = null;
  if (cfg.uploadMethod === "DIRECT") {
    if (simulate) {
      presignedPutUrl = `binding-simulate://evidence/${uploadId}`;
      putHeaders = {
        "content-type": declaredMime,
        "content-length": String(input.expectedSizeBytes),
      };
    } else {
      const signed = await presignPutObject(requireR2S3Config(env), {
        key: storageKey,
        contentType: declaredMime,
        expiresSeconds,
        contentLength: input.expectedSizeBytes,
      });
      presignedPutUrl = signed.url;
      putHeaders = signed.headers;
    }
  }

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO submission_evidence (
           id, submission_id, election_id, contest_id, polling_unit_id, uploaded_by_user_id,
           evidence_type, original_filename, storage_key, mime_type, file_extension,
           file_size_bytes, checksum_sha256, upload_status, verification_status, verified_at,
           rejected_reason, replaces_evidence_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, 'PENDING_UPLOAD', 'PENDING',
           NULL, NULL, ?, ?, ?)`,
      ).bind(
        evidenceId,
        submission.id,
        submission.electionId,
        submission.contestId,
        submission.pollingUnitId,
        actor.id,
        input.evidenceType,
        input.originalFilename,
        storageKey,
        input.replacesEvidenceId ?? null,
        nowIso,
        nowIso,
      ),
      env.DB.prepare(
        `INSERT INTO evidence_upload_sessions (
           id, evidence_id, uploaded_by_user_id, submission_id, storage_key, upload_method,
           expected_size_bytes, expected_checksum_sha256, declared_mime_type, multipart_upload_id,
           upload_token_hash, expires_at, state, bytes_received, part_count, completed_parts_json,
           failure_code, failure_message, completed_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AUTHORIZED', 0, 0, NULL, NULL, NULL, NULL, ?, ?)`,
      ).bind(
        uploadId,
        evidenceId,
        actor.id,
        submission.id,
        storageKey,
        cfg.uploadMethod,
        input.expectedSizeBytes,
        input.expectedChecksumSha256
          ? normalizeChecksumHex(input.expectedChecksumSha256)
          : null,
        declaredMime,
        multipartUploadId,
        uploadTokenHash,
        expiresAt,
        nowIso,
        nowIso,
      ),
    ]);
  } catch (error) {
    if (multipartUploadId) {
      try {
        await resumeMultipartEvidenceUpload(
          env.EVIDENCE_BUCKET,
          storageKey,
          multipartUploadId,
        ).abort();
      } catch {
        // best-effort
      }
    }
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (message.includes("unique") || message.includes("constraint")) {
      if (!input.replacesEvidenceId && cfg.required) {
        const resumed = await tryResumeActiveUpload(env, actor, input);
        if (resumed) return resumed;
      }
      throw new AppError(
        409,
        "EVIDENCE_EXISTS",
        `An active ${input.evidenceType} already exists for this submission.`,
      );
    }
    throw new AppError(500, "WRITE_FAILED", "Could not create evidence upload authorization.");
  }

  await recordAuditEvent(env.DB, {
    actorUserId: actor.id,
    action: "evidence.upload_initiated",
    resourceType: "submission_evidence",
    resourceId: evidenceId,
    outcome: "success",
    detail: {
      submissionId: submission.id,
      evidenceType: input.evidenceType,
      expectedSizeBytes: input.expectedSizeBytes,
      uploadMethod: cfg.uploadMethod,
      replacesEvidenceId: input.replacesEvidenceId ?? null,
      transfer: "presigned-r2",
    },
  });

  return {
    uploadId,
    evidenceId,
    evidenceType: input.evidenceType,
    uploadMethod: cfg.uploadMethod,
    storageKey,
    expiresAt,
    maxBytes: cfg.maxBytes,
    uploadToken,
    /** @deprecated Worker byte proxy removed — use presignedPutUrl. */
    contentUploadPath: null,
    partUploadPathTemplate: null,
    presignedPutUrl,
    putHeaders,
    multipartUploadId,
    minPartBytes: cfg.uploadMethod === "MULTIPART" ? EVIDENCE_POLICY.multipart.minPartBytes : null,
    maxPartBytes: cfg.uploadMethod === "MULTIPART" ? EVIDENCE_POLICY.multipart.maxPartBytes : null,
    recommendedPartBytes:
      cfg.uploadMethod === "MULTIPART" ? EVIDENCE_POLICY.multipart.recommendedPartBytes : null,
    bindingUploadSimulation: simulate,
  };
}

export async function authorizeMultipartParts(
  env: Env,
  actor: AuthUser,
  uploadId: string,
  uploadToken: string,
  partNumbers: number[],
): Promise<{
  parts: Array<{ partNumber: number; uploadUrl: string; expiresAt: string }>;
  bindingUploadSimulation: boolean;
}> {
  const session = await loadSession(env.DB, uploadId);
  await assertSessionOwnerToken(env, session, uploadToken, actor);
  if (session.uploadMethod !== "MULTIPART" || !session.multipartUploadId) {
    throw new AppError(400, "VALIDATION_ERROR", "This upload session is not multipart.");
  }
  if (session.state === "COMPLETED") {
    throw new AppError(409, "UPLOAD_ALREADY_COMPLETED", "Upload session already completed.");
  }
  if (partNumbers.length === 0 || partNumbers.length > EVIDENCE_POLICY.multipart.maxPartsPerAuthorization) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Request between 1 and ${EVIDENCE_POLICY.multipart.maxPartsPerAuthorization} part numbers.`,
    );
  }
  for (const n of partNumbers) {
    if (!Number.isInteger(n) || n < 1 || n > 10_000) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid part number.");
    }
  }

  const simulate = useBindingUploadSimulation(env);
  const expiresSeconds = EVIDENCE_POLICY.partUrlTtlSeconds;
  const expiresAt = new Date(Date.now() + expiresSeconds * 1000).toISOString();

  if (simulate) {
    return {
      parts: partNumbers.map((partNumber) => ({
        partNumber,
        uploadUrl: `binding-simulate://evidence/${uploadId}/parts/${partNumber}`,
        expiresAt,
      })),
      bindingUploadSimulation: true,
    };
  }

  const config = requireR2S3Config(env);
  const parts = [];
  for (const partNumber of partNumbers) {
    const signed = await presignUploadPart(config, {
      key: session.storageKey,
      uploadId: session.multipartUploadId,
      partNumber,
      expiresSeconds,
    });
    parts.push({ partNumber, uploadUrl: signed.url, expiresAt });
  }

  await createDb(env.DB)
    .update(evidenceUploadSessions)
    .set({ state: "IN_PROGRESS", updatedAt: new Date().toISOString() })
    .where(eq(evidenceUploadSessions.id, session.id));

  return { parts, bindingUploadSimulation: false };
}

/**
 * Test/dev-only: write object bytes through the R2 binding to simulate a successful
 * client→R2 presigned PUT when S3 API credentials are not configured.
 */
export async function simulateBindingUpload(
  env: Env,
  actor: AuthUser,
  uploadId: string,
  uploadToken: string,
  body: ArrayBuffer,
  partNumber?: number,
): Promise<{ bytesReceived: number; etag: string | null }> {
  if (!useBindingUploadSimulation(env)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Binding upload simulation is only available in local/test without R2 S3 credentials.",
    );
  }
  const session = await loadSession(env.DB, uploadId);
  await assertSessionOwnerToken(env, session, uploadToken, actor);
  const bytes = new Uint8Array(body);
  if (bytes.byteLength === 0) {
    throw new AppError(400, "INVALID_EVIDENCE", "Uploaded file is empty.");
  }

  if (session.uploadMethod === "DIRECT") {
    if (bytes.byteLength !== session.expectedSizeBytes) {
      throw new AppError(400, "SIZE_MISMATCH", "Size does not match authorization.");
    }
    await env.EVIDENCE_BUCKET.put(session.storageKey, bytes, {
      httpMetadata: { contentType: session.declaredMimeType },
    });
    await createDb(env.DB)
      .update(evidenceUploadSessions)
      .set({
        state: "IN_PROGRESS",
        bytesReceived: bytes.byteLength,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(evidenceUploadSessions.id, session.id));
    return { bytesReceived: bytes.byteLength, etag: null };
  }

  if (!session.multipartUploadId || partNumber === undefined) {
    throw new AppError(400, "VALIDATION_ERROR", "Multipart simulation requires partNumber.");
  }
  const multipart = resumeMultipartEvidenceUpload(
    env.EVIDENCE_BUCKET,
    session.storageKey,
    session.multipartUploadId,
  );
  const uploaded = await multipart.uploadPart(partNumber, bytes);
  const existingParts: Array<{ partNumber: number; etag: string }> = session.completedPartsJson
    ? JSON.parse(session.completedPartsJson)
    : [];
  const nextParts = [
    ...existingParts.filter((p) => p.partNumber !== partNumber),
    { partNumber, etag: uploaded.etag },
  ].sort((a, b) => a.partNumber - b.partNumber);
  await createDb(env.DB)
    .update(evidenceUploadSessions)
    .set({
      state: "IN_PROGRESS",
      bytesReceived: session.bytesReceived + bytes.byteLength,
      partCount: nextParts.length,
      completedPartsJson: JSON.stringify(nextParts),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(evidenceUploadSessions.id, session.id));
  return { bytesReceived: bytes.byteLength, etag: uploaded.etag };
}

export async function completeUpload(
  env: Env,
  actor: AuthUser,
  uploadId: string,
  uploadToken: string,
  input: CompleteEvidenceUploadRequest,
): Promise<EvidenceDto & { verificationJobId: string | null }> {
  const session = await loadSession(env.DB, uploadId);
  const evidence = await loadEvidence(env.DB, session.evidenceId);
  assertPuoOwnsSubmission(actor, await loadSubmission(env.DB, evidence.submissionId));

  if (
    (session.state === "COMPLETED" || evidence.uploadStatus === "VERIFYING" || evidence.uploadStatus === "VERIFIED") &&
    evidence.verificationStatus === "PASSED"
  ) {
    await assertSessionOwnerToken(env, session, uploadToken, actor);
    return { ...toEvidenceDto(evidence), verificationJobId: null };
  }

  if (evidence.uploadStatus === "VERIFYING") {
    await assertSessionOwnerToken(env, session, uploadToken, actor);
    return { ...toEvidenceDto(evidence), verificationJobId: null };
  }

  await assertSessionOwnerToken(env, session, uploadToken, actor);

  const now = new Date().toISOString();

  if (session.uploadMethod === "MULTIPART") {
    if (!session.multipartUploadId) {
      throw new AppError(500, "INTERNAL", "Missing multipart upload id.");
    }
    const parts = input.parts?.length
      ? input.parts
      : session.completedPartsJson
        ? (JSON.parse(session.completedPartsJson) as Array<{ partNumber: number; etag: string }>)
        : [];
    if (!parts.length) {
      throw new AppError(400, "VALIDATION_ERROR", "Multipart completion requires part etags.");
    }
    const multipart = resumeMultipartEvidenceUpload(
      env.EVIDENCE_BUCKET,
      session.storageKey,
      session.multipartUploadId,
    );
    const uploadedParts = parts
      .slice()
      .sort((a, b) => a.partNumber - b.partNumber)
      .map((part) => ({
        partNumber: part.partNumber,
        // Presigned S3/R2 PUTs return a quoted ETag. The R2 binding complete()
        // call expects the bare value.
        etag: normalizeUploadedPartEtag(part.etag),
      }));
    try {
      await multipart.complete(uploadedParts);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not finish the multipart upload.";
      throw new AppError(400, "UPLOAD_COMPLETE_FAILED", message.slice(0, 300));
    }
  }

  const head = await headEvidenceObject(env.EVIDENCE_BUCKET, session.storageKey);
  if (!head) {
    throw new AppError(400, "OBJECT_MISSING", "Uploaded object was not found in storage.");
  }
  if (head.size !== session.expectedSizeBytes) {
    throw new AppError(
      400,
      "SIZE_MISMATCH",
      "Stored object size does not match the authorized expected size.",
    );
  }

  // Fast gate: leading-byte signature only. Full SHA-256 is async via queue.
  const headerObj = await getEvidenceObjectRange(env.EVIDENCE_BUCKET, session.storageKey, 64);
  if (!headerObj) {
    throw new AppError(400, "OBJECT_MISSING", "Could not read object header for verification.");
  }
  const headerBytes = new Uint8Array(await headerObj.arrayBuffer());
  const sniffed = sniffEvidenceContent(evidence.evidenceType as EvidenceType, headerBytes);

  const expectedChecksum =
    input.checksumSha256 ?? session.expectedChecksumSha256 ?? null;

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE evidence_upload_sessions
       SET state = 'COMPLETED', completed_at = ?, bytes_received = ?, updated_at = ?,
           completed_parts_json = COALESCE(?, completed_parts_json)
       WHERE id = ?`,
    ).bind(
      now,
      head.size,
      now,
      input.parts ? JSON.stringify(input.parts) : null,
      session.id,
    ),
    env.DB.prepare(
      `UPDATE submission_evidence
       SET upload_status = 'VERIFYING', verification_status = 'PENDING',
           mime_type = ?, file_extension = ?, file_size_bytes = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(sniffed.mimeType, sniffed.extension, head.size, now, evidence.id),
  ]);

  const jobId = await enqueueEvidenceVerification(env, {
    evidenceId: evidence.id,
    uploadSessionId: session.id,
    expectedChecksumSha256: expectedChecksum,
  });

  await recordAuditEvent(env.DB, {
    actorUserId: actor.id,
    action: "evidence.upload_completed",
    resourceType: "submission_evidence",
    resourceId: evidence.id,
    outcome: "success",
    detail: {
      submissionId: evidence.submissionId,
      evidenceType: evidence.evidenceType,
      fileSizeBytes: head.size,
      verificationJobId: jobId,
    },
  });

  const fresh = await loadEvidence(env.DB, evidence.id);
  return { ...toEvidenceDto(fresh), verificationJobId: jobId };
}

export async function abortUpload(
  env: Env,
  actor: AuthUser,
  uploadId: string,
  uploadToken: string,
  reason?: string,
): Promise<{ aborted: true }> {
  const session = await loadSession(env.DB, uploadId);
  await assertSessionOwnerToken(env, session, uploadToken, actor);
  if (session.state === "COMPLETED") {
    const evidence = await loadEvidence(env.DB, session.evidenceId);
    if (evidence.uploadStatus === "VERIFIED") {
      throw new AppError(409, "UPLOAD_ALREADY_COMPLETED", "Completed uploads cannot be aborted.");
    }
  }
  if (session.uploadMethod === "MULTIPART" && session.multipartUploadId) {
    try {
      await resumeMultipartEvidenceUpload(
        env.EVIDENCE_BUCKET,
        session.storageKey,
        session.multipartUploadId,
      ).abort();
    } catch {
      // already aborted
    }
  }
  try {
    await deleteEvidenceObject(env.EVIDENCE_BUCKET, session.storageKey);
  } catch {
    // ignore
  }
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE evidence_upload_sessions
       SET state = 'ABORTED', failure_message = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(reason ?? "aborted", now, session.id),
    env.DB.prepare(
      `UPDATE submission_evidence
       SET upload_status = 'DELETED', verification_status = 'NOT_APPLICABLE',
           rejected_reason = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(reason ?? "upload aborted", now, session.evidenceId),
  ]);
  await refreshSubmissionEvidenceStatus(env.DB, session.submissionId, actor.id);
  await recordAuditEvent(env.DB, {
    actorUserId: actor.id,
    action: "evidence.multipart_aborted",
    resourceType: "submission_evidence",
    resourceId: session.evidenceId,
    outcome: "success",
    detail: { submissionId: session.submissionId, reason: reason ?? null },
  });
  return { aborted: true };
}

export async function listSubmissionEvidence(
  database: D1Database,
  actor: AuthUser,
  submissionId: string,
): Promise<EvidenceListResponse> {
  const submission = await loadSubmission(database, submissionId);
  await assertCanViewEvidence(database, actor, submission);
  const rows = await createDb(database)
    .select()
    .from(submissionEvidence)
    .where(eq(submissionEvidence.submissionId, submissionId));
  const { complete } = await mandatoryEvidenceVerified(database, submissionId);
  return {
    submissionId,
    evidenceStatus: complete ? "COMPLETE" : "PENDING",
    evidenceComplete: complete,
    items: rows
      .filter((r) => r.uploadStatus !== "DELETED")
      .map(toEvidenceDto)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

export async function getEvidenceMetadata(
  database: D1Database,
  actor: AuthUser,
  evidenceId: string,
): Promise<EvidenceDto> {
  const evidence = await loadEvidence(database, evidenceId);
  const submission = await loadSubmission(database, evidence.submissionId);
  await assertCanViewEvidence(database, actor, submission);
  return toEvidenceDto(evidence);
}

export async function authorizeEvidenceDownload(
  env: Env,
  actor: AuthUser,
  evidenceId: string,
): Promise<{
  evidenceId: string;
  contentType: string;
  byteSize: number;
  checksumSha256: string | null;
  downloadPath: string;
  downloadUrl: string | null;
  expiresAt: string;
  bindingDownloadSimulation: boolean;
}> {
  const evidence = await loadEvidence(env.DB, evidenceId);
  const submission = await loadSubmission(env.DB, evidence.submissionId);
  await assertCanViewEvidence(env.DB, actor, submission);
  if (evidence.uploadStatus !== "VERIFIED" || evidence.verificationStatus !== "PASSED") {
    throw new AppError(409, "EVIDENCE_NOT_VERIFIED", "Only verified evidence can be downloaded.");
  }

  const expiresSeconds = Math.floor(EVIDENCE_POLICY.downloadTtlMs / 1000);
  const expiresAt = new Date(Date.now() + EVIDENCE_POLICY.downloadTtlMs).toISOString();
  let downloadUrl: string | null = null;
  let bindingDownloadSimulation = false;
  const config = readR2S3Config(env);
  if (config) {
    const signed = await presignGetObject(config, {
      key: evidence.storageKey,
      expiresSeconds,
    });
    downloadUrl = signed.url;
  } else if (useBindingUploadSimulation(env)) {
    bindingDownloadSimulation = true;
  } else {
    throw new AppError(
      503,
      "R2_PRESIGN_NOT_CONFIGURED",
      "Download presigning is not configured.",
    );
  }

  await recordAuditEvent(env.DB, {
    actorUserId: actor.id,
    action: "evidence.downloaded",
    resourceType: "submission_evidence",
    resourceId: evidence.id,
    outcome: "success",
    detail: {
      submissionId: evidence.submissionId,
      evidenceType: evidence.evidenceType,
      fileSizeBytes: evidence.fileSizeBytes,
      via: downloadUrl ? "presigned-get" : "binding-simulate",
    },
  });

  return {
    evidenceId: evidence.id,
    contentType: evidence.mimeType ?? "application/octet-stream",
    byteSize: evidence.fileSizeBytes ?? 0,
    checksumSha256: evidence.checksumSha256,
    downloadPath: `/api/v1/evidence/${evidence.id}/download`,
    downloadUrl,
    expiresAt,
    bindingDownloadSimulation,
  };
}

/** Local/test fallback stream when presigned GET is unavailable. */
export async function streamEvidenceForSimulation(
  env: Env,
  actor: AuthUser,
  evidenceId: string,
): Promise<{ bytes: ArrayBuffer; contentType: string; filename: string; checksum: string | null }> {
  if (!useBindingUploadSimulation(env)) {
    throw new AppError(403, "FORBIDDEN", "Direct streaming is only for local binding simulation.");
  }
  const evidence = await loadEvidence(env.DB, evidenceId);
  const submission = await loadSubmission(env.DB, evidence.submissionId);
  await assertCanViewEvidence(env.DB, actor, submission);
  if (evidence.uploadStatus !== "VERIFIED" || evidence.verificationStatus !== "PASSED") {
    throw new AppError(409, "EVIDENCE_NOT_VERIFIED", "Only verified evidence can be downloaded.");
  }
  const object = await getEvidenceObject(env.EVIDENCE_BUCKET, evidence.storageKey);
  if (!object) {
    throw new AppError(404, "NOT_FOUND", "Evidence object is missing from storage.");
  }
  return {
    bytes: await object.arrayBuffer(),
    contentType: evidence.mimeType ?? "application/octet-stream",
    filename: evidence.originalFilename,
    checksum: evidence.checksumSha256,
  };
}

export async function rejectEvidence(
  database: D1Database,
  actor: AuthUser,
  evidenceId: string,
  reason: string,
): Promise<EvidenceDto> {
  assertSuperAdmin(actor);
  const evidence = await loadEvidence(database, evidenceId);
  if (evidence.uploadStatus === "DELETED") {
    throw new AppError(409, "CONFLICT", "Evidence is already deleted.");
  }
  const now = new Date().toISOString();
  await createDb(database)
    .update(submissionEvidence)
    .set({
      uploadStatus: "REJECTED",
      verificationStatus: "FAILED",
      rejectedReason: reason,
      updatedAt: now,
    })
    .where(eq(submissionEvidence.id, evidenceId));
  await refreshSubmissionEvidenceStatus(database, evidence.submissionId, actor.id);
  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "evidence.rejected",
    resourceType: "submission_evidence",
    resourceId: evidenceId,
    outcome: "success",
    detail: {
      submissionId: evidence.submissionId,
      evidenceType: evidence.evidenceType,
      reason,
    },
  });
  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "evidence.replacement_requested",
    resourceType: "submission_evidence",
    resourceId: evidenceId,
    outcome: "success",
    detail: { submissionId: evidence.submissionId, reason },
  });
  return toEvidenceDto(await loadEvidence(database, evidenceId));
}

export async function softDeleteEvidence(
  env: Env,
  actor: AuthUser,
  evidenceId: string,
  reason: string,
): Promise<EvidenceDto> {
  assertSuperAdmin(actor);
  const evidence = await loadEvidence(env.DB, evidenceId);
  const now = new Date().toISOString();
  await createDb(env.DB)
    .update(submissionEvidence)
    .set({
      uploadStatus: "DELETED",
      verificationStatus:
        evidence.verificationStatus === "PASSED" ? "PASSED" : "NOT_APPLICABLE",
      rejectedReason: reason,
      updatedAt: now,
    })
    .where(eq(submissionEvidence.id, evidenceId));
  await refreshSubmissionEvidenceStatus(env.DB, evidence.submissionId, actor.id);
  await recordAuditEvent(env.DB, {
    actorUserId: actor.id,
    action: "evidence.deleted",
    resourceType: "submission_evidence",
    resourceId: evidenceId,
    outcome: "success",
    detail: {
      submissionId: evidence.submissionId,
      evidenceType: evidence.evidenceType,
      reason,
      storageRetained: true,
    },
  });
  return toEvidenceDto(await loadEvidence(env.DB, evidenceId));
}
