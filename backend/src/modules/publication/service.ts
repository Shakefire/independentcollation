import type {
  AuthUser,
  CreatePublicationRequest,
  PublicationEventDto,
  ResultPublicationDto,
  ResultPublicationList,
  UpdatePublicationRequest,
} from "@election/api-contracts";
import { and, count, desc, eq } from "drizzle-orm";
import { createDb } from "../../db/client";
import {
  electionContests,
  elections,
  resultPublicationEvents,
  resultPublications,
  users,
} from "../../db/schema";
import { invalidatePublicReadCache } from "../../shared/coalesce";
import { AppError } from "../../shared/errors";
import { recordAuditEvent } from "../audit/service";
import { countActiveSubmissions, expectedPollingUnitsForElection } from "./coverage-count";

function assertSuperAdmin(actor: AuthUser) {
  if (!actor.roles.includes("SUPER_ADMIN")) {
    throw new AppError(403, "FORBIDDEN", "Only Super Admin can manage publications.");
  }
}

async function toDto(
  database: D1Database,
  row: typeof resultPublications.$inferSelect,
): Promise<ResultPublicationDto> {
  const db = createDb(database);
  const [election] = await db.select().from(elections).where(eq(elections.id, row.electionId)).limit(1);
  const [contest] = await db
    .select()
    .from(electionContests)
    .where(eq(electionContests.id, row.contestId))
    .limit(1);
  if (!election || !contest) {
    throw new AppError(404, "NOT_FOUND", "Publication election or contest is missing.");
  }
  const submitted = await countActiveSubmissions(database, row.electionId, row.contestId);
  const expected = await expectedPollingUnitsForElection(database, row.electionId, row.contestId);
  return {
    id: row.id,
    electionId: row.electionId,
    electionName: election.name,
    electionType: election.electionType as ResultPublicationDto["electionType"],
    electionDate: election.electionDate,
    contestId: row.contestId,
    contestName: contest.name,
    contestPosition: contest.position,
    status: row.status as ResultPublicationDto["status"],
    version: row.version,
    includeReportingProgress: Boolean(row.includeReportingProgress),
    includePublicEvidence: Boolean(row.includePublicEvidence),
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    withdrawnAt: row.withdrawnAt,
    withdrawReason: row.withdrawReason,
    lastUpdateReason: row.lastUpdateReason,
    submittedPollingUnits: submitted,
    expectedPollingUnits: expected.expected,
  };
}

export async function listPublications(
  database: D1Database,
  actor: AuthUser,
  query: {
    electionId?: string;
    contestId?: string;
    status?: "PUBLISHED" | "WITHDRAWN" | "all";
    page: number;
    pageSize: number;
  },
): Promise<ResultPublicationList> {
  assertSuperAdmin(actor);
  const db = createDb(database);
  const filters = [];
  if (query.electionId) filters.push(eq(resultPublications.electionId, query.electionId));
  if (query.contestId) filters.push(eq(resultPublications.contestId, query.contestId));
  if (query.status && query.status !== "all") {
    filters.push(eq(resultPublications.status, query.status));
  }
  const where = filters.length ? and(...filters) : undefined;
  const totalRow = await db.select({ value: count() }).from(resultPublications).where(where);
  const rows = await db
    .select()
    .from(resultPublications)
    .where(where)
    .orderBy(desc(resultPublications.updatedAt))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  const items = await Promise.all(rows.map((row) => toDto(database, row)));
  return {
    total: totalRow[0]?.value ?? 0,
    page: query.page,
    pageSize: query.pageSize,
    items,
  };
}

export async function getPublication(
  database: D1Database,
  actor: AuthUser,
  id: string,
): Promise<ResultPublicationDto & { events: PublicationEventDto[] }> {
  assertSuperAdmin(actor);
  const db = createDb(database);
  const rows = await db.select().from(resultPublications).where(eq(resultPublications.id, id)).limit(1);
  const row = rows[0];
  if (!row) throw new AppError(404, "NOT_FOUND", "Publication not found.");
  const events = await db
    .select({
      id: resultPublicationEvents.id,
      action: resultPublicationEvents.action,
      actorUserId: resultPublicationEvents.actorUserId,
      actorName: users.fullName,
      reason: resultPublicationEvents.reason,
      createdAt: resultPublicationEvents.createdAt,
    })
    .from(resultPublicationEvents)
    .leftJoin(users, eq(users.id, resultPublicationEvents.actorUserId))
    .where(eq(resultPublicationEvents.publicationId, id))
    .orderBy(desc(resultPublicationEvents.createdAt));
  return {
    ...(await toDto(database, row)),
    events: events.map((event) => ({
      id: event.id,
      action: event.action as PublicationEventDto["action"],
      actorUserId: event.actorUserId,
      actorName: event.actorName,
      reason: event.reason,
      createdAt: event.createdAt,
    })),
  };
}

