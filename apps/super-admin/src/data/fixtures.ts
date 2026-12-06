/** Local illustrative fixtures for Super Admin UI only. Replace with API responses later. */

import {
  emptyCoverage,
  expectedPollingUnits,
  lgas,
  pollingUnits,
  resolveGeoPath,
  states,
  summarizeCoverage,
  wards,
  type ElectionCoverage,
} from "./geography";
import {
  defaultPrivileges,
  type AdminRole,
  type PrivilegeId,
} from "./privileges";

export * from "./geography";
export * from "./privileges";

export type AccountStatus = "active" | "inactive" | "suspended";
export type ElectionStatus = "draft" | "open" | "closed";
export type PublicationStatus = "unpublished" | "published" | "withdrawn";
export type SubmissionStatus = "submitted" | "edited" | "deleted";
export type EvidenceKind = "photo" | "video" | "document";

export type Party = {
  id: string;
  name: string;
  abbreviation: string;
  status: "active" | "inactive";
  logoLabel: string;
  electionIds: string[];
  contestIds: string[];
};

export type EvidenceItem = {
  id: string;
  kind: EvidenceKind;
  fileName: string;
  fileSizeLabel: string;
  uploadedAt: string;
  officerUserId: string;
  officerName: string;
  description?: string;
  durationLabel?: string;
  /** When false, UI shows unavailable-preview state instead of a fake player. */
  previewAvailable: boolean;
};

export type UserAccount = {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email?: string;
  role: AdminRole;
  jurisdiction: string;
  stateId: string;
  lgaId?: string;
  wardId?: string;
  pollingUnitId?: string;
  status: AccountStatus;
  lastLogin: string;
  createdAt: string;
  privileges: PrivilegeId[];
  privilegeMode: "default" | "custom";
  privilegesAssignedAt: string;
  privilegesAssignedBy: string;
};

export type Contest = {
  id: string;
  electionId: string;
  name: string;
  position: string;
  constituency: string;
  coverage: string;
  partyIds: string[];
  reportingLabel: string;
};

export type Election = {
  id: string;
  name: string;
  type: string;
  date: string;
  /** Human-readable summary kept for list tables. */
  coverage: string;
  coverageConfig: ElectionCoverage;
  description?: string;
  status: ElectionStatus;
  year: number;
};

export type PartyVote = {
  partyId: string;
  votes: number;
};

export type ResultSubmission = {
  id: string;
  electionId: string;
  contestId: string;
  pollingUnitId: string;
  locationLabel: string;
  officerId: string;
  officerName: string;
  submittedAt: string;
  status: SubmissionStatus;
  partyVotes: PartyVote[];
  registeredVoters: number;
  accreditedVoters: number;
  validVotes: number;
  rejectedVotes: number;
  totalVotesCast: number;
  evidenceItems: EvidenceItem[];
  changeHistory: Array<{
    id: string;
    at: string;
    administrator: string;
    reason: string;
    changes: Array<{ field: string; from: string; to: string }>;
  }>;
};

export type PublicationRecord = {
  id: string;
  electionId: string;
  contestId: string;
  coverage: string;
  status: PublicationStatus;
  submittedUnits: number;
  expectedUnits: number;
  lastPublished?: string;
  history: Array<{ at: string; action: string; administrator: string }>;
};

export type AuditRecord = {
  id: string;
  action: string;
  actionType: string;
  section: string;
  recordLabel: string;
  administrator: string;
  at: string;
  previousValues?: string;
  newValues?: string;
  reason?: string;
  reference: string;
};

export const parties: Party[] = [
  {
    id: "pty-pta",
    name: "Party A",
    abbreviation: "PTA",
    status: "active",
    logoLabel: "PTA",
    electionIds: ["el-gen", "el-gov"],
    contestIds: ["ct-pres", "ct-gov"],
  },
  {
    id: "pty-ptb",
    name: "Party B",
    abbreviation: "PTB",
    status: "active",
    logoLabel: "PTB",
    electionIds: ["el-gen", "el-gov", "el-lga"],
    contestIds: ["ct-pres", "ct-gov", "ct-chair"],
  },
  {
    id: "pty-ptc",
    name: "Party C",
    abbreviation: "PTC",
    status: "active",
    logoLabel: "PTC",
    electionIds: ["el-gen", "el-lga"],
    contestIds: ["ct-pres", "ct-chair", "ct-council"],
  },
  {
    id: "pty-ptd",
    name: "Party D",
    abbreviation: "PTD",
    status: "inactive",
    logoLabel: "PTD",
    electionIds: ["el-gen"],
    contestIds: ["ct-pres"],
  },
];

