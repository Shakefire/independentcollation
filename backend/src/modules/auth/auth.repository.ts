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

export async function findSessionWithAccount(
  database: D1Database,
  tokenColumn: "access_token_hash" | "refresh_token_hash",
  tokenHash: string,
): Promise<{
  sessionId: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
  account: AccountRecord;
} | null> {
  const row = await database
    .prepare(
      `SELECT
         s.id AS session_id,
         s.access_expires_at AS access_expires_at,
         s.refresh_expires_at AS refresh_expires_at,
         u.id AS user_id,
         u.full_name AS full_name,
         u.email AS email,
         u.login_id AS login_id,
         u.password_hash AS password_hash,
         u.account_status AS account_status,
         u.must_change_password AS must_change_password,
         u.state_id AS state_id,
         u.lga_id AS lga_id,
         u.ward_id AS ward_id,
         u.polling_unit_id AS polling_unit_id,
         st.name AS state_name,
         lg.name AS lga_name,
         wd.name AS ward_name,
         pu.name AS polling_unit_name,
         (SELECT GROUP_CONCAT(ur.role, ',') FROM user_roles ur WHERE ur.user_id = u.id) AS roles_csv
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       LEFT JOIN geo_states st ON st.id = u.state_id
       LEFT JOIN geo_lgas lg ON lg.id = u.lga_id
       LEFT JOIN geo_wards wd ON wd.id = u.ward_id
       LEFT JOIN geo_polling_units pu ON pu.id = u.polling_unit_id
       WHERE s.${tokenColumn} = ? AND s.revoked_at IS NULL
       LIMIT 1`,
    )
    .bind(tokenHash)
    .first<{
      session_id: string;
      access_expires_at: string;
      refresh_expires_at: string;
      user_id: string;
      full_name: string;
      email: string;
      login_id: string | null;
      password_hash: string;
      account_status: string;
      must_change_password: number;
      state_id: string | null;
      lga_id: string | null;
      ward_id: string | null;
      polling_unit_id: string | null;
      state_name: string | null;
      lga_name: string | null;
      ward_name: string | null;
      polling_unit_name: string | null;
      roles_csv: string | null;
    }>();

  if (!row) return null;

  const roles = row.roles_csv
    ? (row.roles_csv.split(",").filter(Boolean) as Role[])
    : [];

  return {
    sessionId: row.session_id,
    accessExpiresAt: row.access_expires_at,
    refreshExpiresAt: row.refresh_expires_at,
    account: {
      id: row.user_id,
      fullName: row.full_name,
      email: row.email,
      loginId: row.login_id,
      passwordHash: row.password_hash,
      accountStatus: normalizeStatus(row.account_status),
      roles,
      mustChangePassword: row.must_change_password === 1,
      jurisdiction: {
        stateId: row.state_id,
        stateName: row.state_name ?? null,
        lgaId: row.lga_id,
        lgaName: row.lga_name ?? null,
        wardId: row.ward_id,
        wardName: row.ward_name ?? null,
        pollingUnitId: row.polling_unit_id,
        pollingUnitName: row.polling_unit_name ?? null,
      },
    },
  };
}

export async function loadJurisdictionAssignment(
  database: Database,
  user: typeof users.$inferSelect,
): Promise<JurisdictionAssignment> {
  const [stateRows, lgaRows, wardRows, puRows] = await Promise.all([
    user.stateId
      ? database
          .select({ name: geoStates.name })
          .from(geoStates)
          .where(eq(geoStates.id, user.stateId))
          .limit(1)
      : Promise.resolve([]),
    user.lgaId
      ? database
          .select({ name: geoLgas.name })
          .from(geoLgas)
          .where(eq(geoLgas.id, user.lgaId))
          .limit(1)
      : Promise.resolve([]),
    user.wardId
      ? database
          .select({ name: geoWards.name })
          .from(geoWards)
          .where(eq(geoWards.id, user.wardId))
          .limit(1)
      : Promise.resolve([]),
    user.pollingUnitId
      ? database
          .select({ name: geoPollingUnits.name })
          .from(geoPollingUnits)
          .where(eq(geoPollingUnits.id, user.pollingUnitId))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    stateId: user.stateId,
    stateName: stateRows[0]?.name ?? null,
    lgaId: user.lgaId,
    lgaName: lgaRows[0]?.name ?? null,
    wardId: user.wardId,
    wardName: wardRows[0]?.name ?? null,
    pollingUnitId: user.pollingUnitId,
    pollingUnitName: puRows[0]?.name ?? null,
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
  const rows = await database
    .select({
      stateId: geoLgas.stateId,
      lgaId: geoLgas.id,
      wardId: geoWards.id,
      pollingUnitId: geoPollingUnits.id,
    })
    .from(geoPollingUnits)
    .innerJoin(geoWards, eq(geoWards.id, geoPollingUnits.wardId))
    .innerJoin(geoLgas, eq(geoLgas.id, geoWards.lgaId))
    .where(eq(geoPollingUnits.id, pollingUnitId))
    .limit(1);
  return rows[0] ?? null;
}

export async function resolveWardAncestry(
  database: Database,
  wardId: string,
): Promise<{ stateId: string; lgaId: string; wardId: string } | null> {
  const rows = await database
    .select({
      stateId: geoLgas.stateId,
      lgaId: geoLgas.id,
      wardId: geoWards.id,
    })
    .from(geoWards)
    .innerJoin(geoLgas, eq(geoLgas.id, geoWards.lgaId))
    .where(eq(geoWards.id, wardId))
    .limit(1);
  return rows[0] ?? null;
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
