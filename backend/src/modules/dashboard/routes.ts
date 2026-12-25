import { and, count, desc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { authentication, requireRoles } from "../../middleware/authentication";
import { createDb } from "../../db/client";
import {
  auditEvents,
  elections,
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  resultPublications,
  resultSubmissions,
  submissionEvidence,
  users,
} from "../../db/schema";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { expectedPollingUnitsForElection } from "../publication/coverage-count";

/**
 * Authoritative dashboard overview for Super Admin.
 * Coverage metrics use election coverage when present; national coverage (empty items) uses all PUs.
 */
export const dashboardRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

dashboardRoutes.use("*", authentication);
dashboardRoutes.use("*", requireRoles("SUPER_ADMIN"));

dashboardRoutes.get("/overview", async (c) => {
  const db = createDb(c.env.DB);
  const electionId = c.req.query("electionId") ?? undefined;

  const [
    [userTotal],
    statusRows,
    [statesCount],
    [lgasCount],
    [wardsCount],
    [unitsCount],
    electionStatusRows,
    electionTypeRows,
    [electionsTotal],
    publicationStatusRows,
    evidenceStatusRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(users),
    db.select({ status: users.accountStatus, value: count() }).from(users).groupBy(users.accountStatus),
    db.select({ value: count() }).from(geoStates),
    db.select({ value: count() }).from(geoLgas),
    db.select({ value: count() }).from(geoWards),
    db.select({ value: count() }).from(geoPollingUnits),
    db.select({ status: elections.status, value: count() }).from(elections).groupBy(elections.status),
    db
      .select({ electionType: elections.electionType, value: count() })
      .from(elections)
      .groupBy(elections.electionType),
    db.select({ value: count() }).from(elections),
    db
      .select({ status: resultPublications.status, value: count() })
      .from(resultPublications)
      .groupBy(resultPublications.status),
    db
      .select({ uploadStatus: submissionEvidence.uploadStatus, value: count() })
      .from(submissionEvidence)
      .groupBy(submissionEvidence.uploadStatus),
  ]);

  const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, r.value]));
  const electionsByStatus = Object.fromEntries(
    electionStatusRows.map((r) => [r.status, r.value]),
  );
  const electionsByType = Object.fromEntries(
    electionTypeRows.map((r) => [r.electionType, Number(r.value)]),
  );
  const publicationsByStatus = Object.fromEntries(
    publicationStatusRows.map((r) => [r.status, Number(r.value)]),
  );
  const evidenceByUploadStatus = Object.fromEntries(
    evidenceStatusRows.map((r) => [r.uploadStatus, Number(r.value)]),
  );

  const submissionFilters = [ne(resultSubmissions.status, "DELETED")];
  if (electionId) submissionFilters.push(eq(resultSubmissions.electionId, electionId));
  const submissionWhere = and(...submissionFilters);

  const [
    [submissionsTotal],
    submissionStatusRows,
    submissionEvidenceRows,
    distinctPuRow,
  ] = await Promise.all([
    db.select({ value: count() }).from(resultSubmissions).where(submissionWhere),
    db
      .select({ status: resultSubmissions.status, value: count() })
      .from(resultSubmissions)
      .where(submissionWhere)
      .groupBy(resultSubmissions.status),
    db
      .select({ evidenceStatus: resultSubmissions.evidenceStatus, value: count() })
      .from(resultSubmissions)
      .where(submissionWhere)
      .groupBy(resultSubmissions.evidenceStatus),
    c.env.DB.prepare(
      `SELECT COUNT(DISTINCT polling_unit_id) AS c
       FROM result_submissions
       WHERE status != 'DELETED'
       ${electionId ? "AND election_id = ?" : ""}`,
    )
      .bind(...(electionId ? [electionId] : []))
      .first<{ c: number }>(),
  ]);

  let expectedPollingUnits = unitsCount?.value ?? 0;
  let coverageNote =
    "Expected polling units = all national PUs (no election filter or national coverage).";

  if (electionId) {
    const expected = await expectedPollingUnitsForElection(c.env.DB, electionId);
    expectedPollingUnits = expected.expected;
    coverageNote = expected.note;
  }

  const confirmed = Number(submissionsTotal?.value ?? 0);
  const submittedPollingUnits = Number(distinctPuRow?.c ?? 0);
  const outstanding = Math.max(0, expectedPollingUnits - submittedPollingUnits);
  const coveragePercent =
    expectedPollingUnits > 0
      ? Math.round((submittedPollingUnits / expectedPollingUnits) * 1000) / 10
      : 0;

  const [recentActivity, timeline, byElectionRows, byStateRows] = await Promise.all([
    db
      .select({
        id: auditEvents.id,
        action: auditEvents.action,
        resourceType: auditEvents.resourceType,
        resourceId: auditEvents.resourceId,
        outcome: auditEvents.outcome,
        createdAt: auditEvents.createdAt,
        actorName: users.fullName,
      })
      .from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorUserId))
      .orderBy(desc(auditEvents.createdAt))
      .limit(15),
    c.env.DB.prepare(
      `SELECT substr(submitted_at, 1, 10) AS day, COUNT(*) AS c
       FROM result_submissions
       WHERE status != 'DELETED'
       ${electionId ? "AND election_id = ?" : ""}
       GROUP BY substr(submitted_at, 1, 10)
       ORDER BY day ASC
       LIMIT 60`,
    )
      .bind(...(electionId ? [electionId] : []))
      .all<{ day: string; c: number }>(),
    c.env.DB.prepare(
      `SELECT e.id AS electionId,
              e.name AS electionName,
              e.election_type AS electionType,
              e.status AS status,
              e.coverage_level AS coverageLevel,
              COUNT(CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN 1 END) AS submissionCount,
              COUNT(DISTINCT CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.polling_unit_id END) AS submittedPollingUnits,
              (SELECT COUNT(*) FROM result_publications p WHERE p.election_id = e.id AND p.status = 'PUBLISHED') AS publishedContests
       FROM elections e
       LEFT JOIN result_submissions rs ON rs.election_id = e.id
       ${electionId ? "WHERE e.id = ?" : ""}
       GROUP BY e.id
       ORDER BY submissionCount DESC, e.updated_at DESC
       LIMIT 50`,
    )
      .bind(...(electionId ? [electionId] : []))
      .all<{
        electionId: string;
        electionName: string;
        electionType: string;
        status: string;
        coverageLevel: string;
        submissionCount: number;
        submittedPollingUnits: number;
        publishedContests: number;
      }>(),
    c.env.DB.prepare(
      `SELECT s.id AS stateId,
              s.name AS stateName,
              s.code AS stateCode,
              COUNT(rs.id) AS submissionCount,
              COUNT(DISTINCT rs.polling_unit_id) AS submittedPollingUnits
       FROM result_submissions rs
       JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE rs.status IN ('SUBMITTED', 'CORRECTED')
       ${electionId ? "AND rs.election_id = ?" : ""}
       GROUP BY s.id
       ORDER BY submissionCount DESC, s.name COLLATE NOCASE ASC
       LIMIT 50`,
    )
      .bind(...(electionId ? [electionId] : []))
      .all<{
        stateId: string;
        stateName: string;
        stateCode: string;
        submissionCount: number;
        submittedPollingUnits: number;
      }>(),
  ]);

  const submissionEvidenceMap = Object.fromEntries(
    submissionEvidenceRows.map((r) => [r.evidenceStatus, Number(r.value)]),
  );

  return ok(c, {
    users: {
      total: userTotal?.value ?? 0,
      active: Number(byStatus.active ?? 0),
      inactive: Number(byStatus.inactive ?? 0),
      suspended: Number(byStatus.suspended ?? 0),
      deleted: Number(byStatus.deleted ?? 0),
    },
    geography: {
      states: statesCount?.value ?? 0,
      lgas: lgasCount?.value ?? 0,
      wards: wardsCount?.value ?? 0,
      pollingUnits: unitsCount?.value ?? 0,
    },
    elections: {
      total: electionsTotal?.value ?? 0,
      byStatus: {
        DRAFT: Number(electionsByStatus.DRAFT ?? 0),
        OPEN: Number(electionsByStatus.OPEN ?? 0),
        CLOSED: Number(electionsByStatus.CLOSED ?? 0),
      },
      byType: electionsByType,
    },
    publications: {
      published: Number(publicationsByStatus.PUBLISHED ?? 0),
      withdrawn: Number(publicationsByStatus.WITHDRAWN ?? 0),
    },
    evidence: {
      byUploadStatus: evidenceByUploadStatus,
      verified: Number(evidenceByUploadStatus.VERIFIED ?? 0),
      pending:
        Number(evidenceByUploadStatus.PENDING_UPLOAD ?? 0) +
        Number(evidenceByUploadStatus.UPLOADED ?? 0) +
        Number(evidenceByUploadStatus.VERIFYING ?? 0),
      failed:
        Number(evidenceByUploadStatus.FAILED ?? 0) + Number(evidenceByUploadStatus.REJECTED ?? 0),
      completeSubmissions: Number(submissionEvidenceMap.COMPLETE ?? 0),
      pendingSubmissions: Number(submissionEvidenceMap.PENDING ?? 0),
    },
    submissions: {
      electionId: electionId ?? null,
      total: confirmed,
      submittedPollingUnits,
      byStatus: Object.fromEntries(
        submissionStatusRows.map((r) => [r.status, r.value]),
      ),
      expectedPollingUnits,
      outstandingPollingUnits: outstanding,
      coveragePercent,
      coverageNote,
      timeline: (timeline.results ?? []).map((r) => ({
        day: r.day,
        count: Number(r.c),
      })),
    },
    submissionsByElection: (byElectionRows.results ?? []).map((r) => ({
      electionId: r.electionId,
      electionName: r.electionName,
      electionType: r.electionType,
      status: r.status,
      coverageLevel: r.coverageLevel,
      submissionCount: Number(r.submissionCount),
      submittedPollingUnits: Number(r.submittedPollingUnits),
      publishedContests: Number(r.publishedContests),
    })),
    submissionsByState: (byStateRows.results ?? []).map((r) => ({
      stateId: r.stateId,
      stateName: r.stateName,
      stateCode: r.stateCode,
      submissionCount: Number(r.submissionCount),
      submittedPollingUnits: Number(r.submittedPollingUnits),
    })),
    recentActivity: recentActivity.map((row) => ({
      id: row.id,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      outcome: row.outcome,
      createdAt: row.createdAt,
      actorName: row.actorName,
    })),
  });
});