export { states, lgas, wards, pollingUnits };

function withDefaults(role: AdminRole, overrides: PrivilegeId[] = []): PrivilegeId[] {
  const base = defaultPrivileges(role);
  return [...new Set([...base, ...overrides])];
}

export const users: UserAccount[] = [
  {
    id: "u-1",
    userId: "STA-BAU-0001",
    fullName: "Hassan Abdullahi",
    phone: "080X XXX 0001",
    email: "admin@example.com",
    role: "State Admin",
    jurisdiction: "Bauchi State",
    stateId: "st-bau",
    status: "active",
    lastLogin: "2026-12-04T09:12:00Z",
    createdAt: "2026-10-01T08:00:00Z",
    privileges: withDefaults("State Admin", ["results.edit"]),
    privilegeMode: "custom",
    privilegesAssignedAt: "2026-10-01T08:30:00Z",
    privilegesAssignedBy: "Super Admin",
  },
  {
    id: "u-2",
    userId: "LGA-BAU-KAT-0001",
    fullName: "Amina Ibrahim",
    phone: "080X XXX 0002",
    email: "user@example.org",
    role: "LGA Admin",
    jurisdiction: "Katagum LGA",
    stateId: "st-bau",
    lgaId: "lga-kat",
    status: "active",
    lastLogin: "2026-12-03T16:40:00Z",
    createdAt: "2026-10-02T08:00:00Z",
    privileges: withDefaults("LGA Admin"),
    privilegeMode: "default",
    privilegesAssignedAt: "2026-10-02T08:00:00Z",
    privilegesAssignedBy: "Super Admin",
  },
  {
    id: "u-3",
    userId: "WRD-BAU-KAT-W04-0001",
    fullName: "Musa Abdullahi",
    phone: "080X XXX 0003",
    role: "Ward Supervisor",
    jurisdiction: "Azare Central Ward",
    stateId: "st-bau",
    lgaId: "lga-kat",
    wardId: "wrd-04",
    status: "active",
    lastLogin: "2026-12-05T07:05:00Z",
    createdAt: "2026-10-03T08:00:00Z",
    privileges: withDefaults("Ward Supervisor", ["users.create", "users.reset_password"]),
    privilegeMode: "custom",
    privilegesAssignedAt: "2026-10-03T09:00:00Z",
    privilegesAssignedBy: "Super Admin",
  },
  {
    id: "u-4",
    userId: "PUO-BAU-KAT-W04-PU001-0035",
    fullName: "Fatima Bello",
    phone: "080X XXX 0035",
    email: "officer@example.com",
    role: "Polling Unit Officer",
    jurisdiction: "Polling Unit 001",
    stateId: "st-bau",
    lgaId: "lga-kat",
    wardId: "wrd-04",
    pollingUnitId: "pu-001",
    status: "active",
    lastLogin: "2026-12-05T11:22:00Z",
    createdAt: "2026-10-10T08:00:00Z",
    privileges: withDefaults("Polling Unit Officer"),
    privilegeMode: "default",
    privilegesAssignedAt: "2026-10-10T08:00:00Z",
    privilegesAssignedBy: "Super Admin",
  },
  {
    id: "u-5",
    userId: "PUO-BAU-KAT-W04-PU002-0036",
    fullName: "Sani Mohammed",
    phone: "080X XXX 0036",
    role: "Polling Unit Officer",
    jurisdiction: "Polling Unit 002",
    stateId: "st-bau",
    lgaId: "lga-kat",
    wardId: "wrd-04",
    pollingUnitId: "pu-002",
    status: "suspended",
    lastLogin: "2026-11-28T14:10:00Z",
    createdAt: "2026-10-10T08:00:00Z",
    privileges: withDefaults("Polling Unit Officer"),
    privilegeMode: "default",
    privilegesAssignedAt: "2026-10-10T08:00:00Z",
    privilegesAssignedBy: "Super Admin",
  },
  {
    id: "u-6",
    userId: "PUO-BAU-KAT-W01-PU101-0040",
    fullName: "Halima Yusuf",
    phone: "080X XXX 0040",
    role: "Polling Unit Officer",
    jurisdiction: "Polling Unit 101",
    stateId: "st-bau",
    lgaId: "lga-kat",
    wardId: "wrd-01",
    pollingUnitId: "pu-101",
    status: "inactive",
    lastLogin: "2026-11-01T10:00:00Z",
    createdAt: "2026-10-12T08:00:00Z",
    privileges: withDefaults("Polling Unit Officer"),
    privilegeMode: "default",
    privilegesAssignedAt: "2026-10-12T08:00:00Z",
    privilegesAssignedBy: "Super Admin",
  },
];

