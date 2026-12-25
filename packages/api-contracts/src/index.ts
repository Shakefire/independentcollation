/** Shared password policy. Web, mobile, and the API must use these limits. */
export const PASSWORD_MIN_LENGTH = 4;
export const PASSWORD_MAX_LENGTH = 8;
/** Login and current-password fields still accept older longer passwords. */
export const PASSWORD_INPUT_MAX_LENGTH = 200;
export const PASSWORD_GUIDANCE =
  "Use 4–8 characters. Any mix of letters, numbers or symbols is allowed.";

export const roles = [
  "SUPER_ADMIN",
  "STATE_ADMIN",
  "LGA_ADMIN",
  "WARD_SUPERVISOR",
  "POLLING_UNIT_OFFICER",
] as const;

export type Role = (typeof roles)[number];

/** Auth login gate statuses (only active may authenticate). */
export type AccountStatus = "active" | "inactive" | "suspended" | "deleted";

export type ApiMeta = {
  requestId: string;
};

export type ApiErrorDetail = {
  field?: string;
  message: string;
  code?: string;
};

export type ApiErrorBody = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
  meta: ApiMeta;
};

export type ApiSuccess<T> = {
  success: true;
  data: T;
  meta: ApiMeta;
};

export type ApiResponse<T> = ApiSuccess<T> | ApiErrorBody;

export type LoginRequest = {
  email: string;
  password: string;
};

export type RefreshRequest = {
  refreshToken: string;
};

export type AuthUser = {
  id: string;
  fullName: string;
  email: string;
  loginId?: string | null;
  accountStatus: AccountStatus;
  roles: Role[];
  mustChangePassword?: boolean;
  assignedStateId?: string | null;
  assignedStateName?: string | null;
  assignedLgaId?: string | null;
  assignedLgaName?: string | null;
  assignedWardId?: string | null;
  assignedWardName?: string | null;
  assignedPollingUnitId?: string | null;
  assignedPollingUnitName?: string | null;
};

export type ChangePasswordRequest = {
  currentPassword: string;
  newPassword: string;
};

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
  user: AuthUser;
};

export type HealthStatus = {
  status: "ok";
};

export type ReadyStatus = {
  status: "ready";
};

export const userExportScopes = [
  "all",
  "state",
  "lga",
  "ward",
  "polling_unit",
] as const;

export type UserExportScope = (typeof userExportScopes)[number];

export const userExportFormats = ["xlsx", "csv"] as const;
export type UserExportFormat = (typeof userExportFormats)[number];

export const userExportAccountFilters = [
  "all",
  "active",
  "inactive",
  "suspended",
] as const;
export type UserExportAccountFilter = (typeof userExportAccountFilters)[number];

export const exportableRoles = [
  "STATE_ADMIN",
  "LGA_ADMIN",
  "WARD_SUPERVISOR",
  "POLLING_UNIT_OFFICER",
] as const;
export type ExportableRole = (typeof exportableRoles)[number];

export type UserExportStats = {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
};

export type GeoStateDto = { id: string; name: string; code: string };
export type GeoLgaDto = { id: string; stateId: string; name: string; code: string };
export type GeoWardDto = { id: string; lgaId: string; name: string; code: string };
export type GeoPollingUnitDto = {
  id: string;
  wardId: string;
  name: string;
  code: string;
};

export type UserExportFilter = {
  scope: UserExportScope;
  stateId?: string | null;
  lgaId?: string | null;
  wardId?: string | null;
  pollingUnitId?: string | null;
  roles?: ExportableRole[] | "all";
  accountStatus?: UserExportAccountFilter;
  search?: string;
  page?: number;
  pageSize?: number;
};

export type UserExportPreviewRow = {
  id: string;
  loginId: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  role: Role;
  stateName: string | null;
  lgaName: string | null;
  wardName: string | null;
  pollingUnitName: string | null;
  accountStatus: AccountStatus;
  createdAt: string;
  lastLoginAt: string | null;
};

