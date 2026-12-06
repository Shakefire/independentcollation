import { and, eq, inArray } from "drizzle-orm";
import { createDb } from "../../db/client";
import { resultSubmissions, submissionEvidence } from "../../db/schema";
import { recordAuditEvent } from "../audit/service";

const MANDATORY = ["EC8A_IMAGE", "DECLARATION_VIDEO"] as const;

export async function mandatoryEvidenceVerified(
  database: D1Database,
  submissionId: string,
): Promise<{ complete: boolean; missing: string[] }> {
  const rows = await createDb(database)
    .select({
      evidenceType: submissionEvidence.evidenceType,
      uploadStatus: submissionEvidence.uploadStatus,
      verificationStatus: submissionEvidence.verificationStatus,
    })
    .from(submissionEvidence)
    .where(
      and(
        eq(submissionEvidence.submissionId, submissionId),
        inArray(submissionEvidence.evidenceType, [...MANDATORY]),
        eq(submissionEvidence.uploadStatus, "VERIFIED"),
        eq(submissionEvidence.verificationStatus, "PASSED"),
      ),
    );

  const present = new Set(rows.map((r) => r.evidenceType));
  const missing = MANDATORY.filter((t) => !present.has(t));
  return { complete: missing.length === 0, missing: [...missing] };
}

/** Refresh submission evidence_status after verification / rejection / delete. */
export async function refreshSubmissionEvidenceStatus(
  database: D1Database,
  submissionId: string,
  actorUserId?: string | null,
): Promise<{ evidenceStatus: "PENDING" | "COMPLETE"; evidenceCompletedAt: string | null }> {
  const { complete } = await mandatoryEvidenceVerified(database, submissionId);
  const now = new Date().toISOString();
  const [current] = await createDb(database)
    .select({
      evidenceStatus: resultSubmissions.evidenceStatus,
      evidenceCompletedAt: resultSubmissions.evidenceCompletedAt,
    })
    .from(resultSubmissions)
    .where(eq(resultSubmissions.id, submissionId))
    .limit(1);

  if (!current) {
    return { evidenceStatus: "PENDING", evidenceCompletedAt: null };
  }

  if (complete) {
    if (current.evidenceStatus !== "COMPLETE") {
      await createDb(database)
        .update(resultSubmissions)
        .set({
          evidenceStatus: "COMPLETE",
          evidenceCompletedAt: now,
          updatedAt: now,
        })
        .where(eq(resultSubmissions.id, submissionId));
      await recordAuditEvent(database, {
        actorUserId: actorUserId ?? null,
        action: "evidence.submission_complete",
        resourceType: "result_submission",
        resourceId: submissionId,
        outcome: "success",
        detail: { evidenceStatus: "COMPLETE" },
      });
    }
    return {
      evidenceStatus: "COMPLETE",
      evidenceCompletedAt: current.evidenceCompletedAt ?? now,
    };
  }

  if (current.evidenceStatus === "COMPLETE") {
    await createDb(database)
      .update(resultSubmissions)
      .set({
        evidenceStatus: "PENDING",
        evidenceCompletedAt: null,
        updatedAt: now,
      })
      .where(eq(resultSubmissions.id, submissionId));
  }
  return { evidenceStatus: "PENDING", evidenceCompletedAt: null };
}
