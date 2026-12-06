import { and, eq, inArray, lt } from "drizzle-orm";
import { createDb } from "../../db/client";
import {
  evidenceCleanupRuns,
  evidenceUploadSessions,
  submissionEvidence,
} from "../../db/schema";
import { recordAuditEvent } from "../audit/service";
import { isEvidenceStorageKey } from "./policy";
import { deleteEvidenceObject, resumeMultipartEvidenceUpload } from "./storage";
import { requeuePendingVerificationJobs } from "./verification";

const BATCH = 50;

/** Expire abandoned sessions, abort multipart, delete unfinished R2 objects. Idempotent. */
export async function runEvidenceCleanup(env: Env): Promise<{
  expiredSessions: number;
  abortedMultiparts: number;
  orphanObjectsNoted: number;
  requeuedJobs: number;
}> {
  const startedAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  await createDb(env.DB).insert(evidenceCleanupRuns).values({
    id: runId,
    startedAt,
    finishedAt: null,
    expiredSessions: 0,
    orphanObjectsNoted: 0,
    abortedMultiparts: 0,
    detailJson: null,
    createdAt: startedAt,
  });

  let expiredSessions = 0;
  let abortedMultiparts = 0;
  let orphanObjectsNoted = 0;

  const expired = await createDb(env.DB)
    .select()
    .from(evidenceUploadSessions)
    .where(
      and(
        inArray(evidenceUploadSessions.state, ["AUTHORIZED", "IN_PROGRESS"]),
        lt(evidenceUploadSessions.expiresAt, startedAt),
      ),
    )
    .limit(BATCH);

  for (const session of expired) {
    if (session.uploadMethod === "MULTIPART" && session.multipartUploadId) {
      try {
        await resumeMultipartEvidenceUpload(
          env.EVIDENCE_BUCKET,
          session.storageKey,
          session.multipartUploadId,
        ).abort();
        abortedMultiparts += 1;
      } catch {
        // already gone
      }
    }
    try {
      await deleteEvidenceObject(env.EVIDENCE_BUCKET, session.storageKey);
    } catch {
      // ignore
    }
    const now = new Date().toISOString();
    await createDb(env.DB)
      .update(evidenceUploadSessions)
      .set({ state: "EXPIRED", updatedAt: now, failureMessage: "expired by cleanup" })
      .where(eq(evidenceUploadSessions.id, session.id));

    const [evidence] = await createDb(env.DB)
      .select()
      .from(submissionEvidence)
      .where(eq(submissionEvidence.id, session.evidenceId))
      .limit(1);
    if (
      evidence &&
      ["PENDING_UPLOAD", "UPLOADED", "VERIFYING", "FAILED"].includes(evidence.uploadStatus)
    ) {
      await createDb(env.DB)
        .update(submissionEvidence)
        .set({
          uploadStatus: "FAILED",
          verificationStatus: "FAILED",
          rejectedReason: "Upload session expired",
          updatedAt: now,
        })
        .where(eq(submissionEvidence.id, evidence.id));
    }
    expiredSessions += 1;
  }

  // Reconciliation: list a bounded prefix sample and note keys with no DB row.
  // Never delete VERIFIED objects from cleanup.
  try {
    const listed = await env.EVIDENCE_BUCKET.list({
      prefix: "evidence/",
      limit: 100,
    });
    for (const obj of listed.objects) {
      if (!isEvidenceStorageKey(obj.key)) continue;
      const [row] = await createDb(env.DB)
        .select({ id: submissionEvidence.id, uploadStatus: submissionEvidence.uploadStatus })
        .from(submissionEvidence)
        .where(eq(submissionEvidence.storageKey, obj.key))
        .limit(1);
      if (!row) {
        orphanObjectsNoted += 1;
        continue;
      }
      // Never hard-delete VERIFIED historical objects from routine cleanup.
      if (row.uploadStatus === "FAILED") {
        try {
          await deleteEvidenceObject(env.EVIDENCE_BUCKET, obj.key);
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // listing may be unavailable in some test envs
  }

  const requeuedJobs = await requeuePendingVerificationJobs(env, 25);

  const finishedAt = new Date().toISOString();
  await createDb(env.DB)
    .update(evidenceCleanupRuns)
    .set({
      finishedAt,
      expiredSessions,
      abortedMultiparts,
      orphanObjectsNoted,
      detailJson: JSON.stringify({ batch: BATCH, requeuedJobs }),
    })
    .where(eq(evidenceCleanupRuns.id, runId));

  await recordAuditEvent(env.DB, {
    actorUserId: null,
    action: "evidence.cleanup_completed",
    resourceType: "evidence_cleanup_run",
    resourceId: runId,
    outcome: "success",
    detail: { expiredSessions, abortedMultiparts, orphanObjectsNoted, requeuedJobs },
  });

  return { expiredSessions, abortedMultiparts, orphanObjectsNoted, requeuedJobs };
}
