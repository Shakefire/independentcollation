import { eq } from "drizzle-orm";
import type { Role } from "@election/api-contracts";
import { users, userRoles } from "../../db/schema";
import { AppError } from "../../shared/errors";
import { hashPassword } from "../../shared/security/password-hashing";
import {
  assertPasswordPolicy,
  normalizeLoginIdentifier,
} from "../../shared/security/security-policy";
import { recordAuditEvent } from "../audit/service";
import {
  db,
  findUserByEmailOrLoginId,
  findUserById,
  loadAccountRecord,
} from "./auth.repository";
import { resolveOperationalRole } from "./jurisdiction.service";
import { verifyCredentials } from "./password.service";
import { assertNotRateLimited, recordAuthAttempt } from "./rate-limit.service";
import {
  authenticateAccessToken as authenticateAccessTokenSession,
  authenticateRefreshToken,
  issueSession,
  logoutAllSessions,
  logoutSession,
  rotateSession,
} from "./session.service";
import type { AccountRecord, PublicUser, SessionTokens } from "./types";

const assignableRoles: readonly Role[] = [
  "SUPER_ADMIN",
  "STATE_ADMIN",
  "LGA_ADMIN",
  "WARD_SUPERVISOR",
  "POLLING_UNIT_OFFICER",
];

export async function createUser(
  database: D1Database,
  input: { fullName: string; email: string; password: string; roles: Role[] },
): Promise<string> {
  if (input.roles.length === 0 || input.roles.some((role) => !assignableRoles.includes(role))) {
    throw new AppError(400, "VALIDATION", "A valid role is required.");
  }
  assertPasswordPolicy(input.password);
  const databaseClient = db(database);
  const email = normalizeLoginIdentifier(input.email);
  const existing = await findUserByEmailOrLoginId(databaseClient, email);
  if (existing) {
    throw new AppError(409, "EMAIL_IN_USE", "An account with this email already exists.");
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await databaseClient.insert(users).values({
    id,
    fullName: input.fullName.trim(),
    email,
    passwordHash: await hashPassword(input.password),
    accountStatus: "active",
    loginId: null,
    phone: null,
    mustChangePassword: 0,
    temporaryPasswordExpiresAt: null,
    lastLoginAt: null,
    stateId: null,
    lgaId: null,
    wardId: null,
    pollingUnitId: null,
    createdAt: now,
    updatedAt: now,
  });
  await databaseClient.insert(userRoles).values(
    input.roles.map((role) => ({
      id: crypto.randomUUID(),
      userId: id,
      role,
      createdAt: now,
    })),
  );
  return id;
}

export async function login(
  database: D1Database,
  secret: string,
  identifier: string,
  password: string,
  requestId?: string,
): Promise<{ tokens: SessionTokens; user: PublicUser }> {
  const normalized = normalizeLoginIdentifier(identifier);
  await assertNotRateLimited(database, "login", normalized);

  const databaseClient = db(database);
  const user = await findUserByEmailOrLoginId(databaseClient, normalized);
  const passwordOk = await verifyCredentials(password, user?.passwordHash);

  const temporaryPasswordExpired =
    Boolean(user?.temporaryPasswordExpiresAt) &&
    (user?.temporaryPasswordExpiresAt as string) <= new Date().toISOString();

  // Enumeration-safe: same response for unknown, wrong password, inactive, suspended, deleted,
  // or expired temporary credentials.
  if (!user || !passwordOk || user.accountStatus !== "active" || temporaryPasswordExpired) {
    await recordAuthAttempt(database, "login", normalized, false);
    if (user && passwordOk && temporaryPasswordExpired) {
      await recordAuditEvent(database, {
        actorUserId: user.id,
        action: "auth.login",
        resourceType: "user",
        resourceId: user.id,
        outcome: "failure",
        detail: { reason: "temporary_password_expired", requestId },
      });
    } else if (user && passwordOk && user.accountStatus !== "active") {
      await recordAuditEvent(database, {
        actorUserId: user.id,
        action: "auth.login",
        resourceType: "user",
        resourceId: user.id,
        outcome: "failure",
        detail: { reason: "account_status", status: user.accountStatus, requestId },
      });
    } else {
      await recordAuditEvent(database, {
        actorUserId: user?.id ?? null,
        action: "auth.login",
        resourceType: "user",
        resourceId: user?.id ?? null,
        outcome: "failure",
        detail: { reason: "invalid_credentials", requestId },
      });
    }
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Unable to sign in. Check your User ID and password and try again.",
    );
  }

  const account = await loadAccountRecord(databaseClient, user);
  const operationalRole = resolveOperationalRole(account.roles);
  if (!operationalRole) {
    await recordAuthAttempt(database, "login", normalized, false);
    await recordAuditEvent(database, {
      actorUserId: account.id,
      action: "auth.login",
      resourceType: "user",
      resourceId: account.id,
      outcome: "failure",
      detail: { reason: "conflicting_roles", requestId },
    });
    throw new AppError(403, "FORBIDDEN", "Conflicting or missing role assignments.");
  }

  const now = new Date().toISOString();
  await databaseClient
    .update(users)
    .set({ lastLoginAt: now, updatedAt: now })
    .where(eq(users.id, account.id));

  const tokens = await issueSession(database, secret, account.id);
  await recordAuthAttempt(database, "login", normalized, true);
  await recordAuditEvent(database, {
    actorUserId: account.id,
    action: "auth.login",
    resourceType: "user",
    resourceId: account.id,
    outcome: "success",
    detail: { requestId },
  });
  return { tokens, user: toPublicUser(account) };
}