export async function publishContest(
  database: D1Database,
  actor: AuthUser,
  body: CreatePublicationRequest,
): Promise<ResultPublicationDto> {
  assertSuperAdmin(actor);
  const db = createDb(database);
  const [election] = await db.select().from(elections).where(eq(elections.id, body.electionId)).limit(1);
  if (!election) throw new AppError(404, "NOT_FOUND", "Election not found.");
  if (election.status === "DRAFT") {
    throw new AppError(400, "ELECTION_NOT_READY", "Draft elections cannot be published.");
  }
  const [contest] = await db
    .select()
    .from(electionContests)
    .where(and(eq(electionContests.id, body.contestId), eq(electionContests.electionId, body.electionId)))
    .limit(1);
  if (!contest) {
    throw new AppError(400, "INVALID_CONTEST", "Contest does not belong to the election.");
  }

  const existing = await db
    .select()
    .from(resultPublications)
    .where(
      and(
        eq(resultPublications.electionId, body.electionId),
        eq(resultPublications.contestId, body.contestId),
        eq(resultPublications.status, "PUBLISHED"),
      ),
    )
    .limit(1);
  if (existing[0]) {
    throw new AppError(
      409,
      "ALREADY_PUBLISHED",
      "This contest already has an active publication. Update or withdraw it instead.",
    );
  }

  const submitted = await countActiveSubmissions(database, body.electionId, body.contestId);
  if (submitted < 1) {
    throw new AppError(
      400,
      "NOTHING_TO_PUBLISH",
      "Publish requires at least one non-deleted result submission for this contest.",
    );
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await db.insert(resultPublications).values({
    id,
    electionId: body.electionId,
    contestId: body.contestId,
    status: "PUBLISHED",
    version: 1,
    includeReportingProgress: body.includeReportingProgress === false ? 0 : 1,
    includePublicEvidence: body.includePublicEvidence ? 1 : 0,
    publishedByUserId: actor.id,
    publishedAt: now,
    updatedByUserId: actor.id,
    updatedAt: now,
    withdrawnByUserId: null,
    withdrawnAt: null,
    withdrawReason: null,
    lastUpdateReason: null,
    createdAt: now,
  });
  await db.insert(resultPublicationEvents).values({
    id: crypto.randomUUID(),
    publicationId: id,
    action: "PUBLISH",
    actorUserId: actor.id,
    reason: null,
    detailJson: JSON.stringify({ submittedPollingUnits: submitted }),
    createdAt: now,
  });
  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "publication.publish",
    resourceType: "result_publication",
    resourceId: id,
    outcome: "success",
    detail: {
      electionId: body.electionId,
      contestId: body.contestId,
      submittedPollingUnits: submitted,
    },
  });

  try {
    const { createNotification } = await import("../notifications/service");
    await createNotification(database, {
      userId: actor.id,
      type: "results.published",
      title: "Results published",
      body: `Contest results were published (${submitted} polling units in coverage).`,
      entityType: "result_publication",
      entityId: id,
    });
  } catch {
    // Non-fatal.
  }

  invalidatePublicReadCache(body.electionId, body.contestId);
  const [row] = await db.select().from(resultPublications).where(eq(resultPublications.id, id)).limit(1);
  return toDto(database, row!);
}

