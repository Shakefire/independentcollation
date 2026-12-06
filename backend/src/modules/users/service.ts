import { and, asc, count, desc, eq, inArray, like, ne, or, sql } from "drizzle-orm";
import type {
  AccountStatus,
  AuthUser,
  CreateManagedUserRequest,
  CreateManagedUserResponse,
  ManagedRole,
  ManagedUserDto,
  ManagedUserList,
  ManagedUserStats,
  ResetManagedUserPasswordResponse,
  UpdateManagedUserRequest,
} from "@election/api-contracts";
import { createDb } from "../../db/client";
import {
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  userRoles,
  users,
} from "../../db/schema";
import { AppError } from "../../shared/errors";
import { normalizeLoginIdentifier } from "../../shared/security/security-policy";
import { recordAuditEvent } from "../audit/service";
import { db as authDb, findUserByEmailOrLoginId, revokeAllUserSessions } from "../auth/auth.repository";
import {
  generateTemporaryPassword,
  hashTemporaryPassword,
  temporaryPasswordExpiresAt,
} from "./credentials";
import {
  assertTargetWithinActorScope,
  resolveJurisdictionForRole,
  targetFromUserRow,
  type ResolvedJurisdiction,
} from "./jurisdiction";
import { allocateLoginId } from "./login-ids";
import {
  assertCanAssignRole,
  assertCanManageUsers,
  assertNotSelf,
  clampFiltersToActor,
  managedRolesForActor,
} from "./permissions";

type UserRow = typeof users.$inferSelect;

function normalizeStatus(value: string): AccountStatus {
  if (
    value === "active" ||
    value === "inactive" ||
    value === "suspended" ||
    value === "deleted"
  ) {
    return value;
  }
  return "active";
}

async function loadManagedRole(database: D1Database, userId: string): Promise<ManagedRole> {
  const rows = await createDb(database)
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));
  const managed = rows
    .map((r) => r.role)
    .filter((role): role is ManagedRole =>
      role === "STATE_ADMIN" ||
      role === "LGA_ADMIN" ||
      role === "WARD_SUPERVISOR" ||
      role === "POLLING_UNIT_OFFICER",
    );
  if (managed.length !== 1) {
    throw new AppError(404, "NOT_FOUND", "Managed user not found.");
  }
  return managed[0]!;
}

async function loadGeoNames(
  database: D1Database,
  jurisdiction: ResolvedJurisdiction,
): Promise<{
  stateName: string | null;
  lgaName: string | null;
  wardName: string | null;
  pollingUnitName: string | null;
}> {
  const db = createDb(database);
  let stateName: string | null = null;
  let lgaName: string | null = null;
  let wardName: string | null = null;
  let pollingUnitName: string | null = null;

  if (jurisdiction.stateId) {
    const rows = await db
      .select({ name: geoStates.name })
      .from(geoStates)
      .where(eq(geoStates.id, jurisdiction.stateId))
      .limit(1);
    stateName = rows[0]?.name ?? null;
  }
  if (jurisdiction.lgaId) {
    const rows = await db
      .select({ name: geoLgas.name })
      .from(geoLgas)
      .where(eq(geoLgas.id, jurisdiction.lgaId))
      .limit(1);
    lgaName = rows[0]?.name ?? null;
  }
  if (jurisdiction.wardId) {
    const rows = await db
      .select({ name: geoWards.name })
      .from(geoWards)
      .where(eq(geoWards.id, jurisdiction.wardId))
      .limit(1);
    wardName = rows[0]?.name ?? null;
  }
  if (jurisdiction.pollingUnitId) {
    const rows = await db
      .select({ name: geoPollingUnits.name })
      .from(geoPollingUnits)
      .where(eq(geoPollingUnits.id, jurisdiction.pollingUnitId))
      .limit(1);
    pollingUnitName = rows[0]?.name ?? null;
  }

  return { stateName, lgaName, wardName, pollingUnitName };
}