const nationalCoverage: ElectionCoverage = emptyCoverage("national");
const bauchiCoverage: ElectionCoverage = {
  level: "state",
  regionIds: ["north-east"],
  stateIds: ["st-bau"],
  lgaIds: [],
  wardIds: [],
  pollingUnitIds: [],
};
const katagumCoverage: ElectionCoverage = {
  level: "lga",
  regionIds: ["north-east"],
  stateIds: ["st-bau"],
  lgaIds: ["lga-kat"],
  wardIds: [],
  pollingUnitIds: [],
};

export const elections: Election[] = [
  {
    id: "el-gen",
    name: "Presidential Election 2027",
    type: "Presidential Election",
    date: "2027-02-25",
    coverage: summarizeCoverage(nationalCoverage),
    coverageConfig: nationalCoverage,
    description: "Nationwide presidential election.",
    status: "draft",
    year: 2027,
  },
  {
    id: "el-gov",
    name: "Governorship Election 2027",
    type: "Governorship Election",
    date: "2026-11-18",
    coverage: summarizeCoverage(bauchiCoverage),
    coverageConfig: bauchiCoverage,
    status: "open",
    year: 2026,
  },
  {
    id: "el-lga",
    name: "Local Government Election 2027",
    type: "Local Government Election",
    date: "2026-09-12",
    coverage: summarizeCoverage(katagumCoverage),
    coverageConfig: katagumCoverage,
    status: "closed",
    year: 2026,
  },
];

export const contests: Contest[] = [
  {
    id: "ct-pres",
    electionId: "el-gen",
    name: "President",
    position: "President",
    constituency: "National",
    coverage: "National",
    partyIds: ["pty-pta", "pty-ptb", "pty-ptc"],
    reportingLabel: `0 / ${expectedPollingUnits(nationalCoverage)} expected`,
  },
  {
    id: "ct-gov",
    electionId: "el-gov",
    name: "Governor",
    position: "Governor",
    constituency: "Bauchi State",
    coverage: "Bauchi State",
    partyIds: ["pty-pta", "pty-ptb"],
    reportingLabel: `4 / ${expectedPollingUnits(bauchiCoverage)} expected`,
  },
  {
    id: "ct-chair",
    electionId: "el-lga",
    name: "Local Government Chairperson",
    position: "Local Government Chairperson",
    constituency: "Katagum LGA",
    coverage: "Katagum LGA",
    partyIds: ["pty-ptb", "pty-ptc"],
    reportingLabel: `3 / ${expectedPollingUnits(katagumCoverage)} expected`,
  },
  {
    id: "ct-council",
    electionId: "el-lga",
    name: "Councillor",
    position: "Councillor",
    constituency: "Ward 04",
    coverage: "Ward 04",
    partyIds: ["pty-ptc"],
    reportingLabel: "2 / 4 expected",
  },
];

function evidenceFor(
  submissionId: string,
  officerUserId: string,
  officerName: string,
  at: string,
  variants: Array<"photo" | "video" | "document" | "empty-video">,
): EvidenceItem[] {
  const items: EvidenceItem[] = [];
  let photo = 0;
  let video = 0;
  let doc = 0;
  for (const variant of variants) {
    if (variant === "photo") {
      photo += 1;
      items.push({
        id: `${submissionId}-photo-${photo}`,
        kind: "photo",
        fileName: `result-sheet-${submissionId.toLowerCase()}-${photo}.jpg`,
        fileSizeLabel: "1.2 MB",
        uploadedAt: at,
        officerUserId,
        officerName,
        description: "Result sheet photograph",
        previewAvailable: true,
      });
    } else if (variant === "video") {
      video += 1;
      items.push({
        id: `${submissionId}-video-${video}`,
        kind: "video",
        fileName: `Polling_Unit_Recording_${video}.mp4`,
        fileSizeLabel: "18.4 MB",
        uploadedAt: at,
        officerUserId,
        officerName,
        description: "Polling unit counting room recording",
        durationLabel: video === 1 ? "02:35" : "01:12",
        previewAvailable: false,
      });
    } else if (variant === "empty-video") {
      // intentionally skip — used to demonstrate empty videos category
    } else {
      doc += 1;
      items.push({
        id: `${submissionId}-doc-${doc}`,
        kind: "document",
        fileName: `accreditation-log-${submissionId.toLowerCase()}.pdf`,
        fileSizeLabel: "240 KB",
        uploadedAt: at,
        officerUserId,
        officerName,
        description: "Accreditation log",
        previewAvailable: true,
      });
    }
  }
  return items;
}

