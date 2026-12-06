import { and, count, desc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { authentication, requireRoles } from "../../middleware/authentication";
import { createDb } from "../../db/client";
import {
  auditEvents,
  electionCoverageItems,
  elections,
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  resultSubmissions,
  users,
} from "../../db/schema";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";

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

  const [userTotal] = await db.select({ value: count() }).from(users);
  const statusRows = await db
    .select({ status: users.accountStatus, value: count() })
    .from(users)
    .groupBy(users.accountStatus);
  const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, r.value]));

  const [statesCount] = await db.select({ value: count() }).from(geoStates);
  const [lgasCount] = await db.select({ value: count() }).from(geoLgas);
  const [wardsCount] = await db.select({ value: count() }).from(geoWards);
  const [unitsCount] = await db.select({ value: count() }).from(geoPollingUnits);

  const electionStatusRows = await db
    .select({ status: elections.status, value: count() })
    .from(elections)
    .groupBy(elections.status);
  const electionsByStatus = Object.fromEntries(
    electionStatusRows.map((r) => [r.status, r.value]),
  );
  const [electionsTotal] = await db.select({ value: count() }).from(elections);

  const submissionFilters = [ne(resultSubmissions.status, "DELETED")];
  if (electionId) submissionFilters.push(eq(resultSubmissions.electionId, electionId));
  const submissionWhere = and(...submissionFilters);

  const [submissionsTotal] = await db
    .select({ value: count() })
    .from(resultSubmissions)
    .where(submissionWhere);
  const submissionStatusRows = await db
    .select({ status: resultSubmissions.status, value: count() })
    .from(resultSubmissions)
    .where(submissionWhere)
    .groupBy(resultSubmissions.status);

  let expectedPollingUnits = unitsCount?.value ?? 0;
  let coverageNote =
    "Expected polling units = all national PUs (no election filter or national coverage).";

  if (electionId) {
    const electionRows = await db
      .select()
      .from(elections)
      .where(eq(elections.id, electionId))
      .limit(1);
    const election = electionRows[0];
    if (election) {
      const coverage = await db
        .select()
        .from(electionCoverageItems)
        .where(eq(electionCoverageItems.electionId, electionId));
      if (election.coverageLevel === "national" || coverage.length === 0) {
        expectedPollingUnits = unitsCount?.value ?? 0;
        coverageNote =
          "Election coverage is national (or empty items). Expected PUs = all polling units.";
      } else if (election.coverageLevel === "state") {
        const stateIds = coverage.filter((i) => i.geoType === "state").map((i) => i.geoId);
        if (stateIds.length) {
          const row = await c.env.DB.prepare(
            `SELECT COUNT(*) AS c
             FROM geo_polling_units pu
             JOIN geo_wards w ON w.id = pu.ward_id
             JOIN geo_lgas l ON l.id = w.lga_id
             WHERE l.state_id IN (${stateIds.map(() => "?").join(",")})`,
          )
            .bind(...stateIds)
            .first<{ c: number }>();
          expectedPollingUnits = Number(row?.c ?? 0);
          coverageNote = "Expected PUs derived from selected state coverage.";
        }
      } else if (election.coverageLevel === "lga") {
        const lgaIds = coverage.filter((i) => i.geoType === "lga").map((i) => i.geoId);
        if (lgaIds.length) {
          const row = await c.env.DB.prepare(
            `SELECT COUNT(*) AS c
             FROM geo_polling_units pu
             JOIN geo_wards w ON w.id = pu.ward_id
             WHERE w.lga_id IN (${lgaIds.map(() => "?").join(",")})`,
          )
            .bind(...lgaIds)
            .first<{ c: number }>();
          expectedPollingUnits = Number(row?.c ?? 0);
          coverageNote = "Expected PUs derived from selected LGA coverage.";
        }
      } else if (election.coverageLevel === "ward") {
        const wardIds = coverage.filter((i) => i.geoType === "ward").map((i) => i.geoId);
        if (wardIds.length) {
          const row = await c.env.DB.prepare(
            `SELECT COUNT(*) AS c FROM geo_polling_units WHERE ward_id IN (${wardIds
              .map(() => "?")
              .join(",")})`,
          )
            .bind(...wardIds)
            .first<{ c: number }>();
          expectedPollingUnits = Number(row?.c ?? 0);
          coverageNote = "Expected PUs derived from selected ward coverage.";
        }
      } else if (election.coverageLevel === "polling_unit") {
        expectedPollingUnits = coverage.filter((i) => i.geoType === "polling_unit").length;
        coverageNote = "Expected PUs = explicit polling-unit coverage items.";
      }
    }
  }

  const confirmed = Number(submissionsTotal?.value ?? 0);
  const outstanding = Math.max(0, expectedPollingUnits - confirmed);
  const coveragePercent =
    expectedPollingUnits > 0
      ? Math.round((confirmed / expectedPollingUnits) * 1000) / 10
      : 0;

  const recentActivity = await db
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
    .limit(15);

  const timeline = await c.env.DB.prepare(
    `SELECT substr(submitted_at, 1, 10) AS day, COUNT(*) AS c
     FROM result_submissions
     WHERE status != 'DELETED'
     ${electionId ? "AND election_id = ?" : ""}
     GROUP BY substr(submitted_at, 1, 10)
     ORDER BY day ASC
     LIMIT 60`,
  )
    .bind(...(electionId ? [electionId] : []))
    .all<{ day: string; c: number }>();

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
    },
    submissions: {
      electionId: electionId ?? null,
      total: confirmed,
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