async function toManagedUserDto(database: D1Database, row: UserRow): Promise<ManagedUserDto> {
  const role = await loadManagedRole(database, row.id);
  const names = await loadGeoNames(database, targetFromUserRow(row));
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    phone: row.phone,
    loginId: row.loginId,
    role,
    accountStatus: normalizeStatus(row.accountStatus),
    mustChangePassword: row.mustChangePassword === 1,
    temporaryPasswordExpiresAt: row.temporaryPasswordExpiresAt,
    lastLoginAt: row.lastLoginAt,
    stateId: row.stateId,
    stateName: names.stateName,
    lgaId: row.lgaId,
    lgaName: names.lgaName,
    wardId: row.wardId,
    wardName: names.wardName,
    pollingUnitId: row.pollingUnitId,
    pollingUnitName: names.pollingUnitName,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function getManagedUserRow(database: D1Database, id: string): Promise<UserRow> {
  const rows = await createDb(database).select().from(users).where(eq(users.id, id)).limit(1);
  const row = rows[0];
  if (!row) throw new AppError(404, "NOT_FOUND", "User not found.");
  // Ensure this is a managed (non-super) user with exactly one operational role.
  await loadManagedRole(database, id);
  return row;
}

async function assertActorCanAccessTarget(
  actor: AuthUser,
  actorRole: ReturnType<typeof assertCanManageUsers>,
  targetRow: UserRow,
  targetRole: ManagedRole,
): Promise<void> {
  assertCanAssignRole(actorRole, targetRole);
  assertTargetWithinActorScope(actor, actorRole, targetFromUserRow(targetRow));
}

export async function listManagedUsers(
  database: D1Database,
  actor: AuthUser,
  input: {
    search?: string;
    role?: ManagedRole | "all";
    status?: AccountStatus | "all";
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    pollingUnitId?: string;
    page: number;
    pageSize: number;
  },
): Promise<ManagedUserList> {
  const actorRole = assertCanManageUsers(actor);
  const clamped = clampFiltersToActor(actor, actorRole, {
    stateId: input.stateId,
    lgaId: input.lgaId,
    wardId: input.wardId,
    pollingUnitId: input.pollingUnitId,
  });

  const allowedRoles = managedRolesForActor(actorRole);
  const roleFilter =
    input.role && input.role !== "all"
      ? allowedRoles.includes(input.role)
        ? [input.role]
        : (() => {
            throw new AppError(403, "FORBIDDEN", "You cannot filter by that role.");
          })()
      : [...allowedRoles];

  const db = createDb(database);
  const filters = [
    inArray(userRoles.role, roleFilter),
    ne(userRoles.role, "SUPER_ADMIN"),
  ];

  if (input.status && input.status !== "all") {
    filters.push(eq(users.accountStatus, input.status));
  }
  if (clamped.stateId) filters.push(eq(users.stateId, clamped.stateId));
  if (clamped.lgaId) filters.push(eq(users.lgaId, clamped.lgaId));
  if (clamped.wardId) filters.push(eq(users.wardId, clamped.wardId));
  if (clamped.pollingUnitId) filters.push(eq(users.pollingUnitId, clamped.pollingUnitId));
  if (input.search?.trim()) {
    const term = `%${input.search.trim().toLowerCase()}%`;
    filters.push(
      or(
        like(sql`lower(${users.fullName})`, term),
        like(sql`lower(${users.email})`, term),
        like(sql`lower(${users.loginId})`, term),
      )!,
    );
  }

  const where = and(...filters);
  const totalRow = await db
    .select({ value: count() })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(where);
  const total = totalRow[0]?.value ?? 0;
  const offset = (input.page - 1) * input.pageSize;

  const rows = await db
    .select({ user: users, role: userRoles.role })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(where)
    .orderBy(desc(users.updatedAt), asc(users.fullName))
    .limit(input.pageSize)
    .offset(offset);

  const items = await Promise.all(
    rows.map(async (row) => {
      const dto = await toManagedUserDto(database, row.user);
      return {
        id: dto.id,
        fullName: dto.fullName,
        email: dto.email,
        loginId: dto.loginId,
        role: dto.role,
        accountStatus: dto.accountStatus,
        stateId: dto.stateId,
        stateName: dto.stateName,
        lgaId: dto.lgaId,
        lgaName: dto.lgaName,
        wardId: dto.wardId,
        wardName: dto.wardName,
        pollingUnitId: dto.pollingUnitId,
        pollingUnitName: dto.pollingUnitName,
        lastLoginAt: dto.lastLoginAt,
        updatedAt: dto.updatedAt,
      };
    }),
  );

  return { total, page: input.page, pageSize: input.pageSize, items };
}

export async function getManagedUserStats(
  database: D1Database,
  actor: AuthUser,
): Promise<ManagedUserStats> {
  const actorRole = assertCanManageUsers(actor);
  const clamped = clampFiltersToActor(actor, actorRole, {});
  const allowedRoles = [...managedRolesForActor(actorRole)];

  const filters = [inArray(userRoles.role, allowedRoles)];
  if (clamped.stateId) filters.push(eq(users.stateId, clamped.stateId));
  if (clamped.lgaId) filters.push(eq(users.lgaId, clamped.lgaId));
  if (clamped.wardId) filters.push(eq(users.wardId, clamped.wardId));

  const db = createDb(database);
  const rows = await db
    .select({
      role: userRoles.role,
      status: users.accountStatus,
      value: count(),
    })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(and(...filters))
    .groupBy(userRoles.role, users.accountStatus);

  const byStatus: Record<AccountStatus, number> = {
    active: 0,
    inactive: 0,
    suspended: 0,
    deleted: 0,
  };
  const byRole: Record<ManagedRole, number> = {
    STATE_ADMIN: 0,
    LGA_ADMIN: 0,
    WARD_SUPERVISOR: 0,
    POLLING_UNIT_OFFICER: 0,
  };
  let total = 0;
  for (const row of rows) {
    const status = normalizeStatus(row.status);
    const role = row.role as ManagedRole;
    byStatus[status] += row.value;
    if (role in byRole) byRole[role] += row.value;
    total += row.value;
  }
  return { total, byStatus, byRole };
}

export async function getManagedUser(
  database: D1Database,
  actor: AuthUser,
  userId: string,
): Promise<ManagedUserDto> {
  const actorRole = assertCanManageUsers(actor);
  const row = await getManagedUserRow(database, userId);
  const role = await loadManagedRole(database, userId);
  await assertActorCanAccessTarget(actor, actorRole, row, role);
  return toManagedUserDto(database, row);
}

export async function createManagedUser(
  database: D1Database,
  actor: AuthUser,
  input: CreateManagedUserRequest,
): Promise<CreateManagedUserResponse> {
  const actorRole = assertCanManageUsers(actor);
  assertCanAssignRole(actorRole, input.role);

  const jurisdiction = await resolveJurisdictionForRole(database, input.role, input);
  assertTargetWithinActorScope(actor, actorRole, jurisdiction);

  const email = normalizeLoginIdentifier(input.email);
  const existing = await findUserByEmailOrLoginId(authDb(database), email);
  if (existing) {
    throw new AppError(409, "EMAIL_IN_USE", "An account with this email already exists.");
  }

  const temporaryPassword = generateTemporaryPassword();
  const expiresAt = temporaryPasswordExpiresAt();
  const loginId = await allocateLoginId(database, input.role, jurisdiction);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  try {
    await createDb(database).insert(users).values({
      id,
      fullName: input.fullName.trim().replace(/\s+/g, " "),
      email,
      passwordHash: await hashTemporaryPassword(temporaryPassword),
      accountStatus: "active",
      loginId,
      phone:
        input.phone === undefined || input.phone === null ? null : input.phone.trim() || null,
      mustChangePassword: 1,
      temporaryPasswordExpiresAt: expiresAt,
      lastLoginAt: null,
      stateId: jurisdiction.stateId,
      lgaId: jurisdiction.lgaId,
      wardId: jurisdiction.wardId,
      pollingUnitId: jurisdiction.pollingUnitId,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("login_id") || message.toLowerCase().includes("unique")) {
      // Retry once with a fresh login id on rare unique race.
      const retryLoginId = await allocateLoginId(database, input.role, jurisdiction);
      await createDb(database).insert(users).values({
        id,
        fullName: input.fullName.trim().replace(/\s+/g, " "),
        email,
        passwordHash: await hashTemporaryPassword(temporaryPassword),
        accountStatus: "active",
        loginId: retryLoginId,
        phone:
          input.phone === undefined || input.phone === null ? null : input.phone.trim() || null,
        mustChangePassword: 1,
        temporaryPasswordExpiresAt: expiresAt,
        lastLoginAt: null,
        stateId: jurisdiction.stateId,
        lgaId: jurisdiction.lgaId,
        wardId: jurisdiction.wardId,
        pollingUnitId: jurisdiction.pollingUnitId,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      throw error;
    }
  }

  await createDb(database).insert(userRoles).values({
    id: crypto.randomUUID(),
    userId: id,
    role: input.role,
    createdAt: now,
  });

  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "user.created",
    resourceType: "user",
    resourceId: id,
    outcome: "success",
    detail: {
      role: input.role,
      loginId,
      jurisdiction,
      email,
    },
  });

  try {
    const { createNotification } = await import("../notifications/service");
    await createNotification(database, {
      userId: id,
      type: "account.created",
      title: "Account created",
      body: "Your Independent Collation account was created. Sign in with the temporary password provided by your administrator and change it immediately.",
      entityType: "user",
      entityId: id,
    });
  } catch {
    // Notification failure must not roll back account creation.
  }

  const user = await toManagedUserDto(database, (await getManagedUserRow(database, id)));
  return { user, temporaryPassword, temporaryPasswordExpiresAt: expiresAt };
}

export async function updateManagedUser(
  database: D1Database,
  actor: AuthUser,
  userId: string,
  input: UpdateManagedUserRequest,
): Promise<ManagedUserDto> {
  const actorRole = assertCanManageUsers(actor);
  assertNotSelf(actor, userId, "modify");
  const existing = await getManagedUserRow(database, userId);
  const currentRole = await loadManagedRole(database, userId);
  await assertActorCanAccessTarget(actor, actorRole, existing, currentRole);

  const nextRole = input.role ?? currentRole;
  assertCanAssignRole(actorRole, nextRole);

  const geoInput = {
    stateId: input.stateId !== undefined ? input.stateId : existing.stateId,
    lgaId: input.lgaId !== undefined ? input.lgaId : existing.lgaId,
    wardId: input.wardId !== undefined ? input.wardId : existing.wardId,
    pollingUnitId:
      input.pollingUnitId !== undefined ? input.pollingUnitId : existing.pollingUnitId,
  };
  const jurisdiction =
    input.role !== undefined ||
    input.stateId !== undefined ||
    input.lgaId !== undefined ||
    input.wardId !== undefined ||
    input.pollingUnitId !== undefined
      ? await resolveJurisdictionForRole(database, nextRole, geoInput)
      : targetFromUserRow(existing);

  assertTargetWithinActorScope(actor, actorRole, jurisdiction);

  let nextEmail = existing.email;
  if (input.email !== undefined) {
    nextEmail = normalizeLoginIdentifier(input.email);
    if (nextEmail !== existing.email) {
      const clash = await findUserByEmailOrLoginId(authDb(database), nextEmail);
      if (clash && clash.id !== userId) {
        throw new AppError(409, "EMAIL_IN_USE", "An account with this email already exists.");
      }
    }
  }

  const nextName =
    input.fullName !== undefined
      ? input.fullName.trim().replace(/\s+/g, " ")
      : existing.fullName;
  const nextPhone =
    input.phone === undefined
      ? existing.phone
      : input.phone === null
        ? null
        : input.phone.trim() || null;

  const now = new Date().toISOString();
  const roleChanged = nextRole !== currentRole;
  const jurisdictionChanged =
    jurisdiction.stateId !== existing.stateId ||
    jurisdiction.lgaId !== existing.lgaId ||
    jurisdiction.wardId !== existing.wardId ||
    jurisdiction.pollingUnitId !== existing.pollingUnitId;

  await createDb(database)
    .update(users)
    .set({
      fullName: nextName,
      email: nextEmail,
      phone: nextPhone,
      stateId: jurisdiction.stateId,
      lgaId: jurisdiction.lgaId,
      wardId: jurisdiction.wardId,
      pollingUnitId: jurisdiction.pollingUnitId,
      updatedAt: now,
    })
    .where(eq(users.id, userId));

  if (roleChanged) {
    await createDb(database).delete(userRoles).where(eq(userRoles.userId, userId));
    await createDb(database).insert(userRoles).values({
      id: crypto.randomUUID(),
      userId,
      role: nextRole,
      createdAt: now,
    });
  }

  if (roleChanged || jurisdictionChanged) {
    await revokeAllUserSessions(authDb(database), userId);
  }

  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "user.updated",
    resourceType: "user",
    resourceId: userId,
    outcome: "success",
    detail: {
      previous: {
        fullName: existing.fullName,
        email: existing.email,
        phone: existing.phone,
        role: currentRole,
        jurisdiction: targetFromUserRow(existing),
      },
      next: {
        fullName: nextName,
        email: nextEmail,
        phone: nextPhone,
        role: nextRole,
        jurisdiction,
      },
    },
  });

  if (roleChanged) {
    await recordAuditEvent(database, {
      actorUserId: actor.id,
      action: "user.role_changed",
      resourceType: "user",
      resourceId: userId,
      outcome: "success",
      detail: { previous: currentRole, next: nextRole },
    });
  }
  if (jurisdictionChanged) {
    await recordAuditEvent(database, {
      actorUserId: actor.id,
      action: "user.jurisdiction_changed",
      resourceType: "user",
      resourceId: userId,
      outcome: "success",
      detail: {
        previous: targetFromUserRow(existing),
        next: jurisdiction,
      },
    });
  }

  return toManagedUserDto(database, await getManagedUserRow(database, userId));
}

