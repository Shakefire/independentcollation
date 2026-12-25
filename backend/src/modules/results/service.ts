import { and, asc, count, desc, eq, gte, lte, ne } from "drizzle-orm";
import type {
  AuthUser,
  CorrectResultRequest,
  EligibleContestDto,
  EligibleElectionDto,
  ResultPartyVoteDto,
  ResultPartyVoteInput,
  ResultSubmissionContext,
  ResultSubmissionDto,
  ResultSubmissionList,
  ResultVoterStatistics,
  SubmitResultRequest,
} from "@election/api-contracts";
import { createDb } from "../../db/client";
import {
  electionContests,
  elections,
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  politicalParties,
  resultPartyVotes,
  resultSubmissionHistory,
  resultSubmissionIdempotency,
  resultSubmissions,
  users,
} from "../../db/schema";
import { invalidatePublicReadCache } from "../../shared/coalesce";
import { AppError } from "../../shared/errors";
import { recordAuditEvent } from "../audit/service";
import {
  assertPartyVotesMatchContest,
  assertVoterStatisticRelationships,
  calculateTotals,
} from "./calculations";
import { coverageContainsPollingUnit } from "../elections/coverage";
import { getEvidenceGate } from "./evidence";
import {
  assertPuoActor,
  assertPuEligibleForContest,
  loadContestCoverageResolved,
  loadContestParticipatingParties,
  loadElectionCoverage,
  loadPollingUnitAncestry,
} from "./eligibility";

type SubmissionRow = typeof resultSubmissions.$inferSelect;

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function canonicalizeSubmitPayload(input: SubmitResultRequest): string {
  const votes = [...input.partyVotes].sort((a, b) => a.partyId.localeCompare(b.partyId));
  return JSON.stringify({
    electionId: input.electionId,
    contestId: input.contestId,
    voterStatistics: input.voterStatistics,
    partyVotes: votes,
  });
}

function generateSubmissionReference(now: Date): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
  return `RS-${y}${m}${d}-${rand}`;
}

async function loadPartyVoteDtos(
  database: D1Database,
  submissionId: string,
): Promise<ResultPartyVoteDto[]> {
  const rows = await createDb(database)
    .select({
      partyId: resultPartyVotes.partyId,
      votes: resultPartyVotes.votes,
      partyName: politicalParties.name,
      partyAcronym: politicalParties.acronym,
    })
    .from(resultPartyVotes)
    .innerJoin(politicalParties, eq(politicalParties.id, resultPartyVotes.partyId))
    .where(eq(resultPartyVotes.submissionId, submissionId))
    .orderBy(asc(politicalParties.acronym));
  return rows.map((r) => ({
    partyId: r.partyId,
    partyName: r.partyName,
    partyAcronym: r.partyAcronym,
    votes: r.votes,
  }));
}

function storedCoverageContainsPu(
  coverageLevel: string,
  items: Array<{ geo_type: string; geo_id: string }>,
  ancestry: {
    pollingUnitId: string;
    wardId: string;
    lgaId: string;
    stateId: string;
    regionId: string;
  },
): boolean {
  if (coverageLevel === "national") return true;
  if (items.length === 0) return false;
  const geoType = items[0]!.geo_type;
  if (geoType === "polling_unit") return items.some((i) => i.geo_id === ancestry.pollingUnitId);
  if (geoType === "ward") return items.some((i) => i.geo_id === ancestry.wardId);
  if (geoType === "lga") return items.some((i) => i.geo_id === ancestry.lgaId);
  if (geoType === "state") return items.some((i) => i.geo_id === ancestry.stateId);
  if (geoType === "region") return items.some((i) => i.geo_id === ancestry.regionId);
  return false;
}

