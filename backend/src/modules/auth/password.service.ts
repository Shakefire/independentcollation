import { eq } from "drizzle-orm";
import { users } from "../../db/schema";
import { AppError } from "../../shared/errors";
import {
  dummyPasswordHash,
  hashPassword,
  verifyPassword,
} from "../../shared/security/password-hashing";
import { assertPasswordPolicy } from "../../shared/security/security-policy";
import { recordAuditEvent } from "../audit/service";
import { db, findUserById, loadAccountRecord } from "./auth.repository";
import { logoutAllSessions } from "./session.service";

export async function verifyCredentials(
  password: string,
  passwordHash: string | null | undefined,
): Promise<boolean> {
  return verifyPassword(password, passwordHash ?? dummyPasswordHash());
}

export async function changePassword(
  database: D1Database,
  input: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    requestId?: string;
    requireCurrent?: boolean;
  },
): Promise<void> {
  assertPasswordPolicy(input.newPassword);
  const databaseClient = db(database);
  const user = await findUserById(databaseClient, input.userId);
  if (!user || user.accountStatus === "deleted") {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required. Sign in to continue.");
  }
  if (input.requireCurrent !== false) {
    const ok = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!ok) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Current password is incorrect.");
    }
  }
  if (input.currentPassword === input.newPassword) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "New password must be different from your current password.",
    );
  }

  const now = new Date().toISOString();
  await databaseClient
    .update(users)
    .set({
      passwordHash: await hashPassword(input.newPassword),
      mustChangePassword: 0,
      temporaryPasswordExpiresAt: null,
      updatedAt: now,
    })
    .where(eq(users.id, user.id));

  await logoutAllSessions(database, user.id);
  await recordAuditEvent(database, {
    actorUserId: user.id,
    action: "auth.password_change",
    resourceType: "user",
    resourceId: user.id,
    outcome: "success",
    detail: { requestId: input.requestId },
  });
}

export async function completeFirstLoginPasswordChange(
  database: D1Database,
  input: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    requestId?: string;
  },
): Promise<void> {
  const databaseClient = db(database);
  const user = await findUserById(databaseClient, input.userId);
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required. Sign in to continue.");
  }
  const account = await loadAccountRecord(databaseClient, user);
  if (!account.mustChangePassword) {
    throw new AppError(400, "VALIDATION_ERROR", "A first-login password change is not required.");
  }
  await changePassword(database, {
    userId: input.userId,
    currentPassword: input.currentPassword,
    newPassword: input.newPassword,
    requestId: input.requestId,
    requireCurrent: true,
  });
}