export type UserExportPreview = {
  scope: UserExportScope;
  geographyLabel: string;
  roles: ExportableRole[] | "all";
  accountStatus: UserExportAccountFilter;
  totalUsers: number;
  page: number;
  pageSize: number;
  rows: UserExportPreviewRow[];
};

export type CreateUserExportRequest = {
  scope: UserExportScope;
  stateId?: string | null;
  lgaId?: string | null;
  wardId?: string | null;
  pollingUnitId?: string | null;
  roles?: ExportableRole[] | "all";
  accountStatus?: UserExportAccountFilter;
  format: UserExportFormat;
  fileName?: string;
  issueTemporaryPasswords?: boolean;
  /** Required when issueTemporaryPasswords is true. */
  confirmPassword?: string;
};

export type UserExportRecord = {
  id: string;
  reference: string;
  fileName: string;
  format: UserExportFormat;
  scope: UserExportScope;
  geographyLabel: string;
  roles: ExportableRole[] | "all";
  accountStatusFilter: UserExportAccountFilter;
  userCount: number;
  includesTemporaryPasswords: boolean;
  status: "processing" | "completed" | "failed" | "expired";
  createdByUserId: string;
  createdByName?: string | null;
  createdAt: string;
  completedAt: string | null;
  expiresAt: string | null;
  downloadAvailable: boolean;
  failureReason: string | null;
};

export type UserExportList = {
  total: number;
  page: number;
  pageSize: number;
  items: UserExportRecord[];
};

/** Political party registry statuses (central, reusable across elections). */
export const politicalPartyStatuses = ["ACTIVE", "INACTIVE"] as const;
export type PoliticalPartyStatus = (typeof politicalPartyStatuses)[number];

export type PoliticalPartyLogo = {
  present: boolean;
  contentType: string | null;
  byteSize: number | null;
  uploadedAt: string | null;
  /** Relative API path for authenticated logo download. */
  downloadPath: string | null;
};

