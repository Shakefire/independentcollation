import type { AuthUser, Role } from "@election/api-contracts";
import { AppError } from "../../shared/errors";
import { resolveOperationalRole } from "../auth/jurisdiction.service";
import { loadPollingUnitAncestry } from "../results/eligibility";
import { assertPuoActor } from "../results/eligibility";

export function assertActiveAccount(actor: AuthUser): void {
  if (actor.accountStatus !== "active") {
    throw new AppError(403, "FORBIDDEN", "Account is not active.");
  }
}

/** PUO may mutate evidence only for their own submission at their assigned PU. */
export function assertPuoOwnsSubmission(
  actor: AuthUser,
  submission: { submittedByUserId: string; pollingUnitId: string; status: string },
): string {
  const { pollingUnitId } = assertPuoActor(actor);
  if (submission.status === "DELETED") {
    throw new AppError(409, "CONFLICT", "Cannot attach evidence to a deleted submission.");
  }
  if (submission.submittedByUserId !== actor.id || submission.pollingUnitId !== pollingUnitId) {
    throw new AppError(403, "FORBIDDEN", "You cannot manage evidence for this submission.");
  }
  return pollingUnitId;
}

/**
 * Metadata/download access:
 * - PUO: own PU submissions
 * - SUPER_ADMIN: all
 * - STATE/LGA/WARD: within assigned jurisdiction ancestry of the submission PU
 */
export async function assertCanViewEvidence(
  database: D1Database,
  actor: AuthUser,
  submission: { submittedByUserId: string; pollingUnitId: string },
): Promise<void> {
  assertActiveAccount(actor);
  const role = resolveOperationalRole(actor.roles) as Role;

  if (role === "SUPER_ADMIN") return;

  if (role === "POLLING_UNIT_OFFICER") {
    if (
      submission.submittedByUserId !== actor.id ||
      submission.pollingUnitId !== actor.assignedPollingUnitId
    ) {
      throw new AppError(403, "FORBIDDEN", "You cannot view this evidence.");
    }
    return;
  }

  const ancestry = await loadPollingUnitAncestry(database, submission.pollingUnitId);

  if (role === "STATE_ADMIN") {
    if (!actor.assignedStateId || ancestry.stateId !== actor.assignedStateId) {
      throw new AppError(403, "FORBIDDEN", "Evidence is outside your state.");
    }
    return;
  }
  if (role === "LGA_ADMIN") {
    if (!actor.assignedLgaId || ancestry.lgaId !== actor.assignedLgaId) {
      throw new AppError(403, "FORBIDDEN", "Evidence is outside your LGA.");
    }
    return;
  }
  if (role === "WARD_SUPERVISOR") {
    if (!actor.assignedWardId || ancestry.wardId !== actor.assignedWardId) {
      throw new AppError(403, "FORBIDDEN", "Evidence is outside your ward.");
    }
    return;
  }

  throw new AppError(403, "FORBIDDEN", "You cannot view this evidence.");
}

export function assertSuperAdmin(actor: AuthUser): void {
  assertActiveAccount(actor);
  if (resolveOperationalRole(actor.roles) !== "SUPER_ADMIN") {
    throw new AppError(403, "FORBIDDEN", "Only Super Admin can perform this evidence action.");
  }
}