function locationLabelFor(pollingUnitId: string) {
  const path = resolveGeoPath(pollingUnitId);
  return `${path.unit?.name ?? pollingUnitId} — ${path.ward?.name ?? "Ward"}, ${path.lga?.name ?? "LGA"} LGA, ${path.state?.name ?? "State"} State`;
}

export const results: ResultSubmission[] = [
  {
    id: "RES-00001",
    electionId: "el-gov",
    contestId: "ct-gov",
    pollingUnitId: "pu-001",
    locationLabel: locationLabelFor("pu-001"),
    officerId: "u-4",
    officerName: "Fatima Bello",
    submittedAt: "2026-12-05T11:30:00Z",
    status: "submitted",
    partyVotes: [
      { partyId: "pty-pta", votes: 1250 },
      { partyId: "pty-ptb", votes: 980 },
    ],
    registeredVoters: 3200,
    accreditedVoters: 2900,
    validVotes: 2230,
    rejectedVotes: 40,
    totalVotesCast: 2270,
    evidenceItems: evidenceFor("RES-00001", "PUO-BAU-KAT-W04-PU001-0035", "Fatima Bello", "2026-12-05T11:30:00Z", [
      "photo",
      "photo",
      "photo",
      "video",
      "video",
      "document",
    ]),
    changeHistory: [],
  },
  {
    id: "RES-00002",
    electionId: "el-gov",
    contestId: "ct-gov",
    pollingUnitId: "pu-002",
    locationLabel: locationLabelFor("pu-002"),
    officerId: "u-5",
    officerName: "Grace Adeyemi",
    submittedAt: "2026-12-05T12:05:00Z",
    status: "edited",
    partyVotes: [
      { partyId: "pty-pta", votes: 870 },
      { partyId: "pty-ptb", votes: 1105 },
    ],
    registeredVoters: 2800,
    accreditedVoters: 2500,
    validVotes: 1975,
    rejectedVotes: 25,
    totalVotesCast: 2000,
    evidenceItems: evidenceFor("RES-00002", "PUO-BAU-KAT-W04-PU002-0036", "Grace Adeyemi", "2026-12-05T12:05:00Z", [
      "photo",
      "video",
      "document",
    ]),
    changeHistory: [
      {
        id: "ch-1",
        at: "2026-12-05T14:20:00Z",
        administrator: "Super Admin",
        reason: "Corrected PTB vote total from entry error.",
        changes: [
          { field: "PTB votes", from: "1005", to: "1105" },
          { field: "Valid votes", from: "1875", to: "1975" },
        ],
      },
    ],
  },
  {
    id: "RES-00003",
    electionId: "el-gov",
    contestId: "ct-gov",
    pollingUnitId: "pu-003",
    locationLabel: locationLabelFor("pu-003"),
    officerId: "u-4",
    officerName: "Fatima Bello",
    submittedAt: "2026-12-05T13:40:00Z",
    status: "submitted",
    partyVotes: [
      { partyId: "pty-pta", votes: 640 },
      { partyId: "pty-ptb", votes: 720 },
    ],
    registeredVoters: 2100,
    accreditedVoters: 1900,
    validVotes: 1360,
    rejectedVotes: 18,
    totalVotesCast: 1378,
    evidenceItems: evidenceFor("RES-00003", "PUO-BAU-KAT-W04-PU001-0035", "Fatima Bello", "2026-12-05T13:40:00Z", [
      "photo",
      "document",
    ]),
    changeHistory: [],
  },
  {
    id: "RES-00004",
    electionId: "el-lga",
    contestId: "ct-chair",
    pollingUnitId: "pu-101",
    locationLabel: locationLabelFor("pu-101"),
    officerId: "u-6",
    officerName: "Hassan Aliyu",
    submittedAt: "2026-09-12T17:10:00Z",
    status: "submitted",
    partyVotes: [
      { partyId: "pty-ptb", votes: 420 },
      { partyId: "pty-ptc", votes: 510 },
    ],
    registeredVoters: 1400,
    accreditedVoters: 1200,
    validVotes: 930,
    rejectedVotes: 12,
    totalVotesCast: 942,
    evidenceItems: evidenceFor("RES-00004", "PUO-BAU-KAT-W01-PU101-0040", "Hassan Aliyu", "2026-09-12T17:10:00Z", [
      "photo",
    ]),
    changeHistory: [],
  },
];

