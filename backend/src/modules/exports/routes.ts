import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb } from "../../db/client";
import {
  auditEvents,
  electionContests,
  elections,
  politicalParties,
  resultPartyVotes,
  resultSubmissions,
  users,
} from "../../db/schema";
import { authentication, requireRoles } from "../../middleware/authentication";
import { AppError } from "../../shared/errors";
import {
  buildExportBytes,
  bytesToArrayBuffer,
  type ExportFormat,
} from "../../shared/export-files";
import { clampGeoFilterToActor } from "../../shared/jurisdiction-scope";
import type { AppVariables } from "../../shared/types";
import { parseQuery } from "../../shared/validation";

export const exportRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

exportRoutes.use(
  "*",
  authentication,
  requireRoles("SUPER_ADMIN", "STATE_ADMIN", "LGA_ADMIN", "WARD_SUPERVISOR"),
);

const formatSchema = z.object({
  format: z.enum(["csv", "xlsx", "pdf"]).default("csv"),
});

async function fileResponse(
  filename: string,
  format: ExportFormat,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const built = await buildExportBytes(format, sheetName, headers, rows);
  return new Response(bytesToArrayBuffer(built.bytes), {
    status: 200,
    headers: {
      "content-type": built.contentType,
      "content-disposition": `attachment; filename="${filename}.${built.extension}"`,
      "cache-control": "no-store",
    },
  });
}

function assertSuperOrScopedCatalog(actor: { roles: string[] }) {
  if (!actor.roles.includes("SUPER_ADMIN")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only Super Admin can export this catalog.",
    );
  }
}

exportRoutes.get("/parties", async (c) => {
  assertSuperOrScopedCatalog(c.get("user"));
  const { format } = parseQuery(formatSchema, { format: c.req.query("format") ?? undefined });
  const db = createDb(c.env.DB);
  const rows = await db
    .select({
      id: politicalParties.id,
      name: politicalParties.name,
      acronym: politicalParties.acronym,
      status: politicalParties.status,
      createdAt: politicalParties.createdAt,
    })
    .from(politicalParties)
    .orderBy(politicalParties.acronym);
  return fileResponse(
    `parties-${Date.now()}`,
    format,
    "Parties",
    ["id", "name", "acronym", "status", "createdAt"],
    rows.map((r) => [r.id, r.name, r.acronym, r.status, r.createdAt]),
  );
});

exportRoutes.get("/elections", async (c) => {
  assertSuperOrScopedCatalog(c.get("user"));
  const { format } = parseQuery(formatSchema, { format: c.req.query("format") ?? undefined });
  const db = createDb(c.env.DB);
  const rows = await db.select().from(elections).orderBy(desc(elections.createdAt));
  return fileResponse(
    `elections-${Date.now()}`,
    format,
    "Elections",
    ["id", "name", "status", "coverageLevel", "electionDate", "createdAt"],
    rows.map((r) => [r.id, r.name, r.status, r.coverageLevel, r.electionDate, r.createdAt]),
  );
});

exportRoutes.get("/audit", async (c) => {
  assertSuperOrScopedCatalog(c.get("user"));
  const query = parseQuery(
    formatSchema.extend({
      from: z.string().trim().min(10).max(40).optional(),
      to: z.string().trim().min(10).max(40).optional(),
      limit: z.coerce.number().int().min(1).max(10000).default(5000),
    }),
    {
      format: c.req.query("format") ?? undefined,
      from: c.req.query("from") ?? undefined,
      to: c.req.query("to") ?? undefined,
      limit: c.req.query("limit") ?? undefined,
    },
  );
  const filters = [];
  if (query.from) filters.push(gte(auditEvents.createdAt, query.from));
  if (query.to) filters.push(lte(auditEvents.createdAt, query.to));
  const where = filters.length ? and(...filters) : undefined;
  const db = createDb(c.env.DB);
  const rows = await db
    .select({
      id: auditEvents.id,
      actorUserId: auditEvents.actorUserId,
      actorName: users.fullName,
      action: auditEvents.action,
      resourceType: auditEvents.resourceType,
      resourceId: auditEvents.resourceId,
      outcome: auditEvents.outcome,
      createdAt: auditEvents.createdAt,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorUserId))
    .where(where)
    .orderBy(desc(auditEvents.createdAt))
    .limit(query.limit);
  return fileResponse(
    `audit-${Date.now()}`,
    query.format,
    "Audit",
    ["id", "actorUserId", "actorName", "action", "resourceType", "resourceId", "outcome", "createdAt"],
    rows.map((r) => [
      r.id,
      r.actorUserId,
      r.actorName,
      r.action,
      r.resourceType,
      r.resourceId,
      r.outcome,
      r.createdAt,
    ]),
  );
});

