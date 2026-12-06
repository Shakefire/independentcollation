import type { AuthUser, ManagedRole, Role } from "@election/api-contracts";
import { createDb } from "../../db/client";
import { geoStates } from "../../db/schema";
import { AppError } from "../../shared/errors";
import {
  db as authDb,
  resolveLgaAncestry,
  resolvePollingUnitAncestry,
  resolveWardAncestry,
} from "../auth/auth.repository";
import { eq } from "drizzle-orm";

export type ResolvedJurisdiction = {
  stateId: string | null;
  lgaId: string | null;
  wardId: string | null;
  pollingUnitId: string | null;
};

/**
 * Resolve and validate geography for a managed role.
 * Fills parent ids from the leaf assignment and rejects incomplete/contradictory chains.
 */
export async function resolveJurisdictionForRole(
  database: D1Database,
  role: ManagedRole,
  input: {
    stateId?: string | null;
    lgaId?: string | null;
    wardId?: string | null;
    pollingUnitId?: string | null;
  },
): Promise<ResolvedJurisdiction> {
  const databaseClient = authDb(database);

  if (role === "STATE_ADMIN") {
    if (!input.stateId) {
      throw new AppError(400, "VALIDATION_ERROR", "Select a state for State Admin.");
    }
    const state = await createDb(database)
      .select({ id: geoStates.id })
      .from(geoStates)
      .where(eq(geoStates.id, input.stateId))
      .limit(1);
    if (!state[0]) throw new AppError(400, "VALIDATION_ERROR", "Select a valid state.");
    return { stateId: input.stateId, lgaId: null, wardId: null, pollingUnitId: null };
  }

  if (role === "LGA_ADMIN") {
    if (!input.lgaId) {
      throw new AppError(400, "VALIDATION_ERROR", "Select an LGA for LGA Admin.");
    }
    const ancestry = await resolveLgaAncestry(databaseClient, input.lgaId);
    if (!ancestry) throw new AppError(400, "VALIDATION_ERROR", "Select a valid LGA.");
    if (input.stateId && input.stateId !== ancestry.stateId) {
      throw new AppError(400, "VALIDATION_ERROR", "LGA does not belong to the selected state.");
    }
    return {
      stateId: ancestry.stateId,
      lgaId: ancestry.lgaId,
      wardId: null,
      pollingUnitId: null,
    };
  }

  if (role === "WARD_SUPERVISOR") {
    if (!input.wardId) {
      throw new AppError(400, "VALIDATION_ERROR", "Select a ward for Ward Supervisor.");
    }
    const ancestry = await resolveWardAncestry(databaseClient, input.wardId);
    if (!ancestry) throw new AppError(400, "VALIDATION_ERROR", "Select a valid ward.");
    if (input.lgaId && input.lgaId !== ancestry.lgaId) {
      throw new AppError(400, "VALIDATION_ERROR", "Ward does not belong to the selected LGA.");
    }
    if (input.stateId && input.stateId !== ancestry.stateId) {
      throw new AppError(400, "VALIDATION_ERROR", "Ward does not belong to the selected state.");
    }
    return {
      stateId: ancestry.stateId,
      lgaId: ancestry.lgaId,
      wardId: ancestry.wardId,
      pollingUnitId: null,
    };
  }

  // POLLING_UNIT_OFFICER
  if (!input.pollingUnitId) {
    throw new AppError(400, "VALIDATION_ERROR", "Select a polling unit for Polling Unit Officer.");
  }
  const ancestry = await resolvePollingUnitAncestry(databaseClient, input.pollingUnitId);
  if (!ancestry) throw new AppError(400, "VALIDATION_ERROR", "Select a valid polling unit.");
  if (input.wardId && input.wardId !== ancestry.wardId) {
    throw new AppError(400, "VALIDATION_ERROR", "Polling unit does not belong to the selected ward.");
  }
  if (input.lgaId && input.lgaId !== ancestry.lgaId) {
    throw new AppError(400, "VALIDATION_ERROR", "Polling unit does not belong to the selected LGA.");
  }
  if (input.stateId && input.stateId !== ancestry.stateId) {
    throw new AppError(400, "VALIDATION_ERROR", "Polling unit does not belong to the selected state.");
  }
  return ancestry;
}

/** Ensure the target jurisdiction sits inside the actor's assignment. */
export function assertTargetWithinActorScope(
  actor: AuthUser,
  actorRole: Role,
  target: ResolvedJurisdiction,
): void {
  if (actorRole === "SUPER_ADMIN") return;

  if (actorRole === "STATE_ADMIN") {
    if (!actor.assignedStateId || target.stateId !== actor.assignedStateId) {
      throw new AppError(403, "FORBIDDEN", "You cannot manage users outside your state.");
    }
    return;
  }

  if (actorRole === "LGA_ADMIN") {
    if (!actor.assignedLgaId || target.lgaId !== actor.assignedLgaId) {
      throw new AppError(403, "FORBIDDEN", "You cannot manage users outside your LGA.");
    }
    return;
  }

  if (actorRole === "WARD_SUPERVISOR") {
    if (!actor.assignedWardId || target.wardId !== actor.assignedWardId) {
      throw new AppError(403, "FORBIDDEN", "You cannot manage users outside your ward.");
    }
    return;
  }

  throw new AppError(403, "FORBIDDEN", "Your role cannot manage users.");
}

export function targetFromUserRow(row: {
  stateId: string | null;
  lgaId: string | null;
  wardId: string | null;
  pollingUnitId: string | null;
}): ResolvedJurisdiction {
  return {
    stateId: row.stateId,
    lgaId: row.lgaId,
    wardId: row.wardId,
    pollingUnitId: row.pollingUnitId,
  };
}
