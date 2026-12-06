import type { CoverageLevel } from "./geography";

export const ELECTION_TYPES = [
  "Presidential Election",
  "Governorship Election",
  "National Assembly Election",
  "State Assembly Election",
  "FCT Area Council Election",
  "Local Government Election",
] as const;

export type ElectionType = (typeof ELECTION_TYPES)[number];

export type ContestDraft = {
  id: string;
  name: string;
  position: string;
  constituency: string;
  partyIds: string[];
};

/** Suggested contest defaults by election type — administrators may edit freely. */
export const defaultContestsByType: Record<ElectionType, Array<{ name: string; position: string }>> = {
  "Presidential Election": [{ name: "President", position: "President" }],
  "Governorship Election": [{ name: "Governor", position: "Governor" }],
  "National Assembly Election": [
    { name: "Senator", position: "Senator" },
    { name: "House of Representatives", position: "Member, House of Representatives" },
  ],
  "State Assembly Election": [
    { name: "State House of Assembly", position: "Member, State House of Assembly" },
  ],
  "FCT Area Council Election": [
    { name: "Area Council Chairperson", position: "Area Council Chairperson" },
    { name: "Councillor", position: "Councillor" },
  ],
  "Local Government Election": [
    { name: "Local Government Chairperson", position: "Local Government Chairperson" },
    { name: "Councillor", position: "Councillor" },
  ],
};

/** Suggested starting coverage level — not forced. */
export const suggestedCoverageByType: Record<ElectionType, CoverageLevel> = {
  "Presidential Election": "national",
  "Governorship Election": "state",
  "National Assembly Election": "national",
  "State Assembly Election": "state",
  "FCT Area Council Election": "state",
  "Local Government Election": "lga",
};

export function isElectionType(value: string): value is ElectionType {
  return (ELECTION_TYPES as readonly string[]).includes(value);
}