async function setAccountStatus(
  database: D1Database,
  actor: AuthUser,
  userId: string,
  nextStatus: AccountStatus,
  opts: {
    verb: string;
    auditAction: string;
    allowedFrom: AccountStatus[];
    revokeSessions: boolean;
  },
): Promise<ManagedUserDto> {
  const actorRole = assertCanManageUsers(actor);
  assertNotSelf(actor, userId, opts.verb);
  const existing = await getManagedUserRow(database, userId);
  const role = await loadManagedRole(database, userId);
  await assertActorCanAccessTarget(actor, actorRole, existing, role);

  const current = normalizeStatus(existing.accountStatus);
  if (!opts.allowedFrom.includes(current)) {
    throw new AppError(
      409,
      "CONFLICT",
      `Cannot ${opts.verb} a user with status ${current}.`,
    );
  }
  if (current === nextStatus) {
    return toManagedUserDto(database, existing);
  }

  const now = new Date().toISOString();
  await createDb(database)
    .update(users)
    .set({ accountStatus: nextStatus, updatedAt: now })
    .where(eq(users.id, userId));

  if (opts.revokeSessions) {
    await revokeAllUserSessions(authDb(database), userId);
  }

  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: opts.auditAction,
    resourceType: "user",
    resourceId: userId,
    outcome: "success",
    detail: { previousStatus: current, nextStatus },
  });

  return toManagedUserDto(database, await getManagedUserRow(database, userId));
}

