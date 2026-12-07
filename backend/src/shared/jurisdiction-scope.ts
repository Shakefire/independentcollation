import type { AuthUser, Role } from "@election/api-contracts";
import { AppError } from "./errors";

export type GeoFilter = {
  stateId?: string;
  lgaId?: string;
  wardId?: string;
  pollingUnitId?: string;
  level?: "national" | "region" | "state" | "lga" | "ward" | "polling_unit";
  regionId?: string;
};

const ADMIN_ROLES: Role[] = [
  "SUPER_ADMIN",
  "STATE_ADMIN",
  "LGA_ADMIN",
  "WARD_SUPERVISOR",
];

export function assertAdminViewer(actor: AuthUser): Role {
  const role = actor.roles.find((r) => ADMIN_ROLES.includes(r));
  if (!role) {
    throw new AppError(403, "FORBIDDEN", "Administrator role required.");
  }
  return role;
}

/**
 * Force client-supplied geography filters into the actor's assignment.
 * SUPER_ADMIN may query any scope. Other roles cannot escape their assignment.
 */
export function clampGeoFilterToActor(actor: AuthUser, requested: GeoFilter): GeoFilter {
  const role = assertAdminViewer(actor);
  if (role === "SUPER_ADMIN") return { ...requested };

  if (role === "STATE_ADMIN") {
    if (!actor.assignedStateId) {
      throw new AppError(403, "JURISDICTION_REQUIRED", "State assignment is required.");
    }
    if (requested.stateId && requested.stateId !== actor.assignedStateId) {
      throw new AppError(403, "FORBIDDEN", "You cannot query another state.");
    }
    return {
      ...requested,
      stateId: actor.assignedStateId,
      level: requested.level && requested.level !== "national" ? requested.level : "state",
    };
  }

  if (role === "LGA_ADMIN") {
    if (!actor.assignedStateId || !actor.assignedLgaId) {
      throw new AppError(403, "JURISDICTION_REQUIRED", "LGA assignment is required.");
    }
    if (requested.lgaId && requested.lgaId !== actor.assignedLgaId) {
      throw new AppError(403, "FORBIDDEN", "You cannot query another LGA.");
    }
    if (requested.stateId && requested.stateId !== actor.assignedStateId) {
      throw new AppError(403, "FORBIDDEN", "You cannot query another state.");
    }
    return {
      ...requested,
      stateId: actor.assignedStateId,
      lgaId: actor.assignedLgaId,
      level: requested.level === "ward" || requested.level === "polling_unit"
        ? requested.level
        : "lga",
    };
  }

  // WARD_SUPERVISOR
  if (!actor.assignedStateId || !actor.assignedLgaId || !actor.assignedWardId) {
    throw new AppError(403, "JURISDICTION_REQUIRED", "Ward assignment is required.");
  }
  if (requested.wardId && requested.wardId !== actor.assignedWardId) {
    throw new AppError(403, "FORBIDDEN", "You cannot query another ward.");
  }
  return {
    ...requested,
    stateId: actor.assignedStateId,
    lgaId: actor.assignedLgaId,
    wardId: actor.assignedWardId,
    level: requested.level === "polling_unit" ? "polling_unit" : "ward",
  };
}

export async function assertPuInActorScope(
  database: D1Database,
  actor: AuthUser,
  pollingUnitId: string,
): Promise<void> {
  const role = assertAdminViewer(actor);
  if (role === "SUPER_ADMIN") return;

  const row = await database
    .prepare(
      `SELECT pu.id AS id, w.id AS wardId, l.id AS lgaId, s.id AS stateId
       FROM geo_polling_units pu
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE pu.id = ?`,
    )
    .bind(pollingUnitId)
    .first<{ id: string; wardId: string; lgaId: string; stateId: string }>();

  if (!row) throw new AppError(404, "NOT_FOUND", "Polling unit not found.");

  if (role === "STATE_ADMIN" && row.stateId !== actor.assignedStateId) {
    throw new AppError(403, "FORBIDDEN", "Submission is outside your state.");
  }
  if (role === "LGA_ADMIN" && row.lgaId !== actor.assignedLgaId) {
    throw new AppError(403, "FORBIDDEN", "Submission is outside your LGA.");
  }
  if (role === "WARD_SUPERVISOR" && row.wardId !== actor.assignedWardId) {
    throw new AppError(403, "FORBIDDEN", "Submission is outside your ward.");
  }
}
