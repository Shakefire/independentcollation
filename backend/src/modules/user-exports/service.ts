import type {
  CreateUserExportRequest,
  ExportableRole,
  UserExportFilter,
  UserExportList,
  UserExportPreview,
  UserExportRecord,
} from "@election/api-contracts";
import { readConfig } from "../../config/environment";
import { createDb } from "../../db/client";
import { userExportSecrets, userExports, users } from "../../db/schema";
import { AppError } from "../../shared/errors";
import { toCsv, toSpreadsheetMl } from "../../shared/export-files";
import { decryptJson, encryptJson } from "../../shared/secret-box";
import { recordAuditEvent } from "../audit/service";
import { hashPassword, verifyPassword } from "../auth/password";
import {
  listAllExportUsers,
  listExportUsers,
  normalizeRoles,
  roleDisplayName,
  validateGeography,
  type ExportUserRow,
} from "../users/query";
import {
  generateTemporaryPassword,
  TEMP_PASSWORD_TTL_MS as tempPasswordTtlMs,
} from "../users/credentials";
import { eq } from "drizzle-orm";

const credentialTtlMs = 2 * 60 * 60 * 1000; // 2 hours
const registerTtlMs = 7 * 24 * 60 * 60 * 1000; // 7 days

type CredentialMap = Record<string, string>;

export async function previewUserExport(
  database: D1Database,
  filter: UserExportFilter,
): Promise<UserExportPreview> {
  const geographyLabel = await validateGeography(database, filter);
  const roles = normalizeRoles(filter.scope, filter.roles);
  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20));
  const { total, rows } = await listExportUsers(database, {
    ...filter,
    roles,
    page,
    pageSize,
  });
  return {
    scope: filter.scope,
    geographyLabel,
    roles: filter.roles === "all" || !filter.roles ? "all" : roles,
    accountStatus: filter.accountStatus ?? "all",
    totalUsers: total,
    page,
    pageSize,
    rows,
  };
}

