import { and, asc, count, desc, eq, like, ne } from "drizzle-orm";
import type {
  AuthUser,
  CoverageItemDto,
  CoverageLevel,
  CreateElectionContestInput,
  CreateElectionRequest,
  ElectionContestDto,
  ElectionDto,
  ElectionList,
  ElectionStatus,
  ElectionType,
  ReplaceCoverageRequest,
  UpdateElectionRequest,
} from "@election/api-contracts";
import { createDb } from "../../db/client";
import {
  contestCoverageItems,
  contestParties,
  electionContests,
  electionCoverageItems,
  elections,
} from "../../db/schema";
import { AppError } from "../../shared/errors";
import { recordAuditEvent } from "../audit/service";
import { assertPartyAssignable } from "../parties/service";
import { assertContestScopeAndPosition } from "./contest-scope";
import {
  assertContestCoverageWithinElection,
  loadResolvedElectionCoverage,
  type ResolvedCoverage,
  validateAndResolveElectionCoverage,
} from "./coverage";

type ElectionRow = typeof elections.$inferSelect;
type ContestRow = typeof electionContests.$inferSelect;

type D1Prepared = ReturnType<D1Database["prepare"]>;

function normalizeContestName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function yearFromDate(isoDate: string): number {
  return Number(isoDate.slice(0, 4));
}

function assertDraft(election: ElectionRow): void {
  if (election.status !== "DRAFT") {
    throw new AppError(
      409,
      "ELECTION_NOT_DRAFT",
      "Structural changes are only allowed while the election is DRAFT.",
    );
  }
}

async function getElectionRow(database: D1Database, id: string): Promise<ElectionRow> {
  const rows = await createDb(database).select().from(elections).where(eq(elections.id, id)).limit(1);
  const row = rows[0];
  if (!row) throw new AppError(404, "NOT_FOUND", "Election not found.");
  return row;
}

async function getContestRow(
  database: D1Database,
  electionId: string,
  contestId: string,
): Promise<ContestRow> {
  const rows = await createDb(database)
    .select()
    .from(electionContests)
    .where(and(eq(electionContests.id, contestId), eq(electionContests.electionId, electionId)))
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError(404, "NOT_FOUND", "Contest not found.");
  return row;
}

async function loadCoverageItems(
  database: D1Database,
  electionId: string,
): Promise<CoverageItemDto[]> {
  const rows = await createDb(database)
    .select()
    .from(electionCoverageItems)
    .where(eq(electionCoverageItems.electionId, electionId));
  return rows.map((r) => ({
    geoType: r.geoType as CoverageItemDto["geoType"],
    geoId: r.geoId,
  }));
}

async function loadContestCoverage(
  database: D1Database,
  contestId: string,
): Promise<CoverageItemDto[]> {
  const rows = await createDb(database)
    .select()
    .from(contestCoverageItems)
    .where(eq(contestCoverageItems.contestId, contestId));
  return rows.map((r) => ({
    geoType: r.geoType as CoverageItemDto["geoType"],
    geoId: r.geoId,
  }));
}

async function loadContestPartyIds(database: D1Database, contestId: string): Promise<string[]> {
  const rows = await createDb(database)
    .select({ partyId: contestParties.partyId })
    .from(contestParties)
    .where(eq(contestParties.contestId, contestId));
  return rows.map((r) => r.partyId);
}

function validateContestScopeRules(
  contest: CreateElectionContestInput,
  electionCoverageLevel: CoverageLevel,
): void {
  assertContestScopeAndPosition(contest, electionCoverageLevel);
}

async function assertPartiesAssignable(database: D1Database, partyIds: string[]): Promise<void> {
  const unique = [...new Set(partyIds)];
  for (const partyId of unique) {
    await assertPartyAssignable(database, partyId);
  }
}