export async function updatePublication(
  database: D1Database,
  actor: AuthUser,
  id: string,
  body: UpdatePublicationRequest,
): Promise<ResultPublicationDto> {
  assertSuperAdmin(actor);
  const db = createDb(database);
  const [row] = await db.select().from(resultPublications).where(eq(resultPublications.id, id)).limit(1);
  if (!row) throw new AppError(404, "NOT_FOUND", "Publication not found.");
  if (row.status !== "PUBLISHED") {
    throw new AppError(400, "NOT_PUBLISHED", "Only active publications can be updated.");
  }
  const now = new Date().toISOString();
  await db
    .update(resultPublications)
    .set({
      version: row.version + 1,
      includeReportingProgress:
        body.includeReportingProgress === undefined
          ? row.includeReportingProgress
          : body.includeReportingProgress
            ? 1
            : 0,
      includePublicEvidence:
        body.includePublicEvidence === undefined
          ? row.includePublicEvidence
          : body.includePublicEvidence
            ? 1
            : 0,
      updatedByUserId: actor.id,
      updatedAt: now,
      lastUpdateReason: body.reason,
    })
    .where(eq(resultPublications.id, id));
  await db.insert(resultPublicationEvents).values({
    id: crypto.randomUUID(),
    publicationId: id,
    action: "UPDATE",
    actorUserId: actor.id,
    reason: body.reason,
    detailJson: null,
    createdAt: now,
  });
  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "publication.update",
    resourceType: "result_publication",
    resourceId: id,
    outcome: "success",
    detail: { reason: body.reason },
  });
  invalidatePublicReadCache(row.electionId, row.contestId);
  const [updated] = await db.select().from(resultPublications).where(eq(resultPublications.id, id)).limit(1);
  return toDto(database, updated!);
}

export async function withdrawPublication(
  database: D1Database,
  actor: AuthUser,
  id: string,
  reason: string,
): Promise<ResultPublicationDto> {
  assertSuperAdmin(actor);
  const db = createDb(database);
  const [row] = await db.select().from(resultPublications).where(eq(resultPublications.id, id)).limit(1);
  if (!row) throw new AppError(404, "NOT_FOUND", "Publication not found.");
  if (row.status !== "PUBLISHED") {
    throw new AppError(400, "NOT_PUBLISHED", "Publication is already withdrawn.");
  }
  const now = new Date().toISOString();
  await db
    .update(resultPublications)
    .set({
      status: "WITHDRAWN",
      version: row.version + 1,
      updatedByUserId: actor.id,
      updatedAt: now,
      withdrawnByUserId: actor.id,
      withdrawnAt: now,
      withdrawReason: reason,
    })
    .where(eq(resultPublications.id, id));
  await db.insert(resultPublicationEvents).values({
    id: crypto.randomUUID(),
    publicationId: id,
    action: "WITHDRAW",
    actorUserId: actor.id,
    reason,
    detailJson: null,
    createdAt: now,
  });
  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "publication.withdraw",
    resourceType: "result_publication",
    resourceId: id,
    outcome: "success",
    detail: { reason },
  });
  invalidatePublicReadCache(row.electionId, row.contestId);
  const [updated] = await db.select().from(resultPublications).where(eq(resultPublications.id, id)).limit(1);
  return toDto(database, updated!);
}

export async function getPublicationEligibility(
  database: D1Database,
  actor: AuthUser,
  electionId: string,
  contestId: string,
) {
  assertSuperAdmin(actor);
  const db = createDb(database);
  const [election] = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
  if (!election) throw new AppError(404, "NOT_FOUND", "Election not found.");
  const [contest] = await db
    .select()
    .from(electionContests)
    .where(and(eq(electionContests.id, contestId), eq(electionContests.electionId, electionId)))
    .limit(1);
  if (!contest) throw new AppError(404, "NOT_FOUND", "Contest not found.");
  const submitted = await countActiveSubmissions(database, electionId, contestId);
  const expected = await expectedPollingUnitsForElection(database, electionId, contestId);
  const [active] = await db
    .select()
    .from(resultPublications)
    .where(
      and(
        eq(resultPublications.electionId, electionId),
        eq(resultPublications.contestId, contestId),
        eq(resultPublications.status, "PUBLISHED"),
      ),
    )
    .limit(1);
  const blockers: string[] = [];
  if (election.status === "DRAFT") blockers.push("Election is still in draft.");
  if (submitted < 1) blockers.push("No non-deleted submissions exist for this contest.");
  if (active) blockers.push("An active publication already exists for this contest.");
  return {
    electionId,
    contestId,
    electionStatus: election.status,
    submittedPollingUnits: submitted,
    expectedPollingUnits: expected.expected,
    coverageNote: expected.note,
    activePublicationId: active?.id ?? null,
    eligible: blockers.length === 0,
    blockers,
  };
}

/** Helper for public module: active publication for contest or null. */
export async function getActivePublication(
  database: D1Database,
  electionId: string,
  contestId: string,
) {
  const db = createDb(database);
  const rows = await db
    .select()
    .from(resultPublications)
    .where(
      and(
        eq(resultPublications.electionId, electionId),
        eq(resultPublications.contestId, contestId),
        eq(resultPublications.status, "PUBLISHED"),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}
