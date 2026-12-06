import { and, eq, gte, isNull, or, sql } from "drizzle-orm";
import type { AccountStatus, Role } from "@election/api-contracts";
import { createDb, type Database } from "../../db/client";
import {
  authLoginAttempts,
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  sessions,
  userRoles,
  users,
} from "../../db/schema";
import type { AccountRecord, JurisdictionAssignment } from "./types";

export function db(database: D1Database): Database {
  return createDb(database);
}

export async function findUserByEmailOrLoginId(
  database: Database,
  identifier: string,
): Promise<typeof users.$inferSelect | null> {
  // Emails are stored lower-cased. Login IDs are stored upper-cased (STA-05-0001).
  // Callers pass normalizeLoginIdentifier() (lower-case); map login-id lookup back to upper-case.
  const rows = await database
    .select()
    .from(users)
    .where(or(eq(users.email, identifier), eq(users.loginId, identifier.toUpperCase())))
    .limit(1);
  return rows[0] ?? null;
}

export async function findUserById(
  database: Database,
  id: string,
): Promise<typeof users.$inferSelect | null> {
  const rows = await database.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function loadRoles(database: Database, userId: string): Promise<Role[]> {
  const rows = await database
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));
  return rows.map((row) => row.role as Role);
}

export async function loadAccountRecord(
  database: Database,
  user: typeof users.$inferSelect,
): Promise<AccountRecord> {
  const roles = await loadRoles(database, user.id);
  const status = normalizeStatus(user.accountStatus);
  const assignment = await loadJurisdictionAssignment(database, user);
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    loginId: user.loginId,
    passwordHash: user.passwordHash,
    accountStatus: status,
    roles,
    mustChangePassword: user.mustChangePassword === 1,
    jurisdiction: assignment,
  };
}

export async function loadJurisdictionAssignment(
  database: Database,
  user: typeof users.$inferSelect,
): Promise<JurisdictionAssignment> {
  let stateName: string | null = null;
  let lgaName: string | null = null;
  let wardName: string | null = null;
  let pollingUnitName: string | null = null;

  if (user.stateId) {
    const rows = await database
      .select({ name: geoStates.name })
      .from(geoStates)
      .where(eq(geoStates.id, user.stateId))
      .limit(1);
    stateName = rows[0]?.name ?? null;
  }
  if (user.lgaId) {
    const rows = await database
      .select({ name: geoLgas.name, stateId: geoLgas.stateId })
      .from(geoLgas)
      .where(eq(geoLgas.id, user.lgaId))
      .limit(1);
    lgaName = rows[0]?.name ?? null;
  }
  if (user.wardId) {
    const rows = await database
      .select({ name: geoWards.name, lgaId: geoWards.lgaId })
      .from(geoWards)
      .where(eq(geoWards.id, user.wardId))
      .limit(1);
    wardName = rows[0]?.name ?? null;
  }
  if (user.pollingUnitId) {
    const rows = await database
      .select({ name: geoPollingUnits.name, wardId: geoPollingUnits.wardId })
      .from(geoPollingUnits)
      .where(eq(geoPollingUnits.id, user.pollingUnitId))
      .limit(1);
    pollingUnitName = rows[0]?.name ?? null;
  }

  return {
    stateId: user.stateId,
    stateName,
    lgaId: user.lgaId,
    lgaName,
    wardId: user.wardId,
    wardName,
    pollingUnitId: user.pollingUnitId,
    pollingUnitName,
  };
}

export async function countRecentFailures(
  database: Database,
  attemptKey: string,
  attemptType: string,
  sinceIso: string,
): Promise<number> {
  const rows = await database
    .select({ count: sql<number>`count(*)` })
    .from(authLoginAttempts)
    .where(
      and(
        eq(authLoginAttempts.attemptKey, attemptKey),
        eq(authLoginAttempts.attemptType, attemptType),
        eq(authLoginAttempts.succeeded, 0),
        gte(authLoginAttempts.createdAt, sinceIso),
      ),
    );
  return Number(rows[0]?.count ?? 0);
}

export async function recordAttempt(
  database: Database,
  input: { attemptKey: string; attemptType: string; succeeded: boolean },
): Promise<void> {
  await database.insert(authLoginAttempts).values({
    id: crypto.randomUUID(),
    attemptKey: input.attemptKey,
    attemptType: input.attemptType,
    succeeded: input.succeeded ? 1 : 0,
    createdAt: new Date().toISOString(),
  });
}

export async function revokeSession(database: Database, sessionId: string): Promise<void> {
  await database
    .update(sessions)
    .set({ revokedAt: new Date().toISOString() })
    .where(eq(sessions.id, sessionId));
}

export async function revokeAllUserSessions(database: Database, userId: string): Promise<number> {
  const now = new Date().toISOString();
  const active = await database
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  for (const row of active) {
    await database.update(sessions).set({ revokedAt: now }).where(eq(sessions.id, row.id));
  }
  return active.length;
}

function normalizeStatus(value: string): AccountStatus {
  if (value === "inactive" || value === "suspended" || value === "deleted") return value;
  return "active";
}

/** Geography ancestry helpers for jurisdiction checks. */
export async function resolvePollingUnitAncestry(
  database: Database,
  pollingUnitId: string,
): Promise<{ stateId: string; lgaId: string; wardId: string; pollingUnitId: string } | null> {
  const pu = await database
    .select()
    .from(geoPollingUnits)
    .where(eq(geoPollingUnits.id, pollingUnitId))
    .limit(1);
  const unit = pu[0];
  if (!unit) return null;
  const ward = await database.select().from(geoWards).where(eq(geoWards.id, unit.wardId)).limit(1);
  const w = ward[0];
  if (!w) return null;
  const lga = await database.select().from(geoLgas).where(eq(geoLgas.id, w.lgaId)).limit(1);
  const l = lga[0];
  if (!l) return null;
  return { stateId: l.stateId, lgaId: l.id, wardId: w.id, pollingUnitId: unit.id };
}

export async function resolveWardAncestry(
  database: Database,
  wardId: string,
): Promise<{ stateId: string; lgaId: string; wardId: string } | null> {
  const ward = await database.select().from(geoWards).where(eq(geoWards.id, wardId)).limit(1);
  const w = ward[0];
  if (!w) return null;
  const lga = await database.select().from(geoLgas).where(eq(geoLgas.id, w.lgaId)).limit(1);
  const l = lga[0];
  if (!l) return null;
  return { stateId: l.stateId, lgaId: l.id, wardId: w.id };
}

export async function resolveLgaAncestry(
  database: Database,
  lgaId: string,
): Promise<{ stateId: string; lgaId: string } | null> {
  const lga = await database.select().from(geoLgas).where(eq(geoLgas.id, lgaId)).limit(1);
  const l = lga[0];
  if (!l) return null;
  return { stateId: l.stateId, lgaId: l.id };
}