async function toSubmissionDto(
  database: D1Database,
  row: SubmissionRow,
): Promise<ResultSubmissionDto> {
  const [meta, partyVotes, evidence] = await Promise.all([
    database
      .prepare(
        `SELECT
           e.name AS election_name,
           c.name AS contest_name,
           c.position AS contest_position,
           c.constituency AS constituency,
           pu.name AS pu_name,
           w.id AS ward_id,
           w.name AS ward_name,
           l.id AS lga_id,
           l.name AS lga_name,
           s.id AS state_id,
           s.name AS state_name,
           u.full_name AS officer_name,
           u.login_id AS officer_login_id
         FROM geo_polling_units pu
         INNER JOIN geo_wards w ON w.id = pu.ward_id
         INNER JOIN geo_lgas l ON l.id = w.lga_id
         INNER JOIN geo_states s ON s.id = l.state_id
         LEFT JOIN elections e ON e.id = ?
         LEFT JOIN election_contests c ON c.id = ?
         LEFT JOIN users u ON u.id = ?
         WHERE pu.id = ?
         LIMIT 1`,
      )
      .bind(row.electionId, row.contestId, row.submittedByUserId, row.pollingUnitId)
      .first<{
        election_name: string | null;
        contest_name: string | null;
        contest_position: string | null;
        constituency: string | null;
        pu_name: string;
        ward_id: string;
        ward_name: string;
        lga_id: string;
        lga_name: string;
        state_id: string;
        state_name: string;
        officer_name: string | null;
        officer_login_id: string | null;
      }>(),
    loadPartyVoteDtos(database, row.id),
    getEvidenceGate(database).assertRequiredEvidence({
      electionId: row.electionId,
      contestId: row.contestId,
      pollingUnitId: row.pollingUnitId,
      submissionId: row.id,
    }),
  ]);

  if (!meta) {
    throw new AppError(400, "VALIDATION_ERROR", "Assigned polling unit is invalid.");
  }

  return {
    id: row.id,
    submissionReference: row.submissionReference,
    status: row.status as ResultSubmissionDto["status"],
    electionId: row.electionId,
    electionName: meta.election_name ?? "",
    contestId: row.contestId,
    contestName: meta.contest_name ?? "",
    contestPosition: meta.contest_position ?? "",
    constituency: meta.constituency ?? null,
    pollingUnitId: row.pollingUnitId,
    pollingUnitName: meta.pu_name ?? "",
    stateId: meta.state_id,
    stateName: meta.state_name ?? "",
    lgaId: meta.lga_id,
    lgaName: meta.lga_name ?? "",
    wardId: meta.ward_id,
    wardName: meta.ward_name ?? "",
    submittedByUserId: row.submittedByUserId,
    submittedByName: meta.officer_name ?? "",
    submittedByLoginId: meta.officer_login_id ?? null,
    voterStatistics: {
      registeredVoters: row.registeredVoters,
      accreditedVoters: row.accreditedVoters,
      ballotPapersIssued: row.ballotPapersIssued,
      unusedBallotPapers: row.unusedBallotPapers,
      spoiltBallotPapers: row.spoiltBallotPapers,
      rejectedBallots: row.rejectedBallots,
    },
    partyVotes,
    totalValidVotes: row.totalValidVotes,
    totalVotesCast: row.totalVotesCast,
    version: row.version,
    submittedAt: row.submittedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    evidenceRequired: evidence.evidenceRequired,
    evidenceVerified: evidence.evidenceVerified,
    evidenceStatus: (row.evidenceStatus === "COMPLETE" ? "COMPLETE" : "PENDING") as
      | "PENDING"
      | "COMPLETE",
    evidenceCompletedAt: row.evidenceCompletedAt ?? null,
  };
}

function snapshotFromDto(dto: ResultSubmissionDto): Record<string, unknown> {
  return {
    status: dto.status,
    voterStatistics: dto.voterStatistics,
    partyVotes: dto.partyVotes.map((p) => ({ partyId: p.partyId, votes: p.votes })),
    totalValidVotes: dto.totalValidVotes,
    totalVotesCast: dto.totalVotesCast,
    version: dto.version,
  };
}