export async function createUserExport(
  env: Env,
  actor: { id: string; email: string; passwordHash: string },
  input: CreateUserExportRequest,
): Promise<UserExportRecord> {
  const database = env.DB;
  const issuePasswords = Boolean(input.issueTemporaryPasswords);
  const roles = normalizeRoles(input.scope, input.roles);
  const geographyLabel = await validateGeography(database, input);
  const filter: UserExportFilter = {
    scope: input.scope,
    stateId: input.stateId,
    lgaId: input.lgaId,
    wardId: input.wardId,
    pollingUnitId: input.pollingUnitId,
    roles,
    accountStatus: input.accountStatus ?? "all",
  };

  const exportRows = await listAllExportUsers(database, filter);
  const now = new Date();
  const exportId = crypto.randomUUID();
  const reference = await nextExportReference(database);
  const fileName =
    (input.fileName?.trim() || suggestFileName(input.scope, geographyLabel, input.format, now)).replace(
      /[^\w.\- ]+/g,
      "_",
    );
  const expiresAt = new Date(
    now.getTime() + (issuePasswords ? credentialTtlMs : registerTtlMs),
  ).toISOString();

  const db = createDb(database);
  await db.insert(userExports).values({
    id: exportId,
    reference,
    fileName,
    format: input.format,
    scope: input.scope,
    stateId: input.stateId ?? null,
    lgaId: input.lgaId ?? null,
    wardId: input.wardId ?? null,
    pollingUnitId: input.pollingUnitId ?? null,
    rolesJson: JSON.stringify(roles),
    accountStatusFilter: input.accountStatus ?? "all",
    userCount: exportRows.length,
    includesTemporaryPasswords: issuePasswords ? 1 : 0,
    status: "processing",
    createdByUserId: actor.id,
    createdAt: now.toISOString(),
    completedAt: null,
    expiresAt,
    failureReason: null,
    geographyLabel,
    fileContent: null,
    contentType: null,
  });

  await recordAuditEvent(database, {
    actorUserId: actor.id,
    action: issuePasswords ? "temporary_credential_issuance_initiated" : "user_export_initiated",
    resourceType: "user_export",
    resourceId: reference,
    scope: auditScope(input, geographyLabel, exportRows.length),
    outcome: "success",
  });

  try {
    let credentials: CredentialMap = {};
    if (issuePasswords) {
      if (!input.confirmPassword) {
        throw new AppError(
          400,
          "VALIDATION",
          "Re-enter your password to confirm temporary credential issuance.",
        );
      }
      const ok = await verifyPassword(input.confirmPassword, actor.passwordHash);
      if (!ok) {
        throw new AppError(403, "FORBIDDEN", "Password confirmation failed.");
      }
      credentials = await issueTemporaryPasswords(database, exportRows, now);
      const boxed = await encryptJson(readConfig(env).sessionSecret(), credentials);
      await db.insert(userExportSecrets).values({
        exportId,
        ciphertext: boxed.ciphertext,
        iv: boxed.iv,
        expiresAt,
        consumedAt: null,
        createdAt: now.toISOString(),
      });
      await recordAuditEvent(database, {
        actorUserId: actor.id,
        action: "temporary_credential_issuance_completed",
        resourceType: "user_export",
        resourceId: reference,
        scope: auditScope(input, geographyLabel, exportRows.length),
        outcome: "success",
        detail: { affectedUsers: exportRows.length },
      });
    }

    const { bytes, contentType } = buildExportFile(
      input.format,
      exportRows,
      issuePasswords ? credentials : null,
    );

    await db
      .update(userExports)
      .set({
        status: "completed",
        completedAt: new Date().toISOString(),
        fileContent: Buffer.from(bytes),
        contentType,
        userCount: exportRows.length,
      })
      .where(eq(userExports.id, exportId));

    await recordAuditEvent(database, {
      actorUserId: actor.id,
      action: "user_export_completed",
      resourceType: "user_export",
      resourceId: reference,
      scope: auditScope(input, geographyLabel, exportRows.length),
      outcome: "success",
      detail: {
        format: input.format,
        includesTemporaryPasswords: issuePasswords,
      },
    });

    return (await getExportRecord(database, exportId, actor.id))!;
  } catch (error) {
    const message =
      error instanceof AppError ? error.message : "The export could not be completed.";
    await db
      .update(userExports)
      .set({
        status: "failed",
        failureReason: message,
        completedAt: new Date().toISOString(),
      })
      .where(eq(userExports.id, exportId));

    await recordAuditEvent(database, {
      actorUserId: actor.id,
      action: issuePasswords ? "temporary_credential_issuance_failed" : "user_export_failed",
      resourceType: "user_export",
      resourceId: reference,
      scope: auditScope(input, geographyLabel, exportRows.length),
      outcome: "failure",
      detail: { reason: message },
    });

    // If credentials were issued but file packaging failed, keep secrets for recovery download.
    if (issuePasswords) {
      const secret = await database
        .prepare("SELECT export_id FROM user_export_secrets WHERE export_id = ?")
        .bind(exportId)
        .first();
      if (secret) {
        throw new AppError(
          500,
          "CREDENTIAL_RECOVERY_REQUIRED",
          "Temporary passwords were issued but the export file could not be prepared. Open the export details and use Download to retrieve the protected credential file, or contact support with the export reference.",
        );
      }
    }
    if (error instanceof AppError) throw error;
    throw new AppError(500, "EXPORT_FAILED", message);
  }
}

async function issueTemporaryPasswords(
  database: D1Database,
  rows: ExportUserRow[],
  now: Date,
): Promise<CredentialMap> {
  const credentials: CredentialMap = {};
  const expiresAt = new Date(now.getTime() + tempPasswordTtlMs).toISOString();
  const db = createDb(database);

  for (const row of rows) {
    const temporaryPassword = generateTemporaryPassword();
    credentials[row.id] = temporaryPassword;
    await db
      .update(users)
      .set({
        passwordHash: await hashPassword(temporaryPassword),
        mustChangePassword: 1,
        temporaryPasswordExpiresAt: expiresAt,
        updatedAt: now.toISOString(),
      })
      .where(eq(users.id, row.id));
  }
  return credentials;
}

function buildExportFile(
  format: "csv" | "xlsx",
  rows: ExportUserRow[],
  credentials: CredentialMap | null,
): { bytes: Uint8Array; contentType: string } {
  const headers = [
    "Internal User ID",
    "Generated User/Login ID",
    "Full Name",
    "Email Address",
    "Phone Number",
    "Role",
    "State",
    "LGA",
    "Ward",
    "Polling Unit",
    "Account Status",
    "Date Created",
    "Last Login",
  ];
  if (credentials) headers.push("Temporary Password");

  const table = rows.map((row) => {
    const values: Array<string | number | null> = [
      row.id,
      row.loginId,
      row.fullName,
      row.email,
      row.phone,
      roleDisplayName(row.role),
      row.stateName,
      row.lgaName,
      row.wardName,
      row.pollingUnitName,
      row.accountStatus,
      row.createdAt,
      row.lastLoginAt,
    ];
    if (credentials) values.push(credentials[row.id] ?? "");
    return values;
  });

  if (format === "csv") {
    return {
      bytes: new TextEncoder().encode(toCsv(headers, table)),
      contentType: "text/csv; charset=utf-8",
    };
  }
  return {
    bytes: toSpreadsheetMl("Users", headers, table),
    contentType: "application/vnd.ms-excel",
  };
}

