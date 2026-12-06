import type { ResultPartyVoteInput, ResultVoterStatistics } from "@election/api-contracts";
import { AppError } from "../../shared/errors";

export type CalculatedTotals = {
  totalValidVotes: number;
  totalVotesCast: number;
};

/**
 * Server-side totals. Client-supplied totals are ignored.
 * totalValidVotes = sum(party votes)
 * totalVotesCast = totalValidVotes + rejectedBallots
 */
export function calculateTotals(
  partyVotes: ResultPartyVoteInput[],
  rejectedBallots: number,
): CalculatedTotals {
  const totalValidVotes = partyVotes.reduce((sum, row) => sum + row.votes, 0);
  return {
    totalValidVotes,
    totalVotesCast: totalValidVotes + rejectedBallots,
  };
}

/**
 * Hard validation of EC8A-inspired relationships.
 * Does not invent "issued = unused + spoilt + valid + rejected" equality —
 * mobile treats that as a soft warning only; official procedure is not forced here.
 */
export function assertVoterStatisticRelationships(stats: ResultVoterStatistics): void {
  const details: Array<{ field: string; message: string }> = [];

  if (stats.accreditedVoters > stats.registeredVoters) {
    details.push({
      field: "accreditedVoters",
      message: "Accredited voters cannot exceed registered voters.",
    });
  }
  if (stats.unusedBallotPapers > stats.ballotPapersIssued) {
    details.push({
      field: "unusedBallotPapers",
      message: "Unused ballot papers cannot exceed ballot papers issued.",
    });
  }
  if (stats.spoiltBallotPapers > stats.ballotPapersIssued) {
    details.push({
      field: "spoiltBallotPapers",
      message: "Spoilt ballot papers cannot exceed ballot papers issued.",
    });
  }
  if (stats.rejectedBallots > stats.ballotPapersIssued) {
    details.push({
      field: "rejectedBallots",
      message: "Rejected ballots cannot exceed ballot papers issued.",
    });
  }
  if (stats.ballotPapersIssued > stats.registeredVoters) {
    details.push({
      field: "ballotPapersIssued",
      message: "Ballot papers issued cannot exceed registered voters.",
    });
  }

  if (details.length > 0) {
    throw new AppError(
      400,
      "RESULT_VALIDATION_ERROR",
      "Voter statistics failed validation.",
      details.map((d) => ({ field: d.field, message: d.message })),
    );
  }
}

export function assertPartyVotesMatchContest(
  configuredPartyIds: string[],
  partyVotes: ResultPartyVoteInput[],
): void {
  const configured = new Set(configuredPartyIds);
  const seen = new Set<string>();

  for (const row of partyVotes) {
    if (!configured.has(row.partyId)) {
      throw new AppError(
        400,
        "RESULT_VALIDATION_ERROR",
        "One or more party IDs are not assigned to this contest.",
        [{ field: "partyVotes", message: `Unassigned party: ${row.partyId}` }],
      );
    }
    if (seen.has(row.partyId)) {
      throw new AppError(
        400,
        "RESULT_VALIDATION_ERROR",
        "Duplicate party vote entries are not allowed.",
        [{ field: "partyVotes", message: `Duplicate party: ${row.partyId}` }],
      );
    }
    seen.add(row.partyId);
  }

  const missing = configuredPartyIds.filter((id) => !seen.has(id));
  if (missing.length > 0) {
    throw new AppError(
      400,
      "RESULT_VALIDATION_ERROR",
      "Every participating party must have an explicit vote total (including zero).",
      missing.map((id) => ({
        field: "partyVotes",
        message: `Missing party vote for ${id}`,
      })),
    );
  }
}
