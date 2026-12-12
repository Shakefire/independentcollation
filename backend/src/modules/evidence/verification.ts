import { eq } from "drizzle-orm";
import { createDb } from "../../db/client";
import { AppError } from "../../shared/errors";
import { evidenceVerificationJobs, submissionEvidence } from "../../db/schema";
import { recordAuditEvent } from "../audit/service";
import { normalizeChecksumHex, sha256Stream } from "./checksum";
import { refreshSubmissionEvidenceStatus } from "./completeness";
import { sniffEvidenceContent } from "./signatures";
import { getEvidenceObject, getEvidenceObjectRange, headEvidenceObject } from "./storage";
import type { EvidenceType } from "@election/api-contracts";

export type EvidenceVerifyMessage = {
  jobId: string;
  evidenceId: string;
};

export async function enqueueEvidenceVerification(
  env: Env,
  input: {
    evidenceId: string;
    uploadSessionId: string;
    expectedChecksumSha256: string | null;
  },
): Promise<string> {
  const now = new Date().toISOString();
  const jobId = crypto.randomUUID();
  await createDb(env.DB).insert(evidenceVerificationJobs).values({
    id: jobId,
    evidenceId: input.evidenceId,
    uploadSessionId: input.uploadSessionId,
    state: "PENDING",
    attempts: 0,
    lastError: null,
    expectedChecksumSha256: input.expectedChecksumSha256,
    createdAt: now,
    updatedAt: now,
    processedAt: null,
  });

  const message: EvidenceVerifyMessage = { jobId, evidenceId: input.evidenceId };
  const environment = String(env.ENVIRONMENT);

  // Vitest: never enqueue — async consumers race Miniflare isolated D1 teardown on Windows.
  // Tests call processEvidenceVerificationJob explicitly (or we run it inline below).
  if (environment === "test") {
    return jobId;
  }

  if (env.EVIDENCE_VERIFY_QUEUE) {
    try {
      await env.EVIDENCE_VERIFY_QUEUE.send(message);
    } catch (error) {
      // Durable outbox remains PENDING for sweeper / ops retry.
      const messageText = error instanceof Error ? error.message : "queue send failed";
      await createDb(env.DB)
        .update(evidenceVerificationJobs)
        .set({ lastError: messageText, updatedAt: new Date().toISOString() })
        .where(eq(evidenceVerificationJobs.id, jobId));
    }
  } else if (environment === "development") {
    // Local wrangler without queue binding: process inline so evidence can complete.
    await processEvidenceVerificationJob(env, jobId);
  }

  return jobId;
}