export async function listUserExports(
  database: D1Database,
  query: {
    search?: string;
    scope?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  },
): Promise<UserExportList> {
  await expireStaleExports(database);
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
  const offset = (page - 1) * pageSize;
  const clauses: string[] = ["1=1"];
  const binds: unknown[] = [];
  if (query.scope && query.scope !== "all") {
    clauses.push("e.scope = ?");
    binds.push(query.scope);
  }
  if (query.status && query.status !== "all") {
    clauses.push("e.status = ?");
    binds.push(query.status);
  }
  if (query.search?.trim()) {
    clauses.push(
      "(LOWER(e.reference) LIKE ? OR LOWER(e.file_name) LIKE ? OR LOWER(COALESCE(e.geography_label, '')) LIKE ?)",
    );
    const needle = `%${query.search.trim().toLowerCase()}%`;
    binds.push(needle, needle, needle);
  }
  const whereSql = clauses.join(" AND ");
  const totalRow = await database
    .prepare(`SELECT COUNT(*) AS total FROM user_exports e WHERE ${whereSql}`)
    .bind(...binds)
    .first<{ total: number }>();
  const result = await database
    .prepare(
      `SELECT e.*, u.full_name AS created_by_name
       FROM user_exports e
       LEFT JOIN users u ON u.id = e.created_by_user_id
       WHERE ${whereSql}
       ORDER BY e.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...binds, pageSize, offset)
    .all();

  return {
    total: totalRow?.total ?? 0,
    page,
    pageSize,
    items: (result.results ?? []).map((row) => mapExportRow(row as Record<string, unknown>)),
  };
}

export async function getExportRecord(
  database: D1Database,
  idOrReference: string,
  _actorId?: string,
): Promise<UserExportRecord | null> {
  await expireStaleExports(database);
  const row = await database
    .prepare(
      `SELECT e.*, u.full_name AS created_by_name
       FROM user_exports e
       LEFT JOIN users u ON u.id = e.created_by_user_id
       WHERE e.id = ? OR e.reference = ?
       LIMIT 1`,
    )
    .bind(idOrReference, idOrReference)
    .first();
  if (!row) return null;
  return mapExportRow(row as Record<string, unknown>);
}

export async function downloadUserExport(
  env: Env,
  actorId: string,
  id: string,
): Promise<{ fileName: string; contentType: string; bytes: Uint8Array }> {
  await expireStaleExports(env.DB);
  const row = await env.DB.prepare("SELECT * FROM user_exports WHERE id = ?")
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row) throw new AppError(404, "NOT_FOUND", "Export not found.");
  if (row.created_by_user_id !== actorId) {
    throw new AppError(403, "FORBIDDEN", "Only the creating administrator can download this export.");
  }
  if (row.status === "expired") {
    throw new AppError(410, "EXPORT_EXPIRED", "This export has expired. Generate a new export.");
  }
  if (row.status !== "completed" && !(row.includes_temporary_passwords === 1)) {
    throw new AppError(409, "DOWNLOAD_UNAVAILABLE", "This export is not available for download.");
  }

  let bytes: Uint8Array | null = null;
  let contentType = String(row.content_type ?? "application/octet-stream");
  const fileName = String(row.file_name);

  if (row.file_content) {
    bytes = row.file_content instanceof ArrayBuffer
      ? new Uint8Array(row.file_content)
      : new Uint8Array(row.file_content as ArrayBuffer);
  } else if (row.includes_temporary_passwords === 1) {
    // Recovery path: rebuild credential file from encrypted secrets.
    const secret = await env.DB.prepare(
      "SELECT * FROM user_export_secrets WHERE export_id = ?",
    )
      .bind(id)
      .first<{ ciphertext: string; iv: string; expires_at: string }>();
    if (!secret || secret.expires_at <= new Date().toISOString()) {
      throw new AppError(410, "EXPORT_EXPIRED", "Credential download is no longer available.");
    }
    const credentials = await decryptJson<CredentialMap>(
      readConfig(env).sessionSecret(),
      secret.ciphertext,
      secret.iv,
    );
    const filter: UserExportFilter = {
      scope: row.scope as UserExportFilter["scope"],
      stateId: row.state_id as string | null,
      lgaId: row.lga_id as string | null,
      wardId: row.ward_id as string | null,
      pollingUnitId: row.polling_unit_id as string | null,
      roles: JSON.parse(String(row.roles_json)) as ExportableRole[],
      accountStatus: row.account_status_filter as UserExportFilter["accountStatus"],
    };
    const exportRows = await listAllExportUsers(env.DB, filter);
    const rebuilt = buildExportFile(
      row.format === "csv" ? "csv" : "xlsx",
      exportRows,
      credentials,
    );
    bytes = rebuilt.bytes;
    contentType = rebuilt.contentType;
  }

  if (!bytes || bytes.byteLength === 0) {
    throw new AppError(409, "DOWNLOAD_UNAVAILABLE", "This export is not available for download.");
  }

  await recordAuditEvent(env.DB, {
    actorUserId: actorId,
    action: "user_export_downloaded",
    resourceType: "user_export",
    resourceId: String(row.reference),
    outcome: "success",
    detail: { fileName },
  });

  return { fileName, contentType, bytes };
}

async function expireStaleExports(database: D1Database): Promise<void> {
  const now = new Date().toISOString();
  const expired = await database
    .prepare(
      `SELECT id, reference FROM user_exports
       WHERE status = 'completed' AND expires_at IS NOT NULL AND expires_at <= ?`,
    )
    .bind(now)
    .all<{ id: string; reference: string }>();

  for (const item of expired.results ?? []) {
    await database
      .prepare(
        `UPDATE user_exports
         SET status = 'expired', file_content = NULL
         WHERE id = ?`,
      )
      .bind(item.id)
      .run();
    await database
      .prepare("DELETE FROM user_export_secrets WHERE export_id = ?")
      .bind(item.id)
      .run();
    await recordAuditEvent(database, {
      action: "user_export_expired",
      resourceType: "user_export",
      resourceId: item.reference,
      outcome: "success",
    });
  }
}

async function nextExportReference(database: D1Database): Promise<string> {
  const year = new Date().getUTCFullYear();
  const row = await database
    .prepare(
      `SELECT COUNT(*) AS total FROM user_exports WHERE reference LIKE ?`,
    )
    .bind(`EXP-${year}-%`)
    .first<{ total: number }>();
  const sequence = String((row?.total ?? 0) + 1).padStart(5, "0");
  return `EXP-${year}-${sequence}`;
}

export function suggestFileName(
  scope: string,
  geographyLabel: string,
  format: string,
  now = new Date(),
): string {
  const date = now.toISOString().slice(0, 10);
  const slug = geographyLabel
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "_")
    .replaceAll(/^_|_$/g, "")
    .slice(0, 48);
  const prefix =
    scope === "all" ? "national_users" : `${slug || scope}_users`;
  return `${prefix}_${date}.${format === "csv" ? "csv" : "xlsx"}`;
}

function auditScope(
  input: CreateUserExportRequest,
  geographyLabel: string,
  userCount: number,
) {
  return {
    scope: input.scope,
    geographyLabel,
    stateId: input.stateId ?? null,
    lgaId: input.lgaId ?? null,
    wardId: input.wardId ?? null,
    pollingUnitId: input.pollingUnitId ?? null,
    userCount,
  };
}

function mapExportRow(row: Record<string, unknown>): UserExportRecord {
  const now = new Date().toISOString();
  const status = String(row.status) as UserExportRecord["status"];
  const expiresAt = (row.expires_at as string | null) ?? null;
  const downloadAvailable =
    (status === "completed" ||
      (status === "failed" && Number(row.includes_temporary_passwords) === 1)) &&
    (!expiresAt || expiresAt > now) &&
    (row.file_content != null || Number(row.includes_temporary_passwords) === 1);

  return {
    id: String(row.id),
    reference: String(row.reference),
    fileName: String(row.file_name),
    format: row.format === "csv" ? "csv" : "xlsx",
    scope: row.scope as UserExportRecord["scope"],
    geographyLabel: String(row.geography_label ?? ""),
    roles: JSON.parse(String(row.roles_json || "[]")) as ExportableRole[],
    accountStatusFilter: (row.account_status_filter as UserExportRecord["accountStatusFilter"]) ?? "all",
    userCount: Number(row.user_count ?? 0),
    includesTemporaryPasswords: Number(row.includes_temporary_passwords) === 1,
    status,
    createdByUserId: String(row.created_by_user_id),
    createdByName: (row.created_by_name as string | null) ?? null,
    createdAt: String(row.created_at),
    completedAt: (row.completed_at as string | null) ?? null,
    expiresAt,
    downloadAvailable,
    failureReason: (row.failure_reason as string | null) ?? null,
  };
}
