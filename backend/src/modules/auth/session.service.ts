import { and, eq, isNull } from "drizzle-orm";
import { sessions } from "../../db/schema";
import { AppError } from "../../shared/errors";
import { hashToken, randomToken } from "../../shared/security/token-generation";
import { accessTtlMs, refreshTtlMs } from "../../shared/types";
import {
  db,
  findUserById,
  loadAccountRecord,
  revokeAllUserSessions,
  revokeSession,
} from "./auth.repository";
import type { AccountRecord, SessionTokens } from "./types";

export async function issueSession(
  database: D1Database,
  secret: string,
  userId: string,
): Promise<SessionTokens> {
  const databaseClient = db(database);
  const tokens = createTokens();
  const now = new Date();
  await databaseClient.insert(sessions).values({
    id: crypto.randomUUID(),
    userId,
    accessTokenHash: await hashToken(tokens.accessToken, secret),
    refreshTokenHash: await hashToken(tokens.refreshToken, secret),
    accessExpiresAt: new Date(now.getTime() + accessTtlMs).toISOString(),
    refreshExpiresAt: new Date(now.getTime() + refreshTtlMs).toISOString(),
    revokedAt: null,
    createdAt: now.toISOString(),
  });
  return {
    ...tokens,
    accessExpiresAt: new Date(now.getTime() + accessTtlMs).toISOString(),
    refreshExpiresAt: new Date(now.getTime() + refreshTtlMs).toISOString(),
  };
}

export async function rotateSession(
  database: D1Database,
  secret: string,
  sessionId: string,
  userId: string,
): Promise<SessionTokens> {
  const databaseClient = db(database);
  const tokens = createTokens();
  const now = new Date();
  await databaseClient
    .update(sessions)
    .set({
      userId,
      accessTokenHash: await hashToken(tokens.accessToken, secret),
      refreshTokenHash: await hashToken(tokens.refreshToken, secret),
      accessExpiresAt: new Date(now.getTime() + accessTtlMs).toISOString(),
      refreshExpiresAt: new Date(now.getTime() + refreshTtlMs).toISOString(),
      revokedAt: null,
    })
    .where(eq(sessions.id, sessionId));
  return {
    ...tokens,
    accessExpiresAt: new Date(now.getTime() + accessTtlMs).toISOString(),
    refreshExpiresAt: new Date(now.getTime() + refreshTtlMs).toISOString(),
  };
}

export async function authenticateAccessToken(
  database: D1Database,
  secret: string,
  accessToken: string,
): Promise<{ sessionId: string; account: AccountRecord }> {
  const databaseClient = db(database);
  const accessHash = await hashToken(accessToken, secret);
  const now = new Date().toISOString();
  const rows = await databaseClient
    .select()
    .from(sessions)
    .where(and(eq(sessions.accessTokenHash, accessHash), isNull(sessions.revokedAt)))
    .limit(1);
  const session = rows[0];
  if (!session || session.accessExpiresAt <= now) {
    throw new AppError(401, "INVALID_SESSION", "Your session is no longer valid. Sign in again.");
  }
  const user = await findUserById(databaseClient, session.userId);
  if (!user) {
    throw new AppError(401, "INVALID_SESSION", "Your session is no longer valid. Sign in again.");
  }
  const account = await loadAccountRecord(databaseClient, user);
  if (account.accountStatus !== "active") {
    throw new AppError(401, "INVALID_SESSION", "Your session is no longer valid. Sign in again.");
  }
  return { sessionId: session.id, account };
}

export async function authenticateRefreshToken(
  database: D1Database,
  secret: string,
  refreshToken: string,
): Promise<{ sessionId: string; account: AccountRecord }> {
  const databaseClient = db(database);
  const refreshHash = await hashToken(refreshToken, secret);
  const now = new Date().toISOString();
  const rows = await databaseClient
    .select()
    .from(sessions)
    .where(and(eq(sessions.refreshTokenHash, refreshHash), isNull(sessions.revokedAt)))
    .limit(1);
  const session = rows[0];
  if (!session || session.refreshExpiresAt <= now) {
    throw new AppError(401, "INVALID_SESSION", "Your session is no longer valid. Sign in again.");
  }
  const user = await findUserById(databaseClient, session.userId);
  if (!user) {
    throw new AppError(401, "INVALID_SESSION", "Your session is no longer valid. Sign in again.");
  }
  const account = await loadAccountRecord(databaseClient, user);
  if (account.accountStatus !== "active") {
    throw new AppError(401, "INVALID_SESSION", "Your session is no longer valid. Sign in again.");
  }
  return { sessionId: session.id, account };
}

export async function logoutSession(database: D1Database, sessionId: string): Promise<void> {
  await revokeSession(db(database), sessionId);
}

export async function logoutAllSessions(database: D1Database, userId: string): Promise<number> {
  return revokeAllUserSessions(db(database), userId);
}

function createTokens() {
  return { accessToken: randomToken(), refreshToken: randomToken() };
}