export async function processEvidenceVerificationJob(
  env: Env,
  jobId: string,
): Promise<{ ok: boolean; permanent?: boolean }> {
  const [job] = await createDb(env.DB)
    .select()
    .from(evidenceVerificationJobs)
    .where(eq(evidenceVerificationJobs.id, jobId))
    .limit(1);
  if (!job) return { ok: false, permanent: true };
  if (job.state === "SUCCEEDED") return { ok: true };
  if (job.state === "FAILED" && isPermanentVerificationMessage(job.lastError)) {
    return { ok: false, permanent: true };
  }

  const now = new Date().toISOString();
  await createDb(env.DB)
    .update(evidenceVerificationJobs)
    .set({
      state: "PROCESSING",
      attempts: job.attempts + 1,
      updatedAt: now,
    })
    .where(eq(evidenceVerificationJobs.id, jobId));

  const [evidence] = await createDb(env.DB)
    .select()
    .from(submissionEvidence)
    .where(eq(submissionEvidence.id, job.evidenceId))
    .limit(1);
  if (!evidence) {
    await failJob(env, jobId, "Evidence row missing");
    return { ok: false, permanent: true };
  }

  try {
    const head = await headEvidenceObject(env.EVIDENCE_BUCKET, evidence.storageKey);
    if (!head) {
      throw new Error("Object missing from R2 during verification");
    }

    const headerObj = await getEvidenceObjectRange(env.EVIDENCE_BUCKET, evidence.storageKey, 64);
    if (!headerObj) {
      throw new Error("Could not read object header");
    }
    const headerBytes = new Uint8Array(await headerObj.arrayBuffer());
    const sniffed = sniffEvidenceContent(evidence.evidenceType as EvidenceType, headerBytes);

    const full = await getEvidenceObject(env.EVIDENCE_BUCKET, evidence.storageKey);
    if (!full?.body) {
      throw new Error("Could not stream object for checksum");
    }
    const checksum = await sha256Stream(full.body);
    if (
      job.expectedChecksumSha256 &&
      normalizeChecksumHex(job.expectedChecksumSha256) !== checksum
    ) {
      throw new Error("Server checksum does not match expected transfer checksum");
    }

    const verifiedAt = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE submission_evidence
         SET upload_status = 'VERIFIED', verification_status = 'PASSED', verified_at = ?,
             mime_type = ?, file_extension = ?, file_size_bytes = ?, checksum_sha256 = ?,
             rejected_reason = NULL, updated_at = ?
         WHERE id = ?`,
      ).bind(
        verifiedAt,
        sniffed.mimeType,
        sniffed.extension,
        head.size,
        checksum,
        verifiedAt,
        evidence.id,
      ),
      env.DB.prepare(
        `UPDATE evidence_verification_jobs
         SET state = 'SUCCEEDED', processed_at = ?, updated_at = ?, last_error = NULL
         WHERE id = ?`,
      ).bind(verifiedAt, verifiedAt, jobId),
      env.DB.prepare(
        `UPDATE evidence_upload_sessions
         SET state = 'COMPLETED', completed_at = ?, bytes_received = ?, updated_at = ?
         WHERE id = ?`,
      ).bind(verifiedAt, head.size, verifiedAt, job.uploadSessionId),
    ]);

    await refreshSubmissionEvidenceStatus(env.DB, evidence.submissionId, evidence.uploadedByUserId);
    await recordAuditEvent(env.DB, {
      actorUserId: null,
      action: "evidence.verified",
      resourceType: "submission_evidence",
      resourceId: evidence.id,
      outcome: "success",
      detail: {
        submissionId: evidence.submissionId,
        evidenceType: evidence.evidenceType,
        checksumSha256: checksum,
        fileSizeBytes: head.size,
        jobId,
      },
    });
    if (evidence.uploadedByUserId) {
      try {
        const { createNotificationIfAbsent } = await import("../notifications/service");
        await createNotificationIfAbsent(env.DB, {
          userId: evidence.uploadedByUserId,
          type: "evidence.verified",
          title: "Evidence verified",
          body: `${evidence.evidenceType} for submission ${evidence.submissionId} passed verification.`,
          entityType: "submission_evidence",
          entityId: evidence.id,
        });
      } catch {
        // Non-fatal.
      }
    }
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Verification failed";
    await failJob(env, jobId, message);
    const failAt = new Date().toISOString();
    await createDb(env.DB)
      .update(submissionEvidence)
      .set({
        uploadStatus: "FAILED",
        verificationStatus: "FAILED",
        rejectedReason: message,
        updatedAt: failAt,
      })
      .where(eq(submissionEvidence.id, evidence.id));
    await refreshSubmissionEvidenceStatus(env.DB, evidence.submissionId, null);
    await recordAuditEvent(env.DB, {
      actorUserId: null,
      action: "evidence.rejected",
      resourceType: "submission_evidence",
      resourceId: evidence.id,
      outcome: "failure",
      detail: { jobId, failure: message },
    });
    if (evidence.uploadedByUserId) {
      try {
        const { createNotification } = await import("../notifications/service");
        await createNotification(env.DB, {
          userId: evidence.uploadedByUserId,
          type: "evidence.verification_failed",
          title: "Evidence verification failed",
          body: `${evidence.evidenceType} could not be verified: ${message}`,
          entityType: "submission_evidence",
          entityId: evidence.id,
        });
      } catch {
        // Non-fatal.
      }
    }
    const permanent =
      error instanceof AppError
        ? error.code === "INVALID_EVIDENCE"
        : isPermanentVerificationMessage(message);
    return { ok: false, permanent };
  }
}

function isPermanentVerificationMessage(message: string | null | undefined): boolean {
  if (!message) return false;
  return (
    message.includes("checksum does not match") ||
    message.includes("must be JPEG") ||
    message.includes("must be MP4") ||
    message.includes("must be PDF") ||
    message.includes("too small to verify") ||
    message.includes("Supporting documents must be")
  );
}

async function failJob(env: Env, jobId: string, message: string): Promise<void> {
  const now = new Date().toISOString();
  await createDb(env.DB)
    .update(evidenceVerificationJobs)
    .set({
      state: "FAILED",
      lastError: message,
      updatedAt: now,
      processedAt: now,
    })
    .where(eq(evidenceVerificationJobs.id, jobId));
}

/** Re-enqueue stuck PENDING jobs (queue send failed). FAILED jobs are not hashed again. */
export async function requeuePendingVerificationJobs(
  env: Env,
  limit = 25,
): Promise<number> {
  const rows = await env.DB.prepare(
    `SELECT id FROM evidence_verification_jobs
     WHERE state = 'PENDING' AND attempts < 8
     ORDER BY created_at ASC
     LIMIT ?`,
  )
    .bind(limit)
    .all<{ id: string }>();

  let n = 0;
  for (const row of rows.results ?? []) {
    if (env.EVIDENCE_VERIFY_QUEUE) {
      await env.EVIDENCE_VERIFY_QUEUE.send({ jobId: row.id, evidenceId: "" });
    } else {
      await processEvidenceVerificationJob(env, row.id);
    }
    n += 1;
  }
  return n;
}

export async function handleEvidenceVerifyBatch(
  env: Env,
  batch: MessageBatch<EvidenceVerifyMessage>,
): Promise<void> {
  for (const message of batch.messages) {
    try {
      const result = await processEvidenceVerificationJob(env, message.body.jobId);
      if (result.ok || result.permanent) message.ack();
      else message.retry();
    } catch {
      message.retry();
    }
  }
}
