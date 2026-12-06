import type { AuthUser, CoverageItemDto, CoverageLevel } from "@election/api-contracts";
import { and, eq } from "drizzle-orm";
import { createDb } from "../../db/client";
import {
  contestCoverageItems,
  contestParties,
  electionContests,
  electionCoverageItems,
  elections,
  politicalParties,
} from "../../db/schema";
import { AppError } from "../../shared/errors";
import {
  resolvePollingUnitAncestry,
} from "../auth/auth.repository";
import { db as authDb } from "../auth/auth.repository";
import { resolveOperationalRole } from "../auth/jurisdiction.service";
import {
  coverageContainsPollingUnit,
  loadResolvedElectionCoverage,
  type ResolvedCoverage,
} from "../elections/coverage";

export function assertPuoActor(actor: AuthUser): {
  pollingUnitId: string;
} {
  const role = resolveOperationalRole(actor.roles);
  if (role !== "POLLING_UNIT_OFFICER") {
    throw new AppError(403, "FORBIDDEN", "Only Polling Unit Officers can submit results.");
  }
  if (actor.accountStatus !== "active") {
    throw new AppError(403, "FORBIDDEN", "Account is not active.");
  }
  if (!actor.assignedPollingUnitId) {
    throw new AppError(403, "JURISDICTION_REQUIRED", "A polling unit assignment is required.");
  }
  return { pollingUnitId: actor.assignedPollingUnitId };
}

export async function loadPollingUnitAncestry(database: D1Database, pollingUnitId: string) {
  const ancestry = await resolvePollingUnitAncestry(authDb(database), pollingUnitId);
  if (!ancestry) {
    throw new AppError(400, "VALIDATION_ERROR", "Assigned polling unit is invalid.");
  }
  return ancestry;
}

export async function loadElectionCoverage(
  database: D1Database,
  electionId: string,
): Promise<{ coverageLevel: CoverageLevel; resolved: ResolvedCoverage }> {
  const rows = await createDb(database)
    .select()
    .from(elections)
    .where(eq(elections.id, electionId))
    .limit(1);
  const election = rows[0];
  if (!election) throw new AppError(404, "NOT_FOUND", "Election not found.");
  const items = await createDb(database)
    .select()
    .from(electionCoverageItems)
    .where(eq(electionCoverageItems.electionId, electionId));
  const coverage: CoverageItemDto[] = items.map((i) => ({
    geoType: i.geoType as CoverageItemDto["geoType"],
    geoId: i.geoId,
  }));
  const resolved = await loadResolvedElectionCoverage(
    database,
    election.coverageLevel as CoverageLevel,
    coverage,
  );
  return { coverageLevel: election.coverageLevel as CoverageLevel, resolved };
}

export async function loadContestCoverageResolved(
  database: D1Database,
  contestId: string,
  electionResolved: ResolvedCoverage,
): Promise<ResolvedCoverage> {
  const items = await createDb(database)
    .select()
    .from(contestCoverageItems)
    .where(eq(contestCoverageItems.contestId, contestId));
  if (items.length === 0) {
    // Empty contest coverage = no extra narrowing beyond election.
    return electionResolved;
  }
  const coverage: CoverageItemDto[] = items.map((i) => ({
    geoType: i.geoType as CoverageItemDto["geoType"],
    geoId: i.geoId,
  }));
  const geoType = coverage[0]!.geoType;
  const level =
    geoType === "region" ? "regional" : (geoType as CoverageLevel);
  return loadResolvedElectionCoverage(database, level, coverage);
}

export async function assertPuEligibleForContest(
  database: D1Database,
  electionId: string,
  contestId: string,
  pollingUnitId: string,
): Promise<{
  election: typeof elections.$inferSelect;
  contest: typeof electionContests.$inferSelect;
  ancestry: { stateId: string; lgaId: string; wardId: string; pollingUnitId: string };
}> {
  const db = createDb(database);
  const electionRows = await db
    .select()
    .from(elections)
    .where(eq(elections.id, electionId))
    .limit(1);
  const election = electionRows[0];
  if (!election) throw new AppError(404, "NOT_FOUND", "Election not found.");
  if (election.status !== "OPEN") {
    throw new AppError(
      409,
      "ELECTION_NOT_OPEN",
      `Results can only be submitted while the election is OPEN (current status: ${election.status}).`,
    );
  }

  const contestRows = await db
    .select()
    .from(electionContests)
    .where(and(eq(electionContests.id, contestId), eq(electionContests.electionId, electionId)))
    .limit(1);
  const contest = contestRows[0];
  if (!contest) {
    throw new AppError(404, "NOT_FOUND", "Contest not found for this election.");
  }

  const ancestry = await loadPollingUnitAncestry(database, pollingUnitId);
  const { resolved: electionResolved } = await loadElectionCoverage(database, electionId);
  if (!coverageContainsPollingUnit(electionResolved, ancestry)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "This polling unit is outside the election coverage.",
    );
  }

  const contestResolved = await loadContestCoverageResolved(
    database,
    contestId,
    electionResolved,
  );
  if (!coverageContainsPollingUnit(contestResolved, ancestry)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "This polling unit is outside the contest coverage.",
    );
  }

  return { election, contest, ancestry };
}

export async function loadContestParticipatingParties(
  database: D1Database,
  contestId: string,
): Promise<Array<{ id: string; name: string; acronym: string }>> {
  const rows = await createDb(database)
    .select({
      id: politicalParties.id,
      name: politicalParties.name,
      acronym: politicalParties.acronym,
    })
    .from(contestParties)
    .innerJoin(politicalParties, eq(politicalParties.id, contestParties.partyId))
    .where(eq(contestParties.contestId, contestId));

  if (rows.length === 0) {
    throw new AppError(
      400,
      "RESULT_VALIDATION_ERROR",
      "This contest has no participating parties configured.",
    );
  }
  return rows;
}