async function findActiveSubmission(
  database: D1Database,
  electionId: string,
  contestId: string,
  pollingUnitId: string,
): Promise<SubmissionRow | null> {
  const rows = await createDb(database)
    .select()
    .from(resultSubmissions)
    .where(
      and(
        eq(resultSubmissions.electionId, electionId),
        eq(resultSubmissions.contestId, contestId),
        eq(resultSubmissions.pollingUnitId, pollingUnitId),
        ne(resultSubmissions.status, "DELETED"),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function listEligibleElections(
  database: D1Database,
  actor: AuthUser,
): Promise<{ items: EligibleElectionDto[] }> {
  const { pollingUnitId } = assertPuoActor(actor);
  const ancestry = await loadPollingUnitAncestry(database, pollingUnitId);
  const open = await createDb(database)
    .select()
    .from(elections)
    .where(eq(elections.status, "OPEN"))
    .orderBy(desc(elections.electionDate));

  const items: EligibleElectionDto[] = [];
  for (const election of open) {
    const { resolved: electionResolved } = await loadElectionCoverage(database, election.id);
    if (!coverageContainsPollingUnit(electionResolved, ancestry)) continue;

    const contests = await createDb(database)
      .select()
      .from(electionContests)
      .where(eq(electionContests.electionId, election.id));
    let eligibleContestCount = 0;
    for (const contest of contests) {
      const contestResolved = await loadContestCoverageResolved(
        database,
        contest.id,
        electionResolved,
      );
      if (!coverageContainsPollingUnit(contestResolved, ancestry)) continue;
      try {
        await loadContestParticipatingParties(database, contest.id);
        eligibleContestCount += 1;
      } catch (error) {
        if (error instanceof AppError && error.code === "RESULT_VALIDATION_ERROR") {
          continue;
        }
        throw error;
      }
    }
    if (eligibleContestCount > 0) {
      items.push({
        id: election.id,
        name: election.name,
        electionType: election.electionType as EligibleElectionDto["electionType"],
        electionDate: election.electionDate,
        year: election.year,
        status: "OPEN",
        eligibleContestCount,
      });
    }
  }
  return { items };
}

export async function listEligibleContests(
  database: D1Database,
  actor: AuthUser,
  electionId: string,
): Promise<{ items: EligibleContestDto[] }> {
  const { pollingUnitId } = assertPuoActor(actor);
  const electionRows = await createDb(database)
    .select()
    .from(elections)
    .where(eq(elections.id, electionId))
    .limit(1);
  if (!electionRows[0]) throw new AppError(404, "NOT_FOUND", "Election not found.");
  if (electionRows[0].status !== "OPEN") {
    throw new AppError(409, "ELECTION_NOT_OPEN", "Election is not open for submissions.");
  }

  const ancestry = await loadPollingUnitAncestry(database, pollingUnitId);
  const { resolved: electionResolved } = await loadElectionCoverage(database, electionId);
  if (!coverageContainsPollingUnit(electionResolved, ancestry)) {
    return { items: [] };
  }

  const contests = await createDb(database)
    .select()
    .from(electionContests)
    .where(eq(electionContests.electionId, electionId))
    .orderBy(asc(electionContests.sortOrder), asc(electionContests.name));

  const items: EligibleContestDto[] = [];
  for (const contest of contests) {
    const contestResolved = await loadContestCoverageResolved(
      database,
      contest.id,
      electionResolved,
    );
    if (!coverageContainsPollingUnit(contestResolved, ancestry)) continue;

    let parties: Awaited<ReturnType<typeof loadContestParticipatingParties>>;
    try {
      parties = await loadContestParticipatingParties(database, contest.id);
    } catch (error) {
      // Contest without participating parties is not submittable — skip, do not fail the list.
      if (error instanceof AppError && error.code === "RESULT_VALIDATION_ERROR") {
        continue;
      }
      throw error;
    }
    const existing = await findActiveSubmission(
      database,
      electionId,
      contest.id,
      pollingUnitId,
    );
    items.push({
      id: contest.id,
      electionId,
      name: contest.name,
      position: contest.position,
      scopeLevel: contest.scopeLevel as EligibleContestDto["scopeLevel"],
      constituency: contest.constituency,
      parties,
      alreadySubmitted: Boolean(existing),
      existingSubmissionId: existing?.id ?? null,
    });
  }
  return { items };
}

export async function getSubmissionContext(
  database: D1Database,
  actor: AuthUser,
  electionId: string,
  contestId: string,
): Promise<ResultSubmissionContext> {
  const { pollingUnitId } = assertPuoActor(actor);
  const { election, contest, ancestry } = await assertPuEligibleForContest(
    database,
    electionId,
    contestId,
    pollingUnitId,
  );
  const parties = await loadContestParticipatingParties(database, contestId);
  const existing = await findActiveSubmission(database, electionId, contestId, pollingUnitId);
  const db = createDb(database);
  const [pu] = await db
    .select()
    .from(geoPollingUnits)
    .where(eq(geoPollingUnits.id, pollingUnitId))
    .limit(1);
  const [state] = await db
    .select()
    .from(geoStates)
    .where(eq(geoStates.id, ancestry.stateId))
    .limit(1);
  const [lga] = await db
    .select()
    .from(geoLgas)
    .where(eq(geoLgas.id, ancestry.lgaId))
    .limit(1);
  const [ward] = await db
    .select()
    .from(geoWards)
    .where(eq(geoWards.id, ancestry.wardId))
    .limit(1);

  const evidence = await getEvidenceGate(database).assertRequiredEvidence({
    electionId,
    contestId,
    pollingUnitId,
    submissionId: existing?.id,
  });

  return {
    election: {
      id: election.id,
      name: election.name,
      electionType: election.electionType as EligibleElectionDto["electionType"],
      electionDate: election.electionDate,
      year: election.year,
      status: "OPEN",
      eligibleContestCount: 1,
      description: election.description,
      coverageLevel: election.coverageLevel as ResultSubmissionContext["election"]["coverageLevel"],
    },
    contest: {
      id: contest.id,
      electionId,
      name: contest.name,
      position: contest.position,
      scopeLevel: contest.scopeLevel as EligibleContestDto["scopeLevel"],
      constituency: contest.constituency,
      parties,
      alreadySubmitted: Boolean(existing),
      existingSubmissionId: existing?.id ?? null,
    },
    pollingUnit: {
      id: pollingUnitId,
      name: pu?.name ?? "",
      code: pu?.code ?? "",
      stateId: ancestry.stateId,
      stateName: state?.name ?? "",
      lgaId: ancestry.lgaId,
      lgaName: lga?.name ?? "",
      wardId: ancestry.wardId,
      wardName: ward?.name ?? "",
    },
    parties,
    existingSubmission: existing ? await toSubmissionDto(database, existing) : null,
    evidenceRequired: evidence.evidenceRequired,
    evidenceVerified: evidence.evidenceVerified,
  };
}

function validateResultPayload(
  configuredPartyIds: string[],
  stats: ResultVoterStatistics,
  partyVotes: ResultPartyVoteInput[],
) {
  assertVoterStatisticRelationships(stats);
  assertPartyVotesMatchContest(configuredPartyIds, partyVotes);
  return calculateTotals(partyVotes, stats.rejectedBallots);
}

export async function submitResult(
  database: D1Database,
  actor: AuthUser,
  input: SubmitResultRequest,
): Promise<ResultSubmissionDto> {
  const { pollingUnitId } = assertPuoActor(actor);
  const requestHash = await sha256Hex(canonicalizeSubmitPayload(input));

  // Single D1 read batch for idempotency, eligibility, geography, participating parties, and duplicate check.
  const [
    idemRes,
    electionRes,
    contestRes,
    geoRes,
    electionCovRes,
    contestCovRes,
    partiesRes,
    activeSubRes,
  ] = await database.batch([
    database
      .prepare(
        `SELECT request_hash, submission_id
         FROM result_submission_idempotency
         WHERE actor_user_id = ? AND idempotency_key = ?
         LIMIT 1`,
      )
      .bind(actor.id, input.idempotencyKey),
    database
      .prepare(`SELECT id, name, status, coverage_level FROM elections WHERE id = ? LIMIT 1`)
      .bind(input.electionId),
    database
      .prepare(
        `SELECT id, name, position, constituency
         FROM election_contests
         WHERE id = ? AND election_id = ?
         LIMIT 1`,
      )
      .bind(input.contestId, input.electionId),
    database
      .prepare(
        `SELECT pu.id AS pu_id, pu.name AS pu_name,
                w.id AS ward_id, w.name AS ward_name,
                l.id AS lga_id, l.name AS lga_name,
                s.id AS state_id, s.name AS state_name, s.region_id AS region_id
         FROM geo_polling_units pu
         INNER JOIN geo_wards w ON w.id = pu.ward_id
         INNER JOIN geo_lgas l ON l.id = w.lga_id
         INNER JOIN geo_states s ON s.id = l.state_id
         WHERE pu.id = ?
         LIMIT 1`,
      )
      .bind(pollingUnitId),
    database
      .prepare(`SELECT geo_type, geo_id FROM election_coverage_items WHERE election_id = ?`)
      .bind(input.electionId),
    database
      .prepare(`SELECT geo_type, geo_id FROM contest_coverage_items WHERE contest_id = ?`)
      .bind(input.contestId),
    database
      .prepare(
        `SELECT p.id AS id, p.name AS name, p.acronym AS acronym
         FROM contest_parties cp
         INNER JOIN political_parties p ON p.id = cp.party_id
         WHERE cp.contest_id = ?
         ORDER BY p.acronym ASC`,
      )
      .bind(input.contestId),
    database
      .prepare(
        `SELECT id, submission_reference
         FROM result_submissions
         WHERE election_id = ? AND contest_id = ? AND polling_unit_id = ? AND status != 'DELETED'
         LIMIT 1`,
      )
      .bind(input.electionId, input.contestId, pollingUnitId),
  ]);

  const existingIdem = (idemRes?.results?.[0] ?? null) as {
    request_hash: string;
    submission_id: string;
  } | null;
  if (existingIdem) {
    if (existingIdem.request_hash !== requestHash) {
      throw new AppError(
        409,
        "IDEMPOTENCY_KEY_REUSED",
        "This idempotency key was already used with a different payload.",
      );
    }
    const row = await createDb(database)
      .select()
      .from(resultSubmissions)
      .where(eq(resultSubmissions.id, existingIdem.submission_id))
      .limit(1);
    if (!row[0]) {
      throw new AppError(500, "WRITE_FAILED", "Idempotent submission record is missing.");
    }
    return toSubmissionDto(database, row[0]);
  }

  const election = (electionRes?.results?.[0] ?? null) as {
    id: string;
    name: string;
    status: string;
    coverage_level: string;
  } | null;
  if (!election) throw new AppError(404, "NOT_FOUND", "Election not found.");
  if (election.status !== "OPEN") {
    throw new AppError(
      409,
      "ELECTION_NOT_OPEN",
      `Results can only be submitted while the election is OPEN (current status: ${election.status}).`,
    );
  }

  const contest = (contestRes?.results?.[0] ?? null) as {
    id: string;
    name: string;
    position: string;
    constituency: string | null;
  } | null;
  if (!contest) {
    throw new AppError(404, "NOT_FOUND", "Contest not found for this election.");
  }

  const geo = (geoRes?.results?.[0] ?? null) as {
    pu_id: string;
    pu_name: string;
    ward_id: string;
    ward_name: string;
    lga_id: string;
    lga_name: string;
    state_id: string;
    state_name: string;
    region_id: string;
  } | null;
  if (!geo) {
    throw new AppError(400, "VALIDATION_ERROR", "Assigned polling unit is invalid.");
  }

  const ancestry = {
    pollingUnitId: geo.pu_id,
    wardId: geo.ward_id,
    lgaId: geo.lga_id,
    stateId: geo.state_id,
    regionId: geo.region_id,
  };

  const electionCovItems = (electionCovRes?.results ?? []) as Array<{
    geo_type: string;
    geo_id: string;
  }>;
  if (!storedCoverageContainsPu(election.coverage_level, electionCovItems, ancestry)) {
    throw new AppError(403, "FORBIDDEN", "This polling unit is outside the election coverage.");
  }

  const contestCovItems = (contestCovRes?.results ?? []) as Array<{
    geo_type: string;
    geo_id: string;
  }>;
  if (
    contestCovItems.length > 0 &&
    !storedCoverageContainsPu("narrowed", contestCovItems, ancestry)
  ) {
    throw new AppError(403, "FORBIDDEN", "This polling unit is outside the contest coverage.");
  }

  const parties = (partiesRes?.results ?? []) as Array<{
    id: string;
    name: string;
    acronym: string;
  }>;
  if (parties.length === 0) {
    throw new AppError(
      400,
      "RESULT_VALIDATION_ERROR",
      "This contest has no participating parties configured.",
    );
  }

  const totals = validateResultPayload(
    parties.map((p) => p.id),
    input.voterStatistics,
    input.partyVotes,
  );

  const duplicate = (activeSubRes?.results?.[0] ?? null) as {
    id: string;
    submission_reference: string;
  } | null;
  if (duplicate) {
    await recordAuditEvent(database, {
      actorUserId: actor.id,
      action: "result.submission_conflict",
      resourceType: "result_submission",
      resourceId: duplicate.id,
      outcome: "failure",
      detail: {
        electionId: input.electionId,
        contestId: input.contestId,
        pollingUnitId,
        existingReference: duplicate.submission_reference,
      },
    });
    throw new AppError(
      409,
      "RESULT_ALREADY_SUBMITTED",
      "A result for this election, contest and polling unit already exists.",
      [
        {
          field: "contestId",
          message: `Existing submission reference: ${duplicate.submission_reference}`,
        },
      ],
    );
  }

  // Result may be received before evidence; evidenceVerified stays false until Phase 7 verify.
  const evidence = await getEvidenceGate(database).assertRequiredEvidence({
    electionId: input.electionId,
    contestId: input.contestId,
    pollingUnitId,
  });

  const nowDate = new Date();
  const now = nowDate.toISOString();
  const submissionId = crypto.randomUUID();
  const reference = generateSubmissionReference(nowDate);
  const stats = input.voterStatistics;
  const auditDetailJson = JSON.stringify({
    submissionReference: reference,
    electionId: input.electionId,
    contestId: input.contestId,
    pollingUnitId,
    totalValidVotes: totals.totalValidVotes,
    totalVotesCast: totals.totalVotesCast,
    evidenceRequired: evidence.evidenceRequired,
    evidenceVerified: evidence.evidenceVerified,
  });

  // Single atomic D1 write batch: submission + party votes + history + idempotency + audit + notification.
  const statements = [
    database
      .prepare(
        `INSERT INTO result_submissions (
           id, election_id, contest_id, polling_unit_id, submitted_by_user_id, submission_reference,
           status, registered_voters, accredited_voters, ballot_papers_issued, unused_ballot_papers,
           spoilt_ballot_papers, rejected_ballots, total_valid_votes, total_votes_cast, version,
           submitted_at, created_at, updated_at, evidence_status, evidence_completed_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'PENDING', NULL)`,
      )
      .bind(
        submissionId,
        input.electionId,
        input.contestId,
        pollingUnitId,
        actor.id,
        reference,
        stats.registeredVoters,
        stats.accreditedVoters,
        stats.ballotPapersIssued,
        stats.unusedBallotPapers,
        stats.spoiltBallotPapers,
        stats.rejectedBallots,
        totals.totalValidVotes,
        totals.totalVotesCast,
        now,
        now,
        now,
      ),
    ...input.partyVotes.map((row) =>
      database
        .prepare(
          `INSERT INTO result_party_votes (id, submission_id, party_id, votes, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), submissionId, row.partyId, row.votes, now),
    ),
    database
      .prepare(
        `INSERT INTO result_submission_history (
           id, submission_id, operation, actor_user_id, reason, previous_snapshot_json,
           next_snapshot_json, created_at
         ) VALUES (?, ?, 'SUBMITTED', ?, NULL, NULL, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        actor.id,
        JSON.stringify({
          status: "SUBMITTED",
          voterStatistics: stats,
          partyVotes: input.partyVotes,
          totalValidVotes: totals.totalValidVotes,
          totalVotesCast: totals.totalVotesCast,
          version: 1,
        }),
        now,
      ),
    database
      .prepare(
        `INSERT INTO result_submission_idempotency (
           id, actor_user_id, idempotency_key, request_hash, submission_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        actor.id,
        input.idempotencyKey,
        requestHash,
        submissionId,
        now,
      ),
    database
      .prepare(
        `INSERT INTO audit_events (
           id, actor_user_id, action, resource_type, resource_id, scope_json, outcome, detail_json, created_at
         ) VALUES (?, ?, 'result.submitted', 'result_submission', ?, NULL, 'success', ?, ?)`,
      )
      .bind(crypto.randomUUID(), actor.id, submissionId, auditDetailJson, now),
    database
      .prepare(
        `INSERT INTO notifications (
           id, user_id, type, title, body, entity_type, entity_id, read_at, created_at
         ) VALUES (?, ?, 'result.submitted', 'Result submission confirmed', ?, 'result_submission', ?, NULL, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        actor.id,
        `Submission ${reference} was accepted by the server.`,
        submissionId,
        now,
      ),
  ];

  try {
    await database.batch(statements);
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (message.includes("unique") || message.includes("constraint")) {
      // Check if we raced against an identical idempotency key first.
      const racedIdem = await createDb(database)
        .select()
        .from(resultSubmissionIdempotency)
        .where(
          and(
            eq(resultSubmissionIdempotency.actorUserId, actor.id),
            eq(resultSubmissionIdempotency.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (racedIdem[0]) {
        if (racedIdem[0].requestHash !== requestHash) {
          throw new AppError(
            409,
            "IDEMPOTENCY_KEY_REUSED",
            "This idempotency key was already used with a different payload.",
          );
        }
        const existingRow = await createDb(database)
          .select()
          .from(resultSubmissions)
          .where(eq(resultSubmissions.id, racedIdem[0].submissionId))
          .limit(1);
        if (existingRow[0]) {
          return toSubmissionDto(database, existingRow[0]);
        }
      }

      const raced = await findActiveSubmission(
        database,
        input.electionId,
        input.contestId,
        pollingUnitId,
      );
      await recordAuditEvent(database, {
        actorUserId: actor.id,
        action: "result.submission_conflict",
        resourceType: "result_submission",
        resourceId: raced?.id ?? null,
        outcome: "failure",
        detail: { electionId: input.electionId, contestId: input.contestId, pollingUnitId },
      });
      throw new AppError(
        409,
        "RESULT_ALREADY_SUBMITTED",
        "A result for this election, contest and polling unit already exists.",
      );
    }
    throw new AppError(
      500,
      "WRITE_FAILED",
      "Result submission could not be persisted atomically.",
    );
  }

  invalidatePublicReadCache(input.electionId, input.contestId);

  const votesByPartyId = new Map(input.partyVotes.map((row) => [row.partyId, row.votes]));
  const partyVotes: ResultPartyVoteDto[] = parties.map((p) => ({
    partyId: p.id,
    partyName: p.name,
    partyAcronym: p.acronym,
    votes: votesByPartyId.get(p.id) ?? 0,
  }));

  return {
    id: submissionId,
    submissionReference: reference,
    status: "SUBMITTED",
    electionId: input.electionId,
    electionName: election.name,
    contestId: input.contestId,
    contestName: contest.name,
    contestPosition: contest.position,
    constituency: contest.constituency ?? null,
    pollingUnitId,
    pollingUnitName: geo.pu_name,
    stateId: geo.state_id,
    stateName: geo.state_name,
    lgaId: geo.lga_id,
    lgaName: geo.lga_name,
    wardId: geo.ward_id,
    wardName: geo.ward_name,
    submittedByUserId: actor.id,
    submittedByName: actor.fullName,
    submittedByLoginId: actor.loginId ?? null,
    voterStatistics: {
      registeredVoters: stats.registeredVoters,
      accreditedVoters: stats.accreditedVoters,
      ballotPapersIssued: stats.ballotPapersIssued,
      unusedBallotPapers: stats.unusedBallotPapers,
      spoiltBallotPapers: stats.spoiltBallotPapers,
      rejectedBallots: stats.rejectedBallots,
    },
    partyVotes,
    totalValidVotes: totals.totalValidVotes,
    totalVotesCast: totals.totalVotesCast,
    version: 1,
    submittedAt: now,
    createdAt: now,
    updatedAt: now,
    evidenceRequired: evidence.evidenceRequired,
    evidenceVerified: evidence.evidenceVerified,
    evidenceStatus: "PENDING",
    evidenceCompletedAt: null,
  };
}

export async function listMySubmissions(
  database: D1Database,
  actor: AuthUser,
  query: {
    electionId?: string;
    contestId?: string;
    status?: "SUBMITTED" | "CORRECTED" | "DELETED" | "all";
    from?: string;
    to?: string;
    page: number;
    pageSize: number;
  },
): Promise<ResultSubmissionList> {
  const { pollingUnitId } = assertPuoActor(actor);
  const filters = [
    eq(resultSubmissions.submittedByUserId, actor.id),
    eq(resultSubmissions.pollingUnitId, pollingUnitId),
  ];
  if (query.electionId) filters.push(eq(resultSubmissions.electionId, query.electionId));
  if (query.contestId) filters.push(eq(resultSubmissions.contestId, query.contestId));
  if (query.status && query.status !== "all") {
    filters.push(eq(resultSubmissions.status, query.status));
  }
  if (query.from) filters.push(gte(resultSubmissions.submittedAt, query.from));
  if (query.to) filters.push(lte(resultSubmissions.submittedAt, query.to));

  const where = and(...filters);
  const db = createDb(database);
  const totalRow = await db
    .select({ value: count() })
    .from(resultSubmissions)
    .where(where);
  const total = totalRow[0]?.value ?? 0;
  const rows = await db
    .select()
    .from(resultSubmissions)
    .where(where)
    .orderBy(desc(resultSubmissions.submittedAt))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);

  return {
    total,
    page: query.page,
    pageSize: query.pageSize,
    items: await Promise.all(rows.map((row) => toSubmissionDto(database, row))),
  };
}

export async function getSubmission(
  database: D1Database,
  actor: AuthUser,
  submissionId: string,
): Promise<ResultSubmissionDto> {
  const rows = await createDb(database)
    .select()
    .from(resultSubmissions)
    .where(eq(resultSubmissions.id, submissionId))
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError(404, "NOT_FOUND", "Submission not found.");

  const isSuper = actor.roles.includes("SUPER_ADMIN");
  const isFieldAdmin =
    actor.roles.includes("STATE_ADMIN") ||
    actor.roles.includes("LGA_ADMIN") ||
    actor.roles.includes("WARD_SUPERVISOR");

  if (isSuper) {
    return toSubmissionDto(database, row);
  }
  if (isFieldAdmin) {
    const { assertPuInActorScope } = await import("../../shared/jurisdiction-scope");
    await assertPuInActorScope(database, actor, row.pollingUnitId);
    return toSubmissionDto(database, row);
  }

  const { pollingUnitId } = assertPuoActor(actor);
  if (row.submittedByUserId !== actor.id || row.pollingUnitId !== pollingUnitId) {
    throw new AppError(403, "FORBIDDEN", "You cannot access this submission.");
  }
  return toSubmissionDto(database, row);
}

export async function correctSubmission(
  database: D1Database,
  actor: AuthUser,
  submissionId: string,
  input: CorrectResultRequest,
): Promise<ResultSubmissionDto> {
  if (!actor.roles.includes("SUPER_ADMIN")) {
    throw new AppError(403, "FORBIDDEN", "Only Super Admin can correct submissions.");
  }
  const rows = await createDb(database)
    .select()
    .from(resultSubmissions)
    .where(eq(resultSubmissions.id, submissionId))
    .limit(1);
  const existing = rows[0];
  if (!existing) throw new AppError(404, "NOT_FOUND", "Submission not found.");
  if (existing.status === "DELETED") {
    throw new AppError(409, "CONFLICT", "Cannot correct a deleted submission.");
  }

  const parties = await loadContestParticipatingParties(database, existing.contestId);
  const totals = validateResultPayload(
    parties.map((p) => p.id),
    input.voterStatistics,
    input.partyVotes,
  );
  const previous = await toSubmissionDto(database, existing);
  const now = new Date().toISOString();
  const nextVersion = existing.version + 1;

  const statements = [
    database
      .prepare(
        `UPDATE result_submissions SET
           status = 'CORRECTED',
           registered_voters = ?, accredited_voters = ?, ballot_papers_issued = ?,
           unused_ballot_papers = ?, spoilt_ballot_papers = ?, rejected_ballots = ?,
           total_valid_votes = ?, total_votes_cast = ?, version = ?, updated_at = ?
         WHERE id = ? AND status IN ('SUBMITTED', 'CORRECTED')`,
      )
      .bind(
        input.voterStatistics.registeredVoters,
        input.voterStatistics.accreditedVoters,
        input.voterStatistics.ballotPapersIssued,
        input.voterStatistics.unusedBallotPapers,
        input.voterStatistics.spoiltBallotPapers,
        input.voterStatistics.rejectedBallots,
        totals.totalValidVotes,
        totals.totalVotesCast,
        nextVersion,
        now,
        submissionId,
      ),
    database
      .prepare(`DELETE FROM result_party_votes WHERE submission_id = ?`)
      .bind(submissionId),
    ...input.partyVotes.map((row) =>
      database
        .prepare(
          `INSERT INTO result_party_votes (id, submission_id, party_id, votes, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), submissionId, row.partyId, row.votes, now),
    ),
    database
      .prepare(
        `INSERT INTO result_submission_history (
           id, submission_id, operation, actor_user_id, reason, previous_snapshot_json,
           next_snapshot_json, created_at
         ) VALUES (?, ?, 'CORRECTED', ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        actor.id,
        input.reason,
        JSON.stringify(snapshotFromDto(previous)),
        JSON.stringify({
          status: "CORRECTED",
          voterStatistics: input.voterStatistics,
          partyVotes: input.partyVotes,
          totalValidVotes: totals.totalValidVotes,
          totalVotesCast: totals.totalVotesCast,
          version: nextVersion,
        }),
        now,
      ),
  ];

  const result = await database.batch(statements);
  const updated = result[0];
  if ((updated?.meta?.changes ?? 0) === 0) {
    throw new AppError(409, "CONFLICT", "Submission could not be corrected.");
  }

  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "result.corrected",
    resourceType: "result_submission",
    resourceId: submissionId,
    outcome: "success",
    detail: { reason: input.reason, version: nextVersion },
  });

  invalidatePublicReadCache(existing.electionId, existing.contestId);
  const next = await createDb(database)
    .select()
    .from(resultSubmissions)
    .where(eq(resultSubmissions.id, submissionId))
    .limit(1);
  return toSubmissionDto(database, next[0]!);
}

export async function deleteSubmission(
  database: D1Database,
  actor: AuthUser,
  submissionId: string,
  reason: string,
): Promise<ResultSubmissionDto> {
  if (!actor.roles.includes("SUPER_ADMIN")) {
    throw new AppError(403, "FORBIDDEN", "Only Super Admin can delete submissions.");
  }
  const rows = await createDb(database)
    .select()
    .from(resultSubmissions)
    .where(eq(resultSubmissions.id, submissionId))
    .limit(1);
  const existing = rows[0];
  if (!existing) throw new AppError(404, "NOT_FOUND", "Submission not found.");
  if (existing.status === "DELETED") {
    return toSubmissionDto(database, existing);
  }

  const previous = await toSubmissionDto(database, existing);
  const now = new Date().toISOString();
  await database.batch([
    database
      .prepare(
        `UPDATE result_submissions
         SET status = 'DELETED', updated_at = ?, version = version + 1
         WHERE id = ? AND status IN ('SUBMITTED', 'CORRECTED')`,
      )
      .bind(now, submissionId),
    database
      .prepare(
        `INSERT INTO result_submission_history (
           id, submission_id, operation, actor_user_id, reason, previous_snapshot_json,
           next_snapshot_json, created_at
         ) VALUES (?, ?, 'DELETED', ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        actor.id,
        reason,
        JSON.stringify(snapshotFromDto(previous)),
        JSON.stringify({ status: "DELETED", version: existing.version + 1 }),
        now,
      ),
  ]);

  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "result.deleted",
    resourceType: "result_submission",
    resourceId: submissionId,
    outcome: "success",
    detail: { reason },
  });

  invalidatePublicReadCache(existing.electionId, existing.contestId);
  const next = await createDb(database)
    .select()
    .from(resultSubmissions)
    .where(eq(resultSubmissions.id, submissionId))
    .limit(1);
  return toSubmissionDto(database, next[0]!);
}

/** Administrator browse across polling units — server-side filters, pagination, jurisdiction clamp. */
export async function listAdminSubmissions(
  database: D1Database,
  actor: AuthUser,
  query: {
    electionId?: string;
    contestId?: string;
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    pollingUnitId?: string;
    status?: "SUBMITTED" | "CORRECTED" | "DELETED" | "all";
    search?: string;
    from?: string;
    to?: string;
    page: number;
    pageSize: number;
  },
): Promise<ResultSubmissionList> {
  const { clampGeoFilterToActor } = await import("../../shared/jurisdiction-scope");
  const scoped = clampGeoFilterToActor(actor, {
    stateId: query.stateId,
    lgaId: query.lgaId,
    wardId: query.wardId,
    pollingUnitId: query.pollingUnitId,
  });

  const where: string[] = ["1 = 1"];
  const binds: unknown[] = [];

  if (query.electionId) {
    where.push("rs.election_id = ?");
    binds.push(query.electionId);
  }
  if (query.contestId) {
    where.push("rs.contest_id = ?");
    binds.push(query.contestId);
  }
  if (scoped.pollingUnitId) {
    where.push("rs.polling_unit_id = ?");
    binds.push(scoped.pollingUnitId);
  }
  if (scoped.wardId) {
    where.push("pu.ward_id = ?");
    binds.push(scoped.wardId);
  }
  if (scoped.lgaId) {
    where.push("w.lga_id = ?");
    binds.push(scoped.lgaId);
  }
  if (scoped.stateId) {
    where.push("l.state_id = ?");
    binds.push(scoped.stateId);
  }
  if (query.status && query.status !== "all") {
    where.push("rs.status = ?");
    binds.push(query.status);
  }
  if (query.from) {
    where.push("rs.submitted_at >= ?");
    binds.push(query.from);
  }
  if (query.to) {
    where.push("rs.submitted_at <= ?");
    binds.push(query.to);
  }
  if (query.search?.trim()) {
    where.push(
      "(rs.submission_reference LIKE ? OR pu.name LIKE ? OR pu.code LIKE ? OR u.full_name LIKE ?)",
    );
    const like = `%${query.search.trim()}%`;
    binds.push(like, like, like, like);
  }

  const whereSql = where.join(" AND ");
  const fromSql = `
    FROM result_submissions rs
    JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
    JOIN geo_wards w ON w.id = pu.ward_id
    JOIN geo_lgas l ON l.id = w.lga_id
    JOIN users u ON u.id = rs.submitted_by_user_id
  `;

  const countRow = await database
    .prepare(`SELECT COUNT(*) AS c ${fromSql} WHERE ${whereSql}`)
    .bind(...binds)
    .first<{ c: number }>();
  const total = Number(countRow?.c ?? 0);
  const offset = (query.page - 1) * query.pageSize;
  const idRows = await database
    .prepare(
      `SELECT rs.id AS id ${fromSql} WHERE ${whereSql}
       ORDER BY rs.submitted_at DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...binds, query.pageSize, offset)
    .all<{ id: string }>();

  const items = await Promise.all(
    (idRows.results ?? []).map(async (row) => getSubmission(database, actor, row.id)),
  );

  return {
    total,
    page: query.page,
    pageSize: query.pageSize,
    items,
  };
}

export async function listSubmissionHistory(
  database: D1Database,
  actor: AuthUser,
  submissionId: string,
) {
  if (!actor.roles.includes("SUPER_ADMIN")) {
    throw new AppError(403, "FORBIDDEN", "Only Super Admin can view correction history.");
  }
  await getSubmission(database, actor, submissionId);
  const rows = await createDb(database)
    .select()
    .from(resultSubmissionHistory)
    .where(eq(resultSubmissionHistory.submissionId, submissionId))
    .orderBy(desc(resultSubmissionHistory.createdAt));

  return {
    submissionId,
    items: rows.map((row) => ({
      id: row.id,
      operation: row.operation,
      actorUserId: row.actorUserId,
      reason: row.reason,
      previousSnapshotJson: row.previousSnapshotJson,
      nextSnapshotJson: row.nextSnapshotJson,
      createdAt: row.createdAt,
    })),
  };
}