export async function refreshSession(
  database: D1Database,
  secret: string,
  refreshToken: string,
  requestId?: string,
): Promise<{ tokens: SessionTokens; user: PublicUser }> {
  await assertNotRateLimited(database, "refresh", refreshToken.slice(0, 16));
  try {
    const { sessionId, account } = await authenticateRefreshToken(database, secret, refreshToken);
    const tokens = await rotateSession(database, secret, sessionId, account.id);
    await recordAuthAttempt(database, "refresh", refreshToken.slice(0, 16), true);
    await recordAuditEvent(database, {
      actorUserId: account.id,
      action: "auth.session_refresh",
      resourceType: "session",
      resourceId: sessionId,
      outcome: "success",
      detail: { requestId },
    });
    return { tokens, user: toPublicUser(account) };
  } catch (error) {
    await recordAuthAttempt(database, "refresh", refreshToken.slice(0, 16), false);
    throw error;
  }
}

export async function logout(
  database: D1Database,
  sessionId: string,
  userId?: string,
  requestId?: string,
): Promise<void> {
  await logoutSession(database, sessionId);
  await recordAuditEvent(database, {
    actorUserId: userId ?? null,
    action: "auth.logout",
    resourceType: "session",
    resourceId: sessionId,
    outcome: "success",
    detail: { requestId },
  });
}

export async function logoutAll(
  database: D1Database,
  userId: string,
  requestId?: string,
): Promise<{ revoked: number }> {
  const revoked = await logoutAllSessions(database, userId);
  await recordAuditEvent(database, {
    actorUserId: userId,
    action: "auth.logout_all",
    resourceType: "user",
    resourceId: userId,
    outcome: "success",
    detail: { revoked, requestId },
  });
  return { revoked };
}

export async function authenticateAccessToken(
  database: D1Database,
  secret: string,
  accessToken: string,
): Promise<{ sessionId: string; user: PublicUser }> {
  const { sessionId, account } = await authenticateAccessTokenSession(database, secret, accessToken);
  return { sessionId, user: toPublicUser(account) };
}

export async function getAuthenticatedContext(
  database: D1Database,
  userId: string,
): Promise<PublicUser> {
  const user = await findUserById(db(database), userId);
  if (!user || user.accountStatus !== "active") {
    throw new AppError(401, "INVALID_SESSION", "Your session is no longer valid. Sign in again.");
  }
  return toPublicUser(await loadAccountRecord(db(database), user));
}

export function toPublicUser(account: AccountRecord): PublicUser {
  return {
    id: account.id,
    fullName: account.fullName,
    email: account.email,
    loginId: account.loginId,
    accountStatus: account.accountStatus,
    roles: account.roles,
    mustChangePassword: account.mustChangePassword,
    assignedStateId: account.jurisdiction.stateId,
    assignedStateName: account.jurisdiction.stateName,
    assignedLgaId: account.jurisdiction.lgaId,
    assignedLgaName: account.jurisdiction.lgaName,
    assignedWardId: account.jurisdiction.wardId,
    assignedWardName: account.jurisdiction.wardName,
    assignedPollingUnitId: account.jurisdiction.pollingUnitId,
    assignedPollingUnitName: account.jurisdiction.pollingUnitName,
  };
}

/** @deprecated Prefer createUser + explicit jurisdiction columns in Phase 5. */
export { assignableRoles };