export const publications: PublicationRecord[] = [
  {
    id: "pub-1",
    electionId: "el-gen",
    contestId: "ct-pres",
    coverage: "National",
    status: "unpublished",
    submittedUnits: 0,
    expectedUnits: expectedPollingUnits(nationalCoverage),
    history: [],
  },
  {
    id: "pub-2",
    electionId: "el-gov",
    contestId: "ct-gov",
    coverage: "Bauchi State",
    status: "published",
    submittedUnits: 4,
    expectedUnits: expectedPollingUnits(bauchiCoverage),
    lastPublished: "2026-12-05T15:00:00Z",
    history: [
      { at: "2026-12-05T15:00:00Z", action: "Published", administrator: "Super Admin" },
    ],
  },
  {
    id: "pub-3",
    electionId: "el-lga",
    contestId: "ct-chair",
    coverage: "Katagum LGA",
    status: "unpublished",
    submittedUnits: 3,
    expectedUnits: expectedPollingUnits(katagumCoverage),
    history: [
      { at: "2026-09-13T09:00:00Z", action: "Published", administrator: "Super Admin" },
      { at: "2026-09-14T11:00:00Z", action: "Withdrawn", administrator: "Super Admin" },
    ],
  },
];

export const auditRecords: AuditRecord[] = [
  {
    id: "aud-1",
    action: "Result edited",
    actionType: "result_edit",
    section: "Results",
    recordLabel: "RES-00002",
    administrator: "Super Admin",
    at: "2026-12-05T14:20:00Z",
    previousValues: "PTB votes: 1005",
    newValues: "PTB votes: 1105",
    reason: "Corrected PTB vote total from entry error.",
    reference: "REQ-4412",
  },
  {
    id: "aud-2",
    action: "Election opened",
    actionType: "election_open",
    section: "Elections",
    recordLabel: "Governorship Election",
    administrator: "Super Admin",
    at: "2026-11-18T06:00:00Z",
    reference: "REQ-3901",
  },
  {
    id: "aud-3",
    action: "Results published",
    actionType: "publication",
    section: "Publication",
    recordLabel: "Bauchi Governorship Election / Governor",
    administrator: "Super Admin",
    at: "2026-12-05T15:00:00Z",
    reference: "REQ-4501",
  },
  {
    id: "aud-4",
    action: "User created",
    actionType: "user_create",
    section: "Users",
    recordLabel: "PUO-BAU-KAT-W04-PU001-0035",
    administrator: "Super Admin",
    at: "2026-10-10T08:00:00Z",
    reference: "REQ-2104",
  },
  {
    id: "aud-5",
    action: "Privileges updated",
    actionType: "privilege_update",
    section: "Users",
    recordLabel: "STA-BAU-0001",
    administrator: "Super Admin",
    at: "2026-10-01T08:30:00Z",
    previousValues: "default",
    newValues: "custom + results.edit",
    reference: "REQ-1809",
  },
];

export const submissionActivity = [
  { label: "Mon", count: 2 },
  { label: "Tue", count: 5 },
  { label: "Wed", count: 3 },
  { label: "Thu", count: 8 },
  { label: "Fri", count: 6 },
  { label: "Sat", count: 4 },
  { label: "Sun", count: 1 },
];

export function partyById(id: string) {
  return parties.find((party) => party.id === id);
}

export function electionById(id: string) {
  return elections.find((election) => election.id === id);
}

export function contestById(id: string) {
  return contests.find((contest) => contest.id === id);
}

export function userById(id: string) {
  return users.find((user) => user.id === id);
}

export function resultById(id: string) {
  return results.find((result) => result.id === id);
}

export function aggregatePartyVotes(submissionList: ResultSubmission[], contestId?: string) {
  const scoped = contestId
    ? submissionList.filter((item) => item.contestId === contestId)
    : submissionList;
  const totals = new Map<string, number>();
  for (const submission of scoped) {
    for (const vote of submission.partyVotes) {
      totals.set(vote.partyId, (totals.get(vote.partyId) ?? 0) + vote.votes);
    }
  }
  return [...totals.entries()]
    .map(([partyId, votes]) => ({
      partyId,
      abbreviation: partyById(partyId)?.abbreviation ?? partyId,
      name: partyById(partyId)?.name ?? partyId,
      votes,
    }))
    .sort((a, b) => b.votes - a.votes);
}

export function formatDate(value?: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function formatDateTime(value?: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-GB").format(value);
}
