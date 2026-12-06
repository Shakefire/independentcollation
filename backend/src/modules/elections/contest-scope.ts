import type { ContestScopeLevel, CoverageLevel } from "@election/api-contracts";
import { AppError } from "../../shared/errors";

/**
 * Explicit position → allowed scope_level mapping (Phase 4 superseding spec).
 * Matching is case-insensitive against normalized position text.
 */
const POSITION_SCOPE_RULES: Array<{
  match: RegExp;
  allowed: ContestScopeLevel[];
  label: string;
}> = [
  { match: /^president$/i, allowed: ["national"], label: "President" },
  { match: /^governor$/i, allowed: ["state"], label: "Governor" },
  { match: /^senator$/i, allowed: ["constituency_label"], label: "Senator" },
  {
    match: /^(house of representatives|representative|hor)$/i,
    allowed: ["constituency_label"],
    label: "House of Representatives",
  },
  {
    match: /^(state house of assembly|state assembly|assembly member)$/i,
    allowed: ["constituency_label"],
    label: "State House of Assembly",
  },
  {
    match: /^(area council chair(person)?|area council chairman)$/i,
    allowed: ["lga"],
    label: "Area Council Chairperson",
  },
  {
    match: /^(local government chair(person)?|lga chair(person)?|chairman)$/i,
    allowed: ["lga"],
    label: "Local Government Chairperson",
  },
  { match: /^councillor$/i, allowed: ["ward"], label: "Councillor" },
];

/** Primary scopes from the superseding Phase 4 spec. */
export const PRIMARY_CONTEST_SCOPES: readonly ContestScopeLevel[] = [
  "national",
  "state",
  "lga",
  "ward",
  "constituency_label",
] as const;

/**
 * Intentional exception: `regional` and `polling_unit` remain in the schema/contracts
 * for custom positions that are not in the fixed map (e.g. regional caucus contests).
 * Known mapped positions must use their allowed scopes only.
 */
const COVERAGE_BREADTH: Record<CoverageLevel | ContestScopeLevel, number> = {
  national: 0,
  regional: 1,
  state: 2,
  constituency_label: 2,
  lga: 3,
  ward: 4,
  polling_unit: 5,
};

export function resolvePositionScopeRule(position: string) {
  const trimmed = position.trim();
  for (const rule of POSITION_SCOPE_RULES) {
    if (rule.match.test(trimmed)) return rule;
  }
  return null;
}

export function assertContestScopeAndPosition(
  contest: { name: string; position: string; scopeLevel: ContestScopeLevel; constituency?: string | null },
  electionCoverageLevel: CoverageLevel,
): void {
  const rule = resolvePositionScopeRule(contest.position);
  if (rule) {
    if (!rule.allowed.includes(contest.scopeLevel)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Contest "${contest.name}" position "${rule.label}" requires scope_level ${rule.allowed.join(" or ")}, not ${contest.scopeLevel}.`,
      );
    }
  } else if (
    !PRIMARY_CONTEST_SCOPES.includes(contest.scopeLevel) &&
    contest.scopeLevel !== "regional" &&
    contest.scopeLevel !== "polling_unit"
  ) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Contest "${contest.name}" has an unsupported scope_level.`,
    );
  }

  if (contest.scopeLevel === "constituency_label") {
    if (!contest.constituency?.trim()) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Contest "${contest.name}" requires a constituency label.`,
      );
    }
    if (
      electionCoverageLevel !== "national" &&
      electionCoverageLevel !== "regional" &&
      electionCoverageLevel !== "state"
    ) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Contest "${contest.name}" with constituency_label requires election coverage at national, regional, or state level.`,
      );
    }
  }

  assertScopeWithinElectionCoverage(contest.name, contest.scopeLevel, electionCoverageLevel);
}

export function assertScopeWithinElectionCoverage(
  contestName: string,
  scopeLevel: ContestScopeLevel,
  electionCoverageLevel: CoverageLevel,
): void {
  if (scopeLevel === "constituency_label") return;
  const contestBreadth = COVERAGE_BREADTH[scopeLevel];
  const electionBreadth = COVERAGE_BREADTH[electionCoverageLevel];
  if (contestBreadth < electionBreadth) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Contest "${contestName}" scope_level ${scopeLevel} is broader than election coverage ${electionCoverageLevel}.`,
    );
  }
}