export async function activateManagedUser(database: D1Database, actor: AuthUser, userId: string) {
  return setAccountStatus(database, actor, userId, "active", {
    verb: "activate",
    auditAction: "user.activated",
    allowedFrom: ["inactive"],
    revokeSessions: false,
  });
}

export async function deactivateManagedUser(
  database: D1Database,
  actor: AuthUser,
  userId: string,
) {
  return setAccountStatus(database, actor, userId, "inactive", {
    verb: "deactivate",
    auditAction: "user.deactivated",
    allowedFrom: ["active"],
    revokeSessions: true,
  });
}

export async function suspendManagedUser(database: D1Database, actor: AuthUser, userId: string) {
  return setAccountStatus(database, actor, userId, "suspended", {
    verb: "suspend",
    auditAction: "user.suspended",
    allowedFrom: ["active", "inactive"],
    revokeSessions: true,
  });
}

export async function restoreManagedUser(database: D1Database, actor: AuthUser, userId: string) {
  return setAccountStatus(database, actor, userId, "active", {
    verb: "restore",
    auditAction: "user.restored",
    allowedFrom: ["suspended"],
    revokeSessions: false,
  });
}

export async function deleteManagedUser(database: D1Database, actor: AuthUser, userId: string) {
  return setAccountStatus(database, actor, userId, "deleted", {
    verb: "delete",
    auditAction: "user.deleted",
    allowedFrom: ["active", "inactive", "suspended"],
    revokeSessions: true,
  });
}