export type PoliticalPartyDto = {
  id: string;
  name: string;
  acronym: string;
  description: string | null;
  status: PoliticalPartyStatus;
  logo: PoliticalPartyLogo;
  createdByUserId: string;
  updatedByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type CreatePoliticalPartyRequest = {
  name: string;
  acronym: string;
  description?: string | null;
  /** Defaults to ACTIVE when omitted. */
  status?: PoliticalPartyStatus;
};

export type UpdatePoliticalPartyRequest = {
  name?: string;
  acronym?: string;
  description?: string | null;
};

export type PoliticalPartyListQuery = {
  search?: string;
  status?: PoliticalPartyStatus | "all";
  page?: number;
  pageSize?: number;
};

export type PoliticalPartyList = {
  total: number;
  page: number;
  pageSize: number;
  items: PoliticalPartyDto[];
};

export type PoliticalPartyParticipation = {
  items: Array<{
    electionId: string;
    electionName: string;
    contestId?: string | null;
    contestName?: string | null;
  }>;
  available: boolean;
  message: string;
};

export const electionTypes = [
  "Presidential Election",
  "Governorship Election",
  "National Assembly Election",
  "State Assembly Election",
  "FCT Area Council Election",
  "Local Government Election",
] as const;
export type ElectionType = (typeof electionTypes)[number];

export const publicElectionCategories = [
  "Presidential Election",
  "Governorship Election",
  "Senate Election",
  "House of Representatives Election",
  "State House of Assembly Election",
  "Local Government Chairmanship Election",
  "FCT Area Council Chairmanship Election",
  "Councillorship Election",
] as const;
export type PublicElectionCategory = (typeof publicElectionCategories)[number];

export const electionStatuses = ["DRAFT", "OPEN", "CLOSED"] as const;
export type ElectionStatus = (typeof electionStatuses)[number];

export const coverageLevels = [
  "national",
  "regional",
  "state",
  "lga",
  "ward",
  "polling_unit",
] as const;
export type CoverageLevel = (typeof coverageLevels)[number];

export const contestScopeLevels = [
  "national",
  "regional",
  "state",
  "lga",
  "ward",
  "polling_unit",
  "constituency_label",
] as const;
export type ContestScopeLevel = (typeof contestScopeLevels)[number];

export const coverageGeoTypes = [
  "region",
  "state",
  "lga",
  "ward",
  "polling_unit",
] as const;
export type CoverageGeoType = (typeof coverageGeoTypes)[number];

export type CoverageItemDto = {
  geoType: CoverageGeoType;
  geoId: string;
};

export type ElectionContestDto = {
  id: string;
  electionId: string;
  name: string;
  position: string;
  constituency: string | null;
  scopeLevel: ContestScopeLevel;
  sortOrder: number;
  partyIds: string[];
  coverage: CoverageItemDto[];
  createdAt: string;
  updatedAt: string;
};

export type ElectionDto = {
  id: string;
  name: string;
  electionType: ElectionType;
  electionDate: string;
  year: number;
  description: string | null;
  coverageLevel: CoverageLevel;
  status: ElectionStatus;
  coverage: CoverageItemDto[];
  contests: ElectionContestDto[];
  createdByUserId: string;
  updatedByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type ElectionListItemDto = {
  id: string;
  name: string;
  electionType: ElectionType;
  electionDate: string;
  year: number;
  coverageLevel: CoverageLevel;
  status: ElectionStatus;
  contestCount: number;
  updatedAt: string;
};

export type ElectionList = {
  total: number;
  page: number;
  pageSize: number;
  items: ElectionListItemDto[];
};

export type CreateElectionContestInput = {
  name: string;
  position: string;
  constituency?: string | null;
  scopeLevel: ContestScopeLevel;
  sortOrder?: number;
  partyIds: string[];
  coverage?: CoverageItemDto[];
};

export type CreateElectionRequest = {
  name: string;
  electionType: ElectionType;
  electionDate: string;
  description?: string | null;
  coverageLevel: CoverageLevel;
  coverage?: CoverageItemDto[];
  contests: CreateElectionContestInput[];
};

export type UpdateElectionRequest = {
  name?: string;
  description?: string | null;
  electionDate?: string;
};

export type ReplaceCoverageRequest = {
  coverageLevel: CoverageLevel;
  coverage: CoverageItemDto[];
};

export type ReopenElectionRequest = {
  reason: string;
};

/** Roles that can be created/managed via the user admin API (not SUPER_ADMIN). */
export const managedRoles = [
  "STATE_ADMIN",
  "LGA_ADMIN",
  "WARD_SUPERVISOR",
  "POLLING_UNIT_OFFICER",
] as const;
export type ManagedRole = (typeof managedRoles)[number];

export const managedAccountStatuses = [
  "active",
  "inactive",
  "suspended",
  "deleted",
] as const;

export type ManagedUserDto = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  loginId: string | null;
  role: ManagedRole;
  accountStatus: AccountStatus;
  mustChangePassword: boolean;
  temporaryPasswordExpiresAt: string | null;
  lastLoginAt: string | null;
  stateId: string | null;
  stateName: string | null;
  lgaId: string | null;
  lgaName: string | null;
  wardId: string | null;
  wardName: string | null;
  pollingUnitId: string | null;
  pollingUnitName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ManagedUserListItemDto = {
  id: string;
  fullName: string;
  email: string;
  loginId: string | null;
  role: ManagedRole;
  accountStatus: AccountStatus;
  stateId: string | null;
  stateName: string | null;
  lgaId: string | null;
  lgaName: string | null;
  wardId: string | null;
  wardName: string | null;
  pollingUnitId: string | null;
  pollingUnitName: string | null;
  lastLoginAt: string | null;
  updatedAt: string;
};

export type ManagedUserList = {
  total: number;
  page: number;
  pageSize: number;
  items: ManagedUserListItemDto[];
};

export type ManagedUserStats = {
  total: number;
  byStatus: Record<AccountStatus, number>;
  byRole: Record<ManagedRole, number>;
};

export type CreateManagedUserRequest = {
  fullName: string;
  email: string;
  phone?: string | null;
  role: ManagedRole;
  stateId?: string | null;
  lgaId?: string | null;
  wardId?: string | null;
  pollingUnitId?: string | null;
};

export type CreateManagedUserResponse = {
  user: ManagedUserDto;
  temporaryPassword: string;
  temporaryPasswordExpiresAt: string;
};

export type UpdateManagedUserRequest = {
  fullName?: string;
  email?: string;
  phone?: string | null;
  role?: ManagedRole;
  stateId?: string | null;
  lgaId?: string | null;
  wardId?: string | null;
  pollingUnitId?: string | null;
};

export type ResetManagedUserPasswordResponse = {
  user: ManagedUserDto;
  temporaryPassword: string;
  temporaryPasswordExpiresAt: string;
};

/** Server-confirmed result submission statuses (local mobile drafts are never these). */
export const resultSubmissionStatuses = ["SUBMITTED", "CORRECTED", "DELETED"] as const;
export type ResultSubmissionStatus = (typeof resultSubmissionStatuses)[number];

export const evidenceCompletenessStatuses = ["PENDING", "COMPLETE"] as const;
export type EvidenceCompletenessStatus = (typeof evidenceCompletenessStatuses)[number];

export type ResultVoterStatistics = {
  registeredVoters: number;
  accreditedVoters: number;
  ballotPapersIssued: number;
  unusedBallotPapers: number;
  spoiltBallotPapers: number;
  rejectedBallots: number;
};

export type ResultPartyVoteInput = {
  partyId: string;
  votes: number;
};

export type ResultPartyVoteDto = {
  partyId: string;
  partyName: string;
  partyAcronym: string;
  votes: number;
};

export type SubmitResultRequest = {
  electionId: string;
  contestId: string;
  idempotencyKey: string;
  voterStatistics: ResultVoterStatistics;
  partyVotes: ResultPartyVoteInput[];
};

export type ResultSubmissionDto = {
  id: string;
  submissionReference: string;
  status: ResultSubmissionStatus;
  electionId: string;
  electionName: string;
  contestId: string;
  contestName: string;
  contestPosition: string;
  constituency: string | null;
  pollingUnitId: string;
  pollingUnitName: string;
  stateId: string;
  stateName: string;
  lgaId: string;
  lgaName: string;
  wardId: string;
  wardName: string;
  submittedByUserId: string;
  submittedByName: string;
  submittedByLoginId: string | null;
  voterStatistics: ResultVoterStatistics;
  partyVotes: ResultPartyVoteDto[];
  /** Server-calculated: sum of party votes. */
  totalValidVotes: number;
  /** Server-calculated: totalValidVotes + rejectedBallots. */
  totalVotesCast: number;
  version: number;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
  /** Mandatory evidence still required for evidence-complete status. */
  evidenceRequired: boolean;
  /** True only when EC8A image and declaration video are both verified. */
  evidenceVerified: boolean;
  /** PENDING until mandatory evidence verified; COMPLETE afterwards. */
  evidenceStatus: EvidenceCompletenessStatus;
  evidenceCompletedAt: string | null;
};

export type ResultSubmissionReceipt = ResultSubmissionDto;

export type EligibleElectionDto = {
  id: string;
  name: string;
  electionType: ElectionType;
  electionDate: string;
  year: number;
  status: ElectionStatus;
  eligibleContestCount: number;
};

export type EligibleContestDto = {
  id: string;
  electionId: string;
  name: string;
  position: string;
  scopeLevel: ContestScopeLevel;
  constituency: string | null;
  parties: Array<{ id: string; name: string; acronym: string }>;
  alreadySubmitted: boolean;
  existingSubmissionId: string | null;
};

export type ResultSubmissionContext = {
  election: EligibleElectionDto & { description: string | null; coverageLevel: CoverageLevel };
  contest: EligibleContestDto;
  pollingUnit: {
    id: string;
    name: string;
    code: string;
    stateId: string;
    stateName: string;
    lgaId: string;
    lgaName: string;
    wardId: string;
    wardName: string;
  };
  parties: Array<{ id: string; name: string; acronym: string }>;
  existingSubmission: ResultSubmissionDto | null;
  evidenceRequired: boolean;
  evidenceVerified: boolean;
};

export type ResultSubmissionList = {
  total: number;
  page: number;
  pageSize: number;
  items: ResultSubmissionDto[];
};

export type CorrectResultRequest = {
  reason: string;
  voterStatistics: ResultVoterStatistics;
  partyVotes: ResultPartyVoteInput[];
};

export type DeleteResultRequest = {
  reason: string;
};

/** Phase 7 evidence & media */
export const evidenceTypes = [
  "EC8A_IMAGE",
  "DECLARATION_VIDEO",
  "SUPPORTING_DOCUMENT",
] as const;
export type EvidenceType = (typeof evidenceTypes)[number];

export const evidenceUploadStatuses = [
  "PENDING_UPLOAD",
  "UPLOADED",
  "VERIFYING",
  "VERIFIED",
  "REJECTED",
  "FAILED",
  "DELETED",
] as const;
export type EvidenceUploadStatus = (typeof evidenceUploadStatuses)[number];

export const evidenceVerificationStatuses = [
  "PENDING",
  "PASSED",
  "FAILED",
  "NOT_APPLICABLE",
] as const;
export type EvidenceVerificationStatus = (typeof evidenceVerificationStatuses)[number];

export const evidenceUploadMethods = ["DIRECT", "MULTIPART"] as const;
export type EvidenceUploadMethod = (typeof evidenceUploadMethods)[number];

export type EvidenceRequirementDto = {
  evidenceType: EvidenceType;
  required: boolean;
  label: string;
  acceptedMimeTypes: string[];
  maxBytes: number;
  uploadMethod: EvidenceUploadMethod;
  durationLimitSeconds: number | null;
  durationEnforced: boolean;
};

export type EvidenceRequirementsResponse = {
  categories: EvidenceRequirementDto[];
  uploadAuthorizationTtlSeconds: number;
  multipartMinPartBytes: number;
  multipartMaxPartBytes: number;
  recommendedPartBytes?: number;
  concurrentPartsPerVideo?: number;
  concurrentFilesPerOfficer?: number;
  notes: string[];
};

export type CreateEvidenceUploadRequest = {
  submissionId: string;
  evidenceType: EvidenceType;
  originalFilename: string;
  declaredMimeType: string;
  expectedSizeBytes: number;
  /** Optional client SHA-256 (hex). Verified against the stored object on complete. */
  expectedChecksumSha256?: string;
  /** When replacing rejected/failed evidence of the same mandatory type. */
  replacesEvidenceId?: string;
};

export type EvidenceUploadAuthorization = {
  uploadId: string;
  evidenceId: string;
  evidenceType: EvidenceType;
  uploadMethod: EvidenceUploadMethod;
  storageKey: string;
  expiresAt: string;
  maxBytes: number;
  /** Short-lived session token for complete/abort/part-url APIs — never logged. */
  uploadToken: string;
  /**
   * Presigned R2 PUT URL for DIRECT uploads. Client uploads bytes here — not through the Worker.
   * Null for MULTIPART (use part URL authorization instead).
   */
  presignedPutUrl: string | null;
  /** Headers the client must include on the presigned PUT (e.g. content-type). */
  putHeaders: Record<string, string> | null;
  /** @deprecated Removed — Worker no longer proxies evidence bytes. Always null. */
  contentUploadPath: string | null;
  /** @deprecated Removed — use POST /uploads/:id/parts for signed part URLs. Always null. */
  partUploadPathTemplate: string | null;
  multipartUploadId: string | null;
  minPartBytes: number | null;
  maxPartBytes: number | null;
  recommendedPartBytes?: number | null;
  /** True only in local/test without R2 S3 credentials (binding simulation). */
  bindingUploadSimulation?: boolean;
};

export type AuthorizeEvidencePartsRequest = {
  partNumbers: number[];
};

export type AuthorizeEvidencePartsResponse = {
  parts: Array<{ partNumber: number; uploadUrl: string; expiresAt: string }>;
  bindingUploadSimulation: boolean;
};

export type CompleteEvidenceUploadRequest = {
  /** Required for MULTIPART: ordered part etags from part uploads. */
  parts?: Array<{ partNumber: number; etag: string }>;
  /** Optional final checksum if not supplied at initiation. */
  checksumSha256?: string;
};

export type EvidenceDto = {
  id: string;
  submissionId: string;
  electionId: string;
  contestId: string;
  pollingUnitId: string;
  uploadedByUserId: string;
  evidenceType: EvidenceType;
  originalFilename: string;
  mimeType: string | null;
  fileExtension: string | null;
  fileSizeBytes: number | null;
  checksumSha256: string | null;
  uploadStatus: EvidenceUploadStatus;
  verificationStatus: EvidenceVerificationStatus;
  verifiedAt: string | null;
  rejectedReason: string | null;
  replacesEvidenceId: string | null;
  downloadPath: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EvidenceListResponse = {
  submissionId: string;
  evidenceStatus: EvidenceCompletenessStatus;
  evidenceComplete: boolean;
  items: EvidenceDto[];
};

export type EvidenceDownloadResponse = {
  evidenceId: string;
  contentType: string;
  byteSize: number;
  checksumSha256: string | null;
  /** Relative authenticated API path used to obtain a download authorization. */
  downloadPath: string;
  /** Short-lived presigned GET URL for private R2 — preferred data path. */
  downloadUrl: string | null;
  expiresAt: string;
  bindingDownloadSimulation?: boolean;
};

export type RejectEvidenceRequest = {
  reason: string;
};

export type AbortEvidenceUploadRequest = {
  reason?: string;
};

/** Phase 10 — official publication & public results */
export const publicationStatuses = ["PUBLISHED", "WITHDRAWN"] as const;
export type PublicationStatus = (typeof publicationStatuses)[number];

export type ResultPublicationDto = {
  id: string;
  electionId: string;
  electionName: string;
  electionType: ElectionType;
  electionDate: string;
  contestId: string;
  contestName: string;
  contestPosition: string;
  status: PublicationStatus;
  version: number;
  includeReportingProgress: boolean;
  includePublicEvidence: boolean;
  publishedAt: string;
  updatedAt: string;
  withdrawnAt: string | null;
  withdrawReason: string | null;
  lastUpdateReason: string | null;
  submittedPollingUnits: number;
  expectedPollingUnits: number | null;
};

export type ResultPublicationList = {
  total: number;
  page: number;
  pageSize: number;
  items: ResultPublicationDto[];
};

export type CreatePublicationRequest = {
  electionId: string;
  contestId: string;
  includeReportingProgress?: boolean;
  includePublicEvidence?: boolean;
};

export type UpdatePublicationRequest = {
  reason: string;
  includeReportingProgress?: boolean;
  includePublicEvidence?: boolean;
};

export type WithdrawPublicationRequest = {
  reason: string;
};

export type PublicationEventDto = {
  id: string;
  action: "PUBLISH" | "UPDATE" | "WITHDRAW";
  actorUserId: string;
  actorName: string | null;
  reason: string | null;
  createdAt: string;
};

export type PublicGeoLevel =
  | "national"
  | "region"
  | "state"
  | "lga"
  | "ward"
  | "polling_unit";

export type PublicPartyResult = {
  partyId: string;
  partyName: string;
  partyAcronym: string;
  votes: number;
  percentage: number;
  logoDownloadPath: string | null;
};

export type PublicVoterStatistics = {
  registeredVoters: number;
  accreditedVoters: number;
  ballotPapersIssued: number;
  unusedBallotPapers: number;
  spoiltBallotPapers: number;
  rejectedBallots: number;
  totalValidVotes: number;
  totalVotesCast: number;
};

export type PublicCoverageStats = {
  expectedPollingUnits: number;
  publishedPollingUnits: number;
  unpublishedPollingUnits: number;
  coveragePercent: number;
  reportingProgressPublic: boolean;
  note: string;
};

export type PublicDefaultLocation = {
  level: PublicGeoLevel;
  regionId?: string | null;
  stateId?: string | null;
  lgaId?: string | null;
  wardId?: string | null;
  pollingUnitId?: string | null;
  label: string;
};

export type PublicElectionSummary = {
  publishedPollingUnits: number;
  expectedPollingUnits: number;
  unpublishedPollingUnits: number;
  coveragePercent: number;
  totalValidVotes: number;
  totalVotesCast: number;
  leadingParty: {
    partyId: string;
    partyAcronym: string;
    partyName: string;
    votes: number;
    percentage: number;
  } | null;
  primaryContestId: string | null;
  primaryContestName: string | null;
  primaryPosition: string | null;
  primaryConstituency: string | null;
  electionCategory: PublicElectionCategory;
  jurisdictionLabel: string;
  scopeLabel: string;
  defaultLocation: PublicDefaultLocation;
  isSynthetic: boolean;
  hasPublicEvidence: boolean;
};

export type PublicPortalStats = {
  publishedElections: number;
  publishedContests: number;
  distinctPublishedPollingUnits: number;
  publishedSubmissions: number;
  totalValidVotes: number;
  latestPublishedAt: string | null;
};

export type PublicPublishedElection = {
  id: string;
  name: string;
  electionType: ElectionType;
  electionDate: string;
  year: number;
  coverageLevel: CoverageLevel;
  description: string | null;
  publishedContestCount: number;
  latestPublishedAt: string;
  latestUpdatedAt: string;
  summary?: PublicElectionSummary;
};

export type PublicPublishedContest = {
  id: string;
  electionId: string;
  name: string;
  position: string;
  constituency: string | null;
  scopeLevel?: ContestScopeLevel;
  publicationId: string;
  publishedAt: string;
  updatedAt: string;
  includeReportingProgress: boolean;
  includePublicEvidence: boolean;
  version: number;
  publishedPollingUnits?: number;
  expectedPollingUnits?: number;
  totalValidVotes?: number;
  defaultLocation?: PublicDefaultLocation;
  jurisdictionLabel?: string;
  scopeLabel?: string;
};

export type PublicGeoChild = {
  level: PublicGeoLevel;
  id: string;
  name: string;
  code: string | null;
  publishedPollingUnits: number;
  expectedPollingUnits: number | null;
  regionId?: string | null;
  stateId?: string | null;
  stateName?: string | null;
  isFct?: boolean;
};

export type PublicAggregateResult = {
  election: PublicPublishedElection;
  contest: PublicPublishedContest;
  location: {
    level: PublicGeoLevel;
    id: string | null;
    name: string;
    code: string | null;
    breadcrumbs: Array<{ level: PublicGeoLevel; id: string | null; name: string }>;
  };
  publicationStatus: "PUBLISHED";
  partyResults: PublicPartyResult[];
  voterStatistics: PublicVoterStatistics;
  coverage: PublicCoverageStats | null;
  children: PublicGeoChild[];
  /** Direct state breakdown for national-level contests (IReV-style National -> State drill-down). */
  stateChildren?: PublicGeoChild[];
  /** Present only at polling-unit level. */
  pollingUnitResult: {
    submissionId: string;
    submissionReference: string;
    publishedAt: string;
    stateName: string;
    lgaName: string;
    wardName: string;
    pollingUnitName: string;
    pollingUnitCode: string;
  } | null;
  /** Never invent an official winner; null unless uniquely leading with published data. */
  leadingParty: PublicPartyResult | null;
  updatedAt: string;
};

export type PublicEvidenceItem = {
  id: string;
  evidenceType: "EC8A_IMAGE";
  originalFilename: string;
  mimeType: string | null;
  fileSizeBytes: number | null;
  verifiedAt: string | null;
  downloadPath: string;
};

export type PublicSearchResult = {
  total: number;
  page: number;
  pageSize: number;
  elections: PublicPublishedElection[];
  contests: Array<PublicPublishedContest & { electionName: string }>;
  geography: Array<{
    level: Exclude<PublicGeoLevel, "national">;
    id: string;
    name: string;
    code: string | null;
    electionId: string;
    contestId: string;
    electionName: string;
    contestName: string;
    parentLabel?: string | null;
  }>;
};

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
};

export type NotificationList = {
  total: number;
  page: number;
  pageSize: number;
  items: AppNotification[];
};
