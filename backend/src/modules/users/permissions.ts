import type { AuthUser, ManagedRole, Role } from "@election/api-contracts";
import { AppError } from "../../shared/errors";
import { resolveOperationalRole } from "../auth/jurisdiction.service";

const MANAGEABLE_BY: Record<Role, readonly ManagedRole[]> = {
  SUPER_ADMIN: ["STATE_ADMIN", "LGA_ADMIN", "WARD_SUPERVISOR", "POLLING_UNIT_OFFICER"],
  STATE_ADMIN: ["LGA_ADMIN", "WARD_SUPERVISOR", "POLLING_UNIT_OFFICER"],
  LGA_ADMIN: ["WARD_SUPERVISOR", "POLLING_UNIT_OFFICER"],
  WARD_SUPERVISOR: ["POLLING_UNIT_OFFICER"],
  POLLING_UNIT_OFFICER: [],
};

export function actorOperationalRole(actor: AuthUser): Role {
  const role = resolveOperationalRole(actor.roles);
  if (!role) {
    throw new AppError(403, "FORBIDDEN", "Conflicting or missing role assignments.");
  }
  return role;
}

export function assertCanManageUsers(actor: AuthUser): Role {
  const role = actorOperationalRole(actor);
  if (MANAGEABLE_BY[role].length === 0) {
    throw new AppError(403, "FORBIDDEN", "Your role cannot manage users.");
  }
  return role;
}

export function assertCanAssignRole(actorRole: Role, targetRole: ManagedRole): void {
  if (!MANAGEABLE_BY[actorRole].includes(targetRole)) {
    throw new AppError(403, "FORBIDDEN", `You cannot assign or manage the ${targetRole} role.`);
  }
}

export function managedRolesForActor(actorRole: Role): readonly ManagedRole[] {
  return MANAGEABLE_BY[actorRole];
}

export function assertNotSelf(actor: AuthUser, targetUserId: string, action: string): void {
  if (actor.id === targetUserId) {
    throw new AppError(403, "FORBIDDEN", `You cannot ${action} your own account.`);
  }
}

export type JurisdictionClamp = {
  stateId?: string | null;
  lgaId?: string | null;
  wardId?: string | null;
  pollingUnitId?: string | null;
};

/**
 * Force list/search filters inside the actor's jurisdiction.
 * Query params cannot escape the clamped scope.
 */
export function clampFiltersToActor(
  actor: AuthUser,
  actorRole: Role,
  filters: JurisdictionClamp,
): JurisdictionClamp {
  if (actorRole === "SUPER_ADMIN") return filters;

  if (actorRole === "STATE_ADMIN") {
    if (!actor.assignedStateId) {
      throw new AppError(403, "JURISDICTION_REQUIRED", "A state assignment is required.");
    }
    if (filters.stateId && filters.stateId !== actor.assignedStateId) {
      throw new AppError(403, "FORBIDDEN", "You cannot query users outside your state.");
    }
    return { ...filters, stateId: actor.assignedStateId };
  }

  if (actorRole === "LGA_ADMIN") {
    if (!actor.assignedLgaId || !actor.assignedStateId) {
      throw new AppError(403, "JURISDICTION_REQUIRED", "An LGA assignment is required.");
    }
    if (filters.lgaId && filters.lgaId !== actor.assignedLgaId) {
      throw new AppError(403, "FORBIDDEN", "You cannot query users outside your LGA.");
    }
    if (filters.stateId && filters.stateId !== actor.assignedStateId) {
      throw new AppError(403, "FORBIDDEN", "You cannot query users outside your state.");
    }
    return {
      ...filters,
      stateId: actor.assignedStateId,
      lgaId: actor.assignedLgaId,
    };
  }

  if (actorRole === "WARD_SUPERVISOR") {
    if (!actor.assignedWardId || !actor.assignedLgaId || !actor.assignedStateId) {
      throw new AppError(403, "JURISDICTION_REQUIRED", "A ward assignment is required.");
    }
    if (filters.wardId && filters.wardId !== actor.assignedWardId) {
      throw new AppError(403, "FORBIDDEN", "You cannot query users outside your ward.");
    }
    return {
      ...filters,
      stateId: actor.assignedStateId,
      lgaId: actor.assignedLgaId,
      wardId: actor.assignedWardId,
    };
  }

  throw new AppError(403, "FORBIDDEN", "Your role cannot manage users.");
}