export async function undeleteManagedUser(database: D1Database, actor: AuthUser, userId: string) {
  return setAccountStatus(database, actor, userId, "active", {
    verb: "undelete",
    auditAction: "user.undeleted",
    allowedFrom: ["deleted"],
    revokeSessions: false,
  });
}

export async function resetManagedUserPassword(
  database: D1Database,
  actor: AuthUser,
  userId: string,
): Promise<ResetManagedUserPasswordResponse> {
  const actorRole = assertCanManageUsers(actor);
  assertNotSelf(actor, userId, "reset the password of");
  const existing = await getManagedUserRow(database, userId);
  const role = await loadManagedRole(database, userId);
  await assertActorCanAccessTarget(actor, actorRole, existing, role);

  if (normalizeStatus(existing.accountStatus) === "deleted") {
    throw new AppError(409, "CONFLICT", "Cannot reset password for a deleted user.");
  }

  const temporaryPassword = generateTemporaryPassword();
  const expiresAt = temporaryPasswordExpiresAt();
  const now = new Date().toISOString();

  await createDb(database)
    .update(users)
    .set({
      passwordHash: await hashTemporaryPassword(temporaryPassword),
      mustChangePassword: 1,
      temporaryPasswordExpiresAt: expiresAt,
      updatedAt: now,
    })
    .where(eq(users.id, userId));

  await revokeAllUserSessions(authDb(database), userId);

  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: "user.password_reset",
    resourceType: "user",
    resourceId: userId,
    outcome: "success",
    detail: { temporaryPasswordExpiresAt: expiresAt },
  });

  const { createNotification } = await import("../notifications/service");
  await createNotification(database, {
    userId,
    type: "PASSWORD_RESET",
    title: "Password reset by administrator",
    body: "An administrator reset your password. Sign in with the temporary password and change it immediately.",
    entityType: "user",
    entityId: userId,
  });

  return {
    user: await toManagedUserDto(database, await getManagedUserRow(database, userId)),
    temporaryPassword,
    temporaryPasswordExpiresAt: expiresAt,
  };
}
