import { createDb } from "../../db/client";
import { auditEvents } from "../../db/schema";

export type AuditOutcome = "success" | "failure";

export async function recordAuditEvent(
  database: D1Database,
  input: {
    actorUserId?: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    scope?: Record<string, unknown> | null;
    outcome: AuditOutcome;
    detail?: Record<string, unknown> | null;
  },
): Promise<void> {
  const now = new Date().toISOString();
  await createDb(database).insert(auditEvents).values({
    id: crypto.randomUUID(),
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    scopeJson: input.scope ? JSON.stringify(input.scope) : null,
    outcome: input.outcome,
    detailJson: input.detail ? JSON.stringify(sanitizeAuditDetail(input.detail)) : null,
    createdAt: now,
  });
}

function sanitizeAuditDetail(detail: Record<string, unknown>): Record<string, unknown> {
  const blocked = new Set([
    "password",
    "currentPassword",
    "newPassword",
    "temporaryPassword",
    "temporaryPasswords",
    "passwordHash",
    "accessToken",
    "refreshToken",
    "resetToken",
    "token",
    "uploadToken",
    "uploadUrl",
    "presignedUrl",
    "presignedPutUrl",
    "downloadUrl",
    "putHeaders",
    "authorization",
    "ciphertext",
    "SESSION_SECRET",
  ]);
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(detail)) {
    if (blocked.has(key)) continue;
    clean[key] = value;
  }
  return clean;
}