exportRoutes.get("/results", async (c) => {
  const actor = c.get("user");
  const query = parseQuery(
    formatSchema.extend({
      electionId: z.string().trim().min(1).max(64).optional(),
      contestId: z.string().trim().min(1).max(64).optional(),
      stateId: z.string().trim().min(1).max(64).optional(),
      lgaId: z.string().trim().min(1).max(64).optional(),
      wardId: z.string().trim().min(1).max(64).optional(),
      limit: z.coerce.number().int().min(1).max(20000).default(10000),
    }),
    {
      format: c.req.query("format") ?? undefined,
      electionId: c.req.query("electionId") ?? undefined,
      contestId: c.req.query("contestId") ?? undefined,
      stateId: c.req.query("stateId") ?? undefined,
      lgaId: c.req.query("lgaId") ?? undefined,
      wardId: c.req.query("wardId") ?? undefined,
      limit: c.req.query("limit") ?? undefined,
    },
  );
  if (!query.electionId) {
    throw new AppError(400, "ELECTION_REQUIRED", "electionId is required for results export.");
  }

  const scoped = clampGeoFilterToActor(actor, {
    stateId: query.stateId,
    lgaId: query.lgaId,
    wardId: query.wardId,
  });

  const filters = [eq(resultSubmissions.electionId, query.electionId)];
  if (query.contestId) filters.push(eq(resultSubmissions.contestId, query.contestId));

  // Geography join filter via raw SQL subquery for jurisdiction clamp.
  const db = createDb(c.env.DB);
  let submissions = await db
    .select({
      id: resultSubmissions.id,
      electionId: resultSubmissions.electionId,
      contestId: resultSubmissions.contestId,
      pollingUnitId: resultSubmissions.pollingUnitId,
      status: resultSubmissions.status,
      totalValidVotes: resultSubmissions.totalValidVotes,
      rejectedBallots: resultSubmissions.rejectedBallots,
      submittedAt: resultSubmissions.submittedAt,
      submittedByUserId: resultSubmissions.submittedByUserId,
    })
    .from(resultSubmissions)
    .where(and(...filters))
    .orderBy(desc(resultSubmissions.submittedAt))
    .limit(query.limit);

  if (scoped.stateId || scoped.lgaId || scoped.wardId) {
    const allowed = await c.env.DB.prepare(
      `SELECT pu.id AS id
       FROM geo_polling_units pu
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       WHERE (? IS NULL OR l.state_id = ?)
         AND (? IS NULL OR l.id = ?)
         AND (? IS NULL OR w.id = ?)`,
    )
      .bind(
        scoped.stateId ?? null,
        scoped.stateId ?? null,
        scoped.lgaId ?? null,
        scoped.lgaId ?? null,
        scoped.wardId ?? null,
        scoped.wardId ?? null,
      )
      .all<{ id: string }>();
    const allowedIds = new Set((allowed.results ?? []).map((r) => r.id));
    submissions = submissions.filter((row) => allowedIds.has(row.pollingUnitId));
  }

  const submissionIds = submissions.map((r) => r.id);
  const voteRows =
    submissionIds.length === 0
      ? []
      : await db
          .select({
            submissionId: resultPartyVotes.submissionId,
            partyId: resultPartyVotes.partyId,
            votes: resultPartyVotes.votes,
          })
          .from(resultPartyVotes)
          .where(inArray(resultPartyVotes.submissionId, submissionIds));

  const votesBySubmission = new Map<string, string>();
  for (const vote of voteRows) {
    const prev = votesBySubmission.get(vote.submissionId) ?? "";
    votesBySubmission.set(
      vote.submissionId,
      prev ? `${prev};${vote.partyId}=${vote.votes}` : `${vote.partyId}=${vote.votes}`,
    );
  }

  return fileResponse(
    `results-${query.electionId}-${Date.now()}`,
    query.format,
    "Results",
    [
      "id",
      "electionId",
      "contestId",
      "pollingUnitId",
      "status",
      "totalValidVotes",
      "rejectedBallots",
      "partyVotes",
      "submittedAt",
      "submittedByUserId",
    ],
    submissions.map((r) => [
      r.id,
      r.electionId,
      r.contestId,
      r.pollingUnitId,
      r.status,
      r.totalValidVotes,
      r.rejectedBallots,
      votesBySubmission.get(r.id) ?? "",
      r.submittedAt,
      r.submittedByUserId,
    ]),
  );
});

exportRoutes.get("/contests", async (c) => {
  assertSuperOrScopedCatalog(c.get("user"));
  const { format } = parseQuery(formatSchema, { format: c.req.query("format") ?? undefined });
  const electionId = c.req.query("electionId");
  const db = createDb(c.env.DB);
  const rows = electionId
    ? await db.select().from(electionContests).where(eq(electionContests.electionId, electionId))
    : await db.select().from(electionContests).limit(5000);
  return fileResponse(
    `contests-${Date.now()}`,
    format,
    "Contests",
    ["id", "electionId", "name", "position", "scopeLevel", "createdAt"],
    rows.map((r) => [r.id, r.electionId, r.name, r.position, r.scopeLevel, r.createdAt]),
  );
});
