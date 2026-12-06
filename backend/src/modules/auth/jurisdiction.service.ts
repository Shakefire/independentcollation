import type { Role } from "@election/api-contracts";
import { AppError } from "../../shared/errors";
import {
  db,
  resolveLgaAncestry,
  resolvePollingUnitAncestry,
  resolveWardAncestry,
} from "./auth.repository";
import type { GeographyTarget, JurisdictionAssignment, PublicUser } from "./types";

/**
 * Resolve the operational role used for jurisdiction checks.
 * SUPER_ADMIN always wins. Multiple non-super roles fail closed.
 */
export function resolveOperationalRole(roles: Role[]): Role | null {
  if (roles.includes("SUPER_ADMIN")) return "SUPER_ADMIN";
  if (roles.length === 1) return roles[0] ?? null;
  if (roles.length === 0) return null;
  return null;
}

export function assertRoleAssignmentConsistent(
  role: Role,
  assignment: JurisdictionAssignment,
): void {
  if (role === "SUPER_ADMIN") return;
  if (role === "STATE_ADMIN" && !assignment.stateId) {
    throw new AppError(403, "JURISDICTION_REQUIRED", "A state assignment is required.");
  }
  if (role === "LGA_ADMIN" && !assignment.lgaId) {
    throw new AppError(403, "JURISDICTION_REQUIRED", "An LGA assignment is required.");
  }
  if (role === "WARD_SUPERVISOR" && !assignment.wardId) {
    throw new AppError(403, "JURISDICTION_REQUIRED", "A ward assignment is required.");
  }
  if (role === "POLLING_UNIT_OFFICER" && !assignment.pollingUnitId) {
    throw new AppError(403, "JURISDICTION_REQUIRED", "A polling unit assignment is required.");
  }
}

export async function assertCanAccessGeography(
  database: D1Database,
  user: PublicUser,
  target: GeographyTarget,
): Promise<void> {
  const role = resolveOperationalRole(user.roles);
  if (!role) {
    throw new AppError(403, "FORBIDDEN", "Conflicting or missing role assignments.");
  }
  if (role === "SUPER_ADMIN") return;

  const assignment = userJurisdiction(user);
  assertRoleAssignmentConsistent(role, assignment);

  const databaseClient = db(database);
  const resolved = await resolveTargetAncestry(databaseClient, target);
  if (!resolved) {
    throw new AppError(403, "FORBIDDEN", "You do not have access to this geography.");
  }

  switch (role) {
    case "STATE_ADMIN":
      if (resolved.stateId !== assignment.stateId) {
        throw new AppError(403, "FORBIDDEN", "You do not have access to this geography.");
      }
      return;
    case "LGA_ADMIN":
      if (resolved.lgaId !== assignment.lgaId) {
        throw new AppError(403, "FORBIDDEN", "You do not have access to this geography.");
      }
      return;
    case "WARD_SUPERVISOR":
      if (resolved.wardId !== assignment.wardId) {
        throw new AppError(403, "FORBIDDEN", "You do not have access to this geography.");
      }
      return;
    case "POLLING_UNIT_OFFICER":
      if (resolved.pollingUnitId !== assignment.pollingUnitId) {
        throw new AppError(403, "FORBIDDEN", "You do not have access to this geography.");
      }
      return;
    default:
      throw new AppError(403, "FORBIDDEN", "You do not have access to this geography.");
  }
}

function userJurisdiction(user: PublicUser): JurisdictionAssignment {
  return {
    stateId: user.assignedStateId ?? null,
    stateName: user.assignedStateName ?? null,
    lgaId: user.assignedLgaId ?? null,
    lgaName: user.assignedLgaName ?? null,
    wardId: user.assignedWardId ?? null,
    wardName: user.assignedWardName ?? null,
    pollingUnitId: user.assignedPollingUnitId ?? null,
    pollingUnitName: user.assignedPollingUnitName ?? null,
  };
}

async function resolveTargetAncestry(
  database: ReturnType<typeof db>,
  target: GeographyTarget,
): Promise<{
  stateId: string | null;
  lgaId: string | null;
  wardId: string | null;
  pollingUnitId: string | null;
} | null> {
  if (target.pollingUnitId) {
    const ancestry = await resolvePollingUnitAncestry(database, target.pollingUnitId);
    if (!ancestry) return null;
    return ancestry;
  }
  if (target.wardId) {
    const ancestry = await resolveWardAncestry(database, target.wardId);
    if (!ancestry) return null;
    return { ...ancestry, pollingUnitId: null };
  }
  if (target.lgaId) {
    const ancestry = await resolveLgaAncestry(database, target.lgaId);
    if (!ancestry) return null;
    return { ...ancestry, wardId: null, pollingUnitId: null };
  }
  if (target.stateId) {
    return { stateId: target.stateId, lgaId: null, wardId: null, pollingUnitId: null };
  }
  return null;
}
