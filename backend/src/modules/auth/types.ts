import type { AccountStatus, AuthUser, Role } from "@election/api-contracts";

export type PublicUser = AuthUser;

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
};

export type JurisdictionAssignment = {
  stateId: string | null;
  stateName: string | null;
  lgaId: string | null;
  lgaName: string | null;
  wardId: string | null;
  wardName: string | null;
  pollingUnitId: string | null;
  pollingUnitName: string | null;
};

export type AccountRecord = {
  id: string;
  fullName: string;
  email: string;
  loginId: string | null;
  passwordHash: string;
  accountStatus: AccountStatus;
  roles: Role[];
  mustChangePassword: boolean;
  jurisdiction: JurisdictionAssignment;
};

export type GeographyTarget = {
  stateId?: string | null;
  lgaId?: string | null;
  wardId?: string | null;
  pollingUnitId?: string | null;
};