async function toContestDto(database: D1Database, row: ContestRow): Promise<ElectionContestDto> {
  const [coverage, partyIds] = await Promise.all([
    loadContestCoverage(database, row.id),
    loadContestPartyIds(database, row.id),
  ]);
  return {
    id: row.id,
    electionId: row.electionId,
    name: row.name,
    position: row.position,
    constituency: row.constituency,
    scopeLevel: row.scopeLevel as ElectionContestDto["scopeLevel"],
    sortOrder: row.sortOrder,
    partyIds,
    coverage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function toElectionDto(database: D1Database, row: ElectionRow): Promise<ElectionDto> {
  const coverage = await loadCoverageItems(database, row.id);
  const contests = await createDb(database)
    .select()
    .from(electionContests)
    .where(eq(electionContests.electionId, row.id))
    .orderBy(asc(electionContests.sortOrder), asc(electionContests.name));
  return {
    id: row.id,
    name: row.name,
    electionType: row.electionType as ElectionType,
    electionDate: row.electionDate,
    year: row.year,
    description: row.description,
    coverageLevel: row.coverageLevel as CoverageLevel,
    status: row.status as ElectionStatus,
    coverage,
    contests: await Promise.all(contests.map((c) => toContestDto(database, c))),
    createdByUserId: row.createdByUserId,
    updatedByUserId: row.updatedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function coverageInsertStatements(
  database: D1Database,
  electionId: string,
  items: CoverageItemDto[],
  now: string,
): D1Prepared[] {
  return items.map((item) =>
    database
      .prepare(
        `INSERT INTO election_coverage_items (id, election_id, geo_type, geo_id, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), electionId, item.geoType, item.geoId, now),
  );
}

function contestCoverageInsertStatements(
  database: D1Database,
  contestId: string,
  items: CoverageItemDto[],
  now: string,
): D1Prepared[] {
  return items.map((item) =>
    database
      .prepare(
        `INSERT INTO contest_coverage_items (id, contest_id, geo_type, geo_id, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), contestId, item.geoType, item.geoId, now),
  );
}

function contestPartyInsertStatements(
  database: D1Database,
  contestId: string,
  partyIds: string[],
  now: string,
): D1Prepared[] {
  return [...new Set(partyIds)].map((partyId) =>
    database
      .prepare(
        `INSERT INTO contest_parties (id, contest_id, party_id, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), contestId, partyId, now),
  );
}

async function runAtomicBatch(database: D1Database, statements: D1Prepared[]): Promise<void> {
  if (statements.length === 0) return;
  try {
    await database.batch(statements);
  } catch (error) {
    throw new AppError(
      500,
      "WRITE_FAILED",
      error instanceof Error ? error.message : "Atomic write failed; no partial changes were kept.",
    );
  }
}

export async function listElections(
  database: D1Database,
  input: {
    search?: string;
    status?: ElectionStatus | "all";
    electionType?: ElectionType;
    year?: number;
    page: number;
    pageSize: number;
  },
  actor?: AuthUser,
): Promise<ElectionList> {
  const db = createDb(database);
  const filters = [];
  const isSuper = actor?.roles.includes("SUPER_ADMIN") === true;
  if (!isSuper) {
    // Non–Super Admin callers must never see unpublished DRAFT configuration.
    if (input.status === "DRAFT") {
      return { total: 0, page: input.page, pageSize: input.pageSize, items: [] };
    }
    if (!input.status || input.status === "all") {
      filters.push(ne(elections.status, "DRAFT"));
    } else {
      filters.push(eq(elections.status, input.status));
    }
  } else if (input.status && input.status !== "all") {
    filters.push(eq(elections.status, input.status));
  }
  if (input.electionType) {
    filters.push(eq(elections.electionType, input.electionType));
  }
  if (input.year) {
    filters.push(eq(elections.year, input.year));
  }
  if (input.search?.trim()) {
    filters.push(like(elections.name, `%${input.search.trim()}%`));
  }
  const where = filters.length > 0 ? and(...filters) : undefined;
  const totalRows = await db.select({ value: count() }).from(elections).where(where);
  const total = Number(totalRows[0]?.value ?? 0);
  const offset = (input.page - 1) * input.pageSize;
  const rows = await db
    .select()
    .from(elections)
    .where(where)
    .orderBy(desc(elections.electionDate), asc(elections.name))
    .limit(input.pageSize)
    .offset(offset);

  const items = await Promise.all(
    rows.map(async (row) => {
      const contestCountRows = await db
        .select({ value: count() })
        .from(electionContests)
        .where(eq(electionContests.electionId, row.id));
      return {
        id: row.id,
        name: row.name,
        electionType: row.electionType as ElectionType,
        electionDate: row.electionDate,
        year: row.year,
        coverageLevel: row.coverageLevel as CoverageLevel,
        status: row.status as ElectionStatus,
        contestCount: Number(contestCountRows[0]?.value ?? 0),
        updatedAt: row.updatedAt,
      };
    }),
  );

  return { total, page: input.page, pageSize: input.pageSize, items };
}

export async function getElection(
  database: D1Database,
  id: string,
  actor?: AuthUser,
): Promise<ElectionDto> {
  const election = await getElectionRow(database, id);
  // Only enforce when an HTTP actor is supplied; internal callers omit actor.
  if (actor && election.status === "DRAFT" && !actor.roles.includes("SUPER_ADMIN")) {
    throw new AppError(404, "NOT_FOUND", "Election not found.");
  }
  return toElectionDto(database, election);
}

export async function createElection(
  database: D1Database,
  actorUserId: string,
  input: CreateElectionRequest,
): Promise<ElectionDto> {
  const coverageItems = input.coverage ?? [];
  await validateAndResolveElectionCoverage(database, input.coverageLevel, coverageItems);

  const electionResolved = await loadResolvedElectionCoverage(
    database,
    input.coverageLevel,
    coverageItems,
  );

  for (const contest of input.contests) {
    validateContestScopeRules(contest, input.coverageLevel);
    await assertPartiesAssignable(database, contest.partyIds);
    await assertContestCoverageWithinElection(
      database,
      electionResolved,
      contest.coverage ?? [],
    );
  }

  const nameKeys = input.contests.map((c) => normalizeContestName(c.name));
  if (new Set(nameKeys).size !== nameKeys.length) {
    throw new AppError(409, "DUPLICATE_CONTEST_NAME", "Contest names must be unique within an election.");
  }

  const now = new Date().toISOString();
  const electionId = crypto.randomUUID();
  const name = input.name.trim().replace(/\s+/g, " ");
  const description =
    input.description === undefined || input.description === null
      ? null
      : input.description.trim() || null;

  const statements: D1Prepared[] = [
    database
      .prepare(
        `INSERT INTO elections (
           id, name, election_type, election_date, year, description, coverage_level, status,
           created_by_user_id, updated_by_user_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?)`,
      )
      .bind(
        electionId,
        name,
        input.electionType,
        input.electionDate,
        yearFromDate(input.electionDate),
        description,
        input.coverageLevel,
        actorUserId,
        actorUserId,
        now,
        now,
      ),
    ...coverageInsertStatements(database, electionId, coverageItems, now),
  ];

  for (let i = 0; i < input.contests.length; i += 1) {
    const contest = input.contests[i]!;
    const contestId = crypto.randomUUID();
    const constituency =
      contest.constituency === undefined || contest.constituency === null
        ? null
        : contest.constituency.trim() || null;
    statements.push(
      database
        .prepare(
          `INSERT INTO election_contests (
             id, election_id, name, name_normalized, position, constituency, scope_level, sort_order,
             created_by_user_id, updated_by_user_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          contestId,
          electionId,
          contest.name.trim().replace(/\s+/g, " "),
          normalizeContestName(contest.name),
          contest.position.trim().replace(/\s+/g, " "),
          constituency,
          contest.scopeLevel,
          contest.sortOrder ?? i,
          actorUserId,
          actorUserId,
          now,
          now,
        ),
      ...contestCoverageInsertStatements(database, contestId, contest.coverage ?? [], now),
      ...contestPartyInsertStatements(database, contestId, contest.partyIds, now),
    );
  }

  // All-or-nothing: D1 batch rolls back if any statement fails.
  await runAtomicBatch(database, statements);

  await recordAuditEvent(database, {
    actorUserId,
    action: "election.created",
    resourceType: "election",
    resourceId: electionId,
    outcome: "success",
    detail: {
      name: input.name,
      electionType: input.electionType,
      coverageLevel: input.coverageLevel,
      contestCount: input.contests.length,
    },
  });

  return getElection(database, electionId);
}

export async function updateElection(
  database: D1Database,
  actorUserId: string,
  electionId: string,
  input: UpdateElectionRequest,
): Promise<ElectionDto> {
  const existing = await getElectionRow(database, electionId);
  const now = new Date().toISOString();
  const nextName =
    input.name !== undefined ? input.name.trim().replace(/\s+/g, " ") : existing.name;
  const nextDescription =
    input.description === undefined
      ? existing.description
      : input.description === null
        ? null
        : input.description.trim() || null;
  const nextDate = input.electionDate ?? existing.electionDate;

  await createDb(database)
    .update(elections)
    .set({
      name: nextName,
      description: nextDescription,
      electionDate: nextDate,
      year: yearFromDate(nextDate),
      updatedByUserId: actorUserId,
      updatedAt: now,
    })
    .where(eq(elections.id, electionId));

  await recordAuditEvent(database, {
    actorUserId,
    action: "election.updated",
    resourceType: "election",
    resourceId: electionId,
    outcome: "success",
    detail: {
      previous: {
        name: existing.name,
        description: existing.description,
        electionDate: existing.electionDate,
      },
      next: { name: nextName, description: nextDescription, electionDate: nextDate },
    },
  });

  return getElection(database, electionId);
}

export async function replaceElectionCoverage(
  database: D1Database,
  actorUserId: string,
  electionId: string,
  input: ReplaceCoverageRequest,
): Promise<ElectionDto> {
  const election = await getElectionRow(database, electionId);
  assertDraft(election);
  await validateAndResolveElectionCoverage(database, input.coverageLevel, input.coverage);

  // Ensure existing contest coverages remain inside the new election coverage.
  const resolved = await loadResolvedElectionCoverage(
    database,
    input.coverageLevel,
    input.coverage,
  );
  const contests = await createDb(database)
    .select()
    .from(electionContests)
    .where(eq(electionContests.electionId, electionId));
  for (const contest of contests) {
    const items = await loadContestCoverage(database, contest.id);
    await assertContestCoverageWithinElection(database, resolved, items);
  }

  const now = new Date().toISOString();
  await runAtomicBatch(database, [
    database
      .prepare(
        `UPDATE elections
         SET coverage_level = ?, updated_by_user_id = ?, updated_at = ?
         WHERE id = ? AND status = 'DRAFT'`,
      )
      .bind(input.coverageLevel, actorUserId, now, electionId),
    database
      .prepare(`DELETE FROM election_coverage_items WHERE election_id = ?`)
      .bind(electionId),
    ...coverageInsertStatements(database, electionId, input.coverage, now),
  ]);

  await recordAuditEvent(database, {
    actorUserId,
    action: "election.coverage_replaced",
    resourceType: "election",
    resourceId: electionId,
    outcome: "success",
    detail: { coverageLevel: input.coverageLevel, itemCount: input.coverage.length },
  });

  return getElection(database, electionId);
}

export async function addContest(
  database: D1Database,
  actorUserId: string,
  electionId: string,
  input: CreateElectionContestInput,
): Promise<ElectionContestDto> {
  const election = await getElectionRow(database, electionId);
  assertDraft(election);
  validateContestScopeRules(input, election.coverageLevel as CoverageLevel);
  await assertPartiesAssignable(database, input.partyIds);

  const electionItems = await loadCoverageItems(database, electionId);
  const resolved = await loadResolvedElectionCoverage(
    database,
    election.coverageLevel as CoverageLevel,
    electionItems,
  );
  await assertContestCoverageWithinElection(database, resolved, input.coverage ?? []);

  const nameNormalized = normalizeContestName(input.name);
  const dup = await createDb(database)
    .select({ id: electionContests.id })
    .from(electionContests)
    .where(
      and(
        eq(electionContests.electionId, electionId),
        eq(electionContests.nameNormalized, nameNormalized),
      ),
    )
    .limit(1);
  if (dup[0]) {
    throw new AppError(409, "DUPLICATE_CONTEST_NAME", "A contest with this name already exists.");
  }

  const now = new Date().toISOString();
  const contestId = crypto.randomUUID();
  const constituency =
    input.constituency === undefined || input.constituency === null
      ? null
      : input.constituency.trim() || null;

  await runAtomicBatch(database, [
    database
      .prepare(
        `INSERT INTO election_contests (
           id, election_id, name, name_normalized, position, constituency, scope_level, sort_order,
           created_by_user_id, updated_by_user_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        contestId,
        electionId,
        input.name.trim().replace(/\s+/g, " "),
        nameNormalized,
        input.position.trim().replace(/\s+/g, " "),
        constituency,
        input.scopeLevel,
        input.sortOrder ?? 0,
        actorUserId,
        actorUserId,
        now,
        now,
      ),
    ...contestCoverageInsertStatements(database, contestId, input.coverage ?? [], now),
    ...contestPartyInsertStatements(database, contestId, input.partyIds, now),
    database
      .prepare(
        `UPDATE elections SET updated_by_user_id = ?, updated_at = ? WHERE id = ? AND status = 'DRAFT'`,
      )
      .bind(actorUserId, now, electionId),
  ]);

  await recordAuditEvent(database, {
    actorUserId,
    action: "contest.created",
    resourceType: "election_contest",
    resourceId: contestId,
    outcome: "success",
    detail: { electionId, name: input.name, partyIds: input.partyIds },
  });

  return toContestDto(database, await getContestRow(database, electionId, contestId));
}

export async function updateContest(
  database: D1Database,
  actorUserId: string,
  electionId: string,
  contestId: string,
  input: {
    name?: string;
    position?: string;
    constituency?: string | null;
    scopeLevel?: CreateElectionContestInput["scopeLevel"];
    sortOrder?: number;
  },
): Promise<ElectionContestDto> {
  const election = await getElectionRow(database, electionId);
  assertDraft(election);
  const existing = await getContestRow(database, electionId, contestId);

  const nextName = input.name !== undefined ? input.name.trim().replace(/\s+/g, " ") : existing.name;
  const nextNormalized = normalizeContestName(nextName);
  if (nextNormalized !== existing.nameNormalized) {
    const dup = await createDb(database)
      .select({ id: electionContests.id })
      .from(electionContests)
      .where(
        and(
          eq(electionContests.electionId, electionId),
          eq(electionContests.nameNormalized, nextNormalized),
        ),
      )
      .limit(1);
    if (dup[0]) {
      throw new AppError(409, "DUPLICATE_CONTEST_NAME", "A contest with this name already exists.");
    }
  }

  const nextPosition =
    input.position !== undefined
      ? input.position.trim().replace(/\s+/g, " ")
      : existing.position;
  const nextScope = input.scopeLevel ?? (existing.scopeLevel as CreateElectionContestInput["scopeLevel"]);
  const nextConstituency =
    input.constituency === undefined
      ? existing.constituency
      : input.constituency === null
        ? null
        : input.constituency.trim() || null;

  assertContestScopeAndPosition(
    {
      name: nextName,
      position: nextPosition,
      scopeLevel: nextScope,
      constituency: nextConstituency,
    },
    election.coverageLevel as CoverageLevel,
  );

  const now = new Date().toISOString();
  await runAtomicBatch(database, [
    database
      .prepare(
        `UPDATE election_contests
         SET name = ?, name_normalized = ?, position = ?, constituency = ?, scope_level = ?,
             sort_order = ?, updated_by_user_id = ?, updated_at = ?
         WHERE id = ? AND election_id = ?`,
      )
      .bind(
        nextName,
        nextNormalized,
        nextPosition,
        nextConstituency,
        nextScope,
        input.sortOrder ?? existing.sortOrder,
        actorUserId,
        now,
        contestId,
        electionId,
      ),
    database
      .prepare(
        `UPDATE elections SET updated_by_user_id = ?, updated_at = ? WHERE id = ? AND status = 'DRAFT'`,
      )
      .bind(actorUserId, now, electionId),
  ]);

  await recordAuditEvent(database, {
    actorUserId,
    action: "contest.updated",
    resourceType: "election_contest",
    resourceId: contestId,
    outcome: "success",
    detail: { electionId },
  });

  return toContestDto(database, await getContestRow(database, electionId, contestId));
}

export async function replaceContestCoverage(
  database: D1Database,
  actorUserId: string,
  electionId: string,
  contestId: string,
  coverage: CoverageItemDto[],
): Promise<ElectionContestDto> {
  const election = await getElectionRow(database, electionId);
  assertDraft(election);
  await getContestRow(database, electionId, contestId);

  const electionItems = await loadCoverageItems(database, electionId);
  const resolved = await loadResolvedElectionCoverage(
    database,
    election.coverageLevel as CoverageLevel,
    electionItems,
  );
  await assertContestCoverageWithinElection(database, resolved, coverage);

  const now = new Date().toISOString();
  await runAtomicBatch(database, [
    database.prepare(`DELETE FROM contest_coverage_items WHERE contest_id = ?`).bind(contestId),
    ...contestCoverageInsertStatements(database, contestId, coverage, now),
    database
      .prepare(
        `UPDATE election_contests SET updated_by_user_id = ?, updated_at = ? WHERE id = ?`,
      )
      .bind(actorUserId, now, contestId),
  ]);

  await recordAuditEvent(database, {
    actorUserId,
    action: "contest.coverage_replaced",
    resourceType: "election_contest",
    resourceId: contestId,
    outcome: "success",
    detail: { electionId, itemCount: coverage.length },
  });

  return toContestDto(database, await getContestRow(database, electionId, contestId));
}

export async function replaceContestParties(
  database: D1Database,
  actorUserId: string,
  electionId: string,
  contestId: string,
  partyIds: string[],
): Promise<ElectionContestDto> {
  const election = await getElectionRow(database, electionId);
  assertDraft(election);
  await getContestRow(database, electionId, contestId);
  await assertPartiesAssignable(database, partyIds);

  const now = new Date().toISOString();
  await runAtomicBatch(database, [
    database.prepare(`DELETE FROM contest_parties WHERE contest_id = ?`).bind(contestId),
    ...contestPartyInsertStatements(database, contestId, partyIds, now),
    database
      .prepare(
        `UPDATE election_contests SET updated_by_user_id = ?, updated_at = ? WHERE id = ?`,
      )
      .bind(actorUserId, now, contestId),
  ]);

  await recordAuditEvent(database, {
    actorUserId,
    action: "contest.parties_replaced",
    resourceType: "election_contest",
    resourceId: contestId,
    outcome: "success",
    detail: { electionId, partyIds: [...new Set(partyIds)] },
  });

  return toContestDto(database, await getContestRow(database, electionId, contestId));
}

export async function deleteContest(
  database: D1Database,
  actorUserId: string,
  electionId: string,
  contestId: string,
): Promise<void> {
  const election = await getElectionRow(database, electionId);
  assertDraft(election);
  await getContestRow(database, electionId, contestId);

  await createDb(database).delete(electionContests).where(eq(electionContests.id, contestId));
  const now = new Date().toISOString();
  await createDb(database)
    .update(elections)
    .set({ updatedByUserId: actorUserId, updatedAt: now })
    .where(eq(elections.id, electionId));

  await recordAuditEvent(database, {
    actorUserId,
    action: "contest.deleted",
    resourceType: "election_contest",
    resourceId: contestId,
    outcome: "success",
    detail: { electionId },
  });
}

async function assertReadyToOpen(database: D1Database, election: ElectionRow): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(election.electionDate)) {
    throw new AppError(400, "ELECTION_NOT_READY", "Election date is invalid.");
  }
  const coverage = await loadCoverageItems(database, election.id);
  await validateAndResolveElectionCoverage(
    database,
    election.coverageLevel as CoverageLevel,
    coverage,
  );
  const resolved = await loadResolvedElectionCoverage(
    database,
    election.coverageLevel as CoverageLevel,
    coverage,
  );

  const contests = await createDb(database)
    .select()
    .from(electionContests)
    .where(eq(electionContests.electionId, election.id));
  if (contests.length === 0) {
    throw new AppError(400, "ELECTION_NOT_READY", "Add at least one contest before opening.");
  }

  for (const contest of contests) {
    try {
      assertContestScopeAndPosition(
        {
          name: contest.name,
          position: contest.position,
          scopeLevel: contest.scopeLevel as CreateElectionContestInput["scopeLevel"],
          constituency: contest.constituency,
        },
        election.coverageLevel as CoverageLevel,
      );
    } catch (error) {
      if (error instanceof AppError) {
        throw new AppError(400, "ELECTION_NOT_READY", error.message);
      }
      throw error;
    }
    const partyIds = await loadContestPartyIds(database, contest.id);
    if (partyIds.length === 0) {
      throw new AppError(
        400,
        "ELECTION_NOT_READY",
        `Contest "${contest.name}" has no participating parties.`,
      );
    }
    await assertPartiesAssignable(database, partyIds);
    const contestCov = await loadContestCoverage(database, contest.id);
    await assertContestCoverageWithinElection(database, resolved, contestCov);
  }
}

export async function openElection(
  database: D1Database,
  actorUserId: string,
  electionId: string,
): Promise<ElectionDto> {
  const election = await getElectionRow(database, electionId);
  await assertReadyToOpen(database, election);

  const now = new Date().toISOString();
  const result = await database
    .prepare(
      `UPDATE elections
       SET status = 'OPEN', updated_by_user_id = ?, updated_at = ?
       WHERE id = ? AND status = 'DRAFT'`,
    )
    .bind(actorUserId, now, electionId)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    throw new AppError(
      409,
      "CONFLICT",
      "Election could not be opened (it may no longer be DRAFT).",
    );
  }

  await recordAuditEvent(database, {
    actorUserId,
    action: "election.opened",
    resourceType: "election",
    resourceId: electionId,
    outcome: "success",
    detail: { previousStatus: "DRAFT", nextStatus: "OPEN" },
  });

  try {
    const { createNotification } = await import("../notifications/service");
    await createNotification(database, {
      userId: actorUserId,
      type: "election.opened",
      title: "Election opened",
      body: "The election is now OPEN for result submissions.",
      entityType: "election",
      entityId: electionId,
    });
  } catch {
    // Non-fatal.
  }

  return getElection(database, electionId);
}

export async function closeElection(
  database: D1Database,
  actorUserId: string,
  electionId: string,
): Promise<ElectionDto> {
  await getElectionRow(database, electionId);
  const now = new Date().toISOString();
  const result = await database
    .prepare(
      `UPDATE elections
       SET status = 'CLOSED', updated_by_user_id = ?, updated_at = ?
       WHERE id = ? AND status = 'OPEN'`,
    )
    .bind(actorUserId, now, electionId)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    throw new AppError(
      409,
      "CONFLICT",
      "Election could not be closed (it may no longer be OPEN).",
    );
  }

  await recordAuditEvent(database, {
    actorUserId,
    action: "election.closed",
    resourceType: "election",
    resourceId: electionId,
    outcome: "success",
    detail: { previousStatus: "OPEN", nextStatus: "CLOSED" },
  });

  try {
    const { createNotification } = await import("../notifications/service");
    await createNotification(database, {
      userId: actorUserId,
      type: "election.closed",
      title: "Election closed",
      body: "The election is now CLOSED. New submissions are no longer accepted.",
      entityType: "election",
      entityId: electionId,
    });
  } catch {
    // Non-fatal.
  }

  return getElection(database, electionId);
}

export async function reopenElection(
  database: D1Database,
  actorUserId: string,
  electionId: string,
  reason: string,
): Promise<ElectionDto> {
  await getElectionRow(database, electionId);
  const now = new Date().toISOString();
  const result = await database
    .prepare(
      `UPDATE elections
       SET status = 'OPEN', updated_by_user_id = ?, updated_at = ?
       WHERE id = ? AND status = 'CLOSED'`,
    )
    .bind(actorUserId, now, electionId)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    throw new AppError(
      409,
      "CONFLICT",
      "Election could not be reopened (it may no longer be CLOSED).",
    );
  }

  await recordAuditEvent(database, {
    actorUserId,
    action: "election.reopened",
    resourceType: "election",
    resourceId: electionId,
    outcome: "success",
    detail: { previousStatus: "CLOSED", nextStatus: "OPEN", reason },
  });

  return getElection(database, electionId);
}

export async function deleteDraftElection(
  database: D1Database,
  actorUserId: string,
  electionId: string,
): Promise<void> {
  await getElectionRow(database, electionId);
  const result = await database
    .prepare(`DELETE FROM elections WHERE id = ? AND status = 'DRAFT'`)
    .bind(electionId)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    throw new AppError(
      409,
      "CONFLICT",
      "Only DRAFT elections can be deleted, or the election was already removed.",
    );
  }

  await recordAuditEvent(database, {
    actorUserId,
    action: "election.deleted",
    resourceType: "election",
    resourceId: electionId,
    outcome: "success",
    detail: {},
  });
}

export async function resolveElectionCoverageForReuse(
  database: D1Database,
  electionId: string,
): Promise<ResolvedCoverage> {
  const election = await getElectionRow(database, electionId);
  const items = await loadCoverageItems(database, electionId);
  return loadResolvedElectionCoverage(
    database,
    election.coverageLevel as CoverageLevel,
    items,
  );
}

/** Helper for party participation lookups. */
export async function listParticipationsForParty(database: D1Database, partyId: string) {
  const rows = await database
    .prepare(
      `SELECT e.id AS electionId, e.name AS electionName, c.id AS contestId, c.name AS contestName
       FROM contest_parties cp
       JOIN election_contests c ON c.id = cp.contest_id
       JOIN elections e ON e.id = c.election_id
       WHERE cp.party_id = ?
       ORDER BY e.election_date DESC, c.sort_order ASC, c.name ASC`,
    )
    .bind(partyId)
    .all<{
      electionId: string;
      electionName: string;
      contestId: string;
      contestName: string;
    }>();
  return rows.results ?? [];
}
