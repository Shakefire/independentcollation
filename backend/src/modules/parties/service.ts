import { and, asc, count, desc, eq, isNull, like, or } from "drizzle-orm";
import type {
  CreatePoliticalPartyRequest,
  PoliticalPartyDto,
  PoliticalPartyList,
  PoliticalPartyParticipation,
  PoliticalPartyStatus,
  UpdatePoliticalPartyRequest,
} from "@election/api-contracts";
import { createDb } from "../../db/client";
import { politicalParties } from "../../db/schema";
import { AppError } from "../../shared/errors";
import { recordAuditEvent } from "../audit/service";
import {
  displayPartyAcronym,
  displayPartyName,
  normalizePartyAcronym,
  normalizePartyName,
} from "./normalize";
import { generateMonogramPng } from "./monogram-png";
import { deletePartyLogoObject, putPartyLogoObject, readPartyLogoObject } from "./storage";

type PartyRow = typeof politicalParties.$inferSelect;

function collectErrorText(error: unknown): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  const walk = (current: unknown, depth: number) => {
    if (current == null || depth > 6 || seen.has(current)) return;
    seen.add(current);
    if (typeof current === "string") {
      parts.push(current);
      return;
    }
    if (current instanceof Error) {
      parts.push(current.name, current.message, current.stack ?? "");
      walk((current as Error & { cause?: unknown }).cause, depth + 1);
      return;
    }
    if (typeof current === "object") {
      const record = current as Record<string, unknown>;
      for (const key of ["message", "cause", "error", "stderr", "reason"]) {
        if (key in record) walk(record[key], depth + 1);
      }
      try {
        parts.push(JSON.stringify(current));
      } catch {
        parts.push(Object.prototype.toString.call(current));
      }
    }
  };
  walk(error, 0);
  return parts.join("\n");
}

function isUniqueConstraintError(error: unknown): boolean {
  const text = collectErrorText(error);
  return /unique constraint failed|d1_error[\s\S]*unique|constraint failed.*political_parties/i.test(
    text,
  );
}

function mapUniqueConflict(error: unknown): never {
  if (!isUniqueConstraintError(error)) throw error;
  const text = collectErrorText(error).toLowerCase();
  if (text.includes("acronym_normalized")) {
    throw new AppError(409, "DUPLICATE_PARTY_ACRONYM", "A party with this acronym already exists.");
  }
  if (text.includes("name_normalized")) {
    throw new AppError(409, "DUPLICATE_PARTY_NAME", "A party with this name already exists.");
  }
  throw new AppError(409, "DUPLICATE_PARTY", "A party with this name or acronym already exists.");
}

async function assertNoDuplicateParty(
  database: D1Database,
  nameNormalized: string,
  acronymNormalized: string,
  excludeId?: string,
): Promise<void> {
  const db = createDb(database);
  const nameMatch = await db
    .select({ id: politicalParties.id })
    .from(politicalParties)
    .where(eq(politicalParties.nameNormalized, nameNormalized))
    .limit(1);
  if (nameMatch[0] && nameMatch[0].id !== excludeId) {
    throw new AppError(409, "DUPLICATE_PARTY_NAME", "A party with this name already exists.");
  }
  const acronymMatch = await db
    .select({ id: politicalParties.id })
    .from(politicalParties)
    .where(eq(politicalParties.acronymNormalized, acronymNormalized))
    .limit(1);
  if (acronymMatch[0] && acronymMatch[0].id !== excludeId) {
    throw new AppError(409, "DUPLICATE_PARTY_ACRONYM", "A party with this acronym already exists.");
  }
}

function toDto(row: PartyRow): PoliticalPartyDto {
  const hasLogo = Boolean(row.logoObjectKey);
  return {
    id: row.id,
    name: row.name,
    acronym: row.acronym,
    description: row.description,
    status: row.status as PoliticalPartyStatus,
    logo: {
      present: hasLogo,
      contentType: row.logoContentType,
      byteSize: row.logoByteSize,
      uploadedAt: row.logoUploadedAt,
      downloadPath: hasLogo ? `/api/v1/parties/${row.id}/logo` : null,
    },
    createdByUserId: row.createdByUserId,
    updatedByUserId: row.updatedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function getPartyRow(database: D1Database, id: string): Promise<PartyRow> {
  const rows = await createDb(database)
    .select()
    .from(politicalParties)
    .where(eq(politicalParties.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError(404, "NOT_FOUND", "Party not found.");
  return row;
}

export async function getParty(database: D1Database, id: string): Promise<PoliticalPartyDto> {
  return toDto(await getPartyRow(database, id));
}

/**
 * Future election assignment gate. Inactive parties must not be newly assigned.
 * Historical participation remains intact via stable party ids.
 */
export async function assertPartyAssignable(database: D1Database, partyId: string): Promise<void> {
  const row = await getPartyRow(database, partyId);
  if (row.status !== "ACTIVE") {
    throw new AppError(
      409,
      "PARTY_INACTIVE",
      "Inactive parties cannot be newly assigned to an election or contest.",
    );
  }
}

export async function listParties(
  database: D1Database,
  input: {
    search?: string;
    status?: PoliticalPartyStatus | "all";
    page: number;
    pageSize: number;
  },
): Promise<PoliticalPartyList> {
  const db = createDb(database);
  const filters = [];

  if (input.status && input.status !== "all") {
    filters.push(eq(politicalParties.status, input.status));
  }

  if (input.search?.trim()) {
    const term = input.search.trim();
    const normalizedName = `%${normalizePartyName(term)}%`;
    const normalizedAcronym = `%${normalizePartyAcronym(term)}%`;
    const raw = `%${term.replace(/\s+/g, " ")}%`;
    filters.push(
      or(
        like(politicalParties.nameNormalized, normalizedName),
        like(politicalParties.acronymNormalized, normalizedAcronym),
        like(politicalParties.name, raw),
        like(politicalParties.acronym, raw),
      ),
    );
  }

  const where = filters.length > 0 ? and(...filters) : undefined;
  const offset = (input.page - 1) * input.pageSize;

  const totalRows = await db
    .select({ value: count() })
    .from(politicalParties)
    .where(where);
  const total = Number(totalRows[0]?.value ?? 0);

  const items = await db
    .select()
    .from(politicalParties)
    .where(where)
    .orderBy(asc(politicalParties.name), desc(politicalParties.updatedAt))
    .limit(input.pageSize)
    .offset(offset);

  return {
    total,
    page: input.page,
    pageSize: input.pageSize,
    items: items.map(toDto),
  };
}

export async function createParty(
  database: D1Database,
  actorUserId: string,
  input: CreatePoliticalPartyRequest,
): Promise<PoliticalPartyDto> {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const name = displayPartyName(input.name);
  const acronym = displayPartyAcronym(input.acronym);
  const nameNormalized = normalizePartyName(name);
  const acronymNormalized = normalizePartyAcronym(acronym);
  const status: PoliticalPartyStatus = input.status ?? "ACTIVE";
  const description =
    input.description === undefined || input.description === null
      ? null
      : input.description.trim() || null;

  await assertNoDuplicateParty(database, nameNormalized, acronymNormalized);

  try {
    await createDb(database).insert(politicalParties).values({
      id,
      name,
      nameNormalized,
      acronym,
      acronymNormalized,
      description,
      status,
      logoObjectKey: null,
      logoContentType: null,
      logoByteSize: null,
      logoEtag: null,
      logoUploadedAt: null,
      createdByUserId: actorUserId,
      updatedByUserId: actorUserId,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    // Unique index is the concurrency backstop; Drizzle may wrap D1 errors.
    if (isUniqueConstraintError(error)) mapUniqueConflict(error);
    try {
      await assertNoDuplicateParty(database, nameNormalized, acronymNormalized);
    } catch (conflict) {
      if (conflict instanceof AppError) throw conflict;
    }
    throw error;
  }

  await recordAuditEvent(database, {
    actorUserId,
    action: "party.created",
    resourceType: "political_party",
    resourceId: id,
    outcome: "success",
    detail: { name, acronym, status },
  });

  return getParty(database, id);
}

export async function updateParty(
  database: D1Database,
  actorUserId: string,
  partyId: string,
  input: UpdatePoliticalPartyRequest,
): Promise<PoliticalPartyDto> {
  const existing = await getPartyRow(database, partyId);
  const now = new Date().toISOString();

  const nextName = input.name !== undefined ? displayPartyName(input.name) : existing.name;
  const nextAcronym =
    input.acronym !== undefined ? displayPartyAcronym(input.acronym) : existing.acronym;
  const nextDescription =
    input.description === undefined
      ? existing.description
      : input.description === null
        ? null
        : input.description.trim() || null;

  const previous = {
    name: existing.name,
    acronym: existing.acronym,
    description: existing.description,
  };
  const next = {
    name: nextName,
    acronym: nextAcronym,
    description: nextDescription,
  };

  if (
    previous.name === next.name &&
    previous.acronym === next.acronym &&
    previous.description === next.description
  ) {
    return toDto(existing);
  }

  const nextNameNormalized = normalizePartyName(nextName);
  const nextAcronymNormalized = normalizePartyAcronym(nextAcronym);
  await assertNoDuplicateParty(database, nextNameNormalized, nextAcronymNormalized, partyId);

  try {
    await createDb(database)
      .update(politicalParties)
      .set({
        name: nextName,
        nameNormalized: nextNameNormalized,
        acronym: nextAcronym,
        acronymNormalized: nextAcronymNormalized,
        description: nextDescription,
        updatedByUserId: actorUserId,
        updatedAt: now,
      })
      .where(eq(politicalParties.id, partyId));
  } catch (error) {
    mapUniqueConflict(error);
  }

  await recordAuditEvent(database, {
    actorUserId,
    action: "party.updated",
    resourceType: "political_party",
    resourceId: partyId,
    outcome: "success",
    detail: { previous, next },
  });

  return getParty(database, partyId);
}

export async function setPartyStatus(
  database: D1Database,
  actorUserId: string,
  partyId: string,
  status: PoliticalPartyStatus,
): Promise<PoliticalPartyDto> {
  const existing = await getPartyRow(database, partyId);
  if (existing.status === status) {
    return toDto(existing);
  }

  const now = new Date().toISOString();
  await createDb(database)
    .update(politicalParties)
    .set({
      status,
      updatedByUserId: actorUserId,
      updatedAt: now,
    })
    .where(eq(politicalParties.id, partyId));

  await recordAuditEvent(database, {
    actorUserId,
    action: status === "ACTIVE" ? "party.activated" : "party.deactivated",
    resourceType: "political_party",
    resourceId: partyId,
    outcome: "success",
    detail: { previousStatus: existing.status, nextStatus: status },
  });

  return getParty(database, partyId);
}

export async function uploadPartyLogo(
  env: Env,
  actorUserId: string,
  partyId: string,
  bytes: Uint8Array,
): Promise<PoliticalPartyDto> {
  const existing = await getPartyRow(env.DB, partyId);
  const previousKey = existing.logoObjectKey;

  let stored;
  try {
    stored = await putPartyLogoObject(env.EVIDENCE_BUCKET, partyId, bytes, actorUserId);
  } catch (error) {
    await recordAuditEvent(env.DB, {
      actorUserId,
      action: "party.logo_upload_failed",
      resourceType: "political_party",
      resourceId: partyId,
      outcome: "failure",
      detail: {
        message: error instanceof Error ? error.message : "upload failed",
      },
    });
    throw error;
  }

  const now = new Date().toISOString();
  try {
    await createDb(env.DB)
      .update(politicalParties)
      .set({
        logoObjectKey: stored.objectKey,
        logoContentType: stored.contentType,
        logoByteSize: stored.byteSize,
        logoEtag: stored.etag,
        logoUploadedAt: stored.uploadedAt,
        updatedByUserId: actorUserId,
        updatedAt: now,
      })
      .where(eq(politicalParties.id, partyId));
  } catch (error) {
    await deletePartyLogoObject(env.EVIDENCE_BUCKET, stored.objectKey);
    throw error;
  }

  if (previousKey && previousKey !== stored.objectKey) {
    try {
      await deletePartyLogoObject(env.EVIDENCE_BUCKET, previousKey);
    } catch {
      // Replacement already committed; orphan cleanup is best-effort.
    }
  }

  await recordAuditEvent(env.DB, {
    actorUserId,
    action: "party.logo_replaced",
    resourceType: "political_party",
    resourceId: partyId,
    outcome: "success",
    detail: {
      previousObjectKey: previousKey,
      nextObjectKey: stored.objectKey,
      contentType: stored.contentType,
      byteSize: stored.byteSize,
    },
  });

  return getParty(env.DB, partyId);
}

export async function materializeMissingPartyLogos(
  env: Env,
  actorUserId?: string | null,
): Promise<number> {
  const rows = await createDb(env.DB)
    .select()
    .from(politicalParties)
    .where(isNull(politicalParties.logoObjectKey));
  let stored = 0;
  for (const row of rows) {
    try {
      const bytes = generateMonogramPng(row.acronym);
      const saved = await putPartyLogoObject(
        env.EVIDENCE_BUCKET,
        row.id,
        bytes,
        actorUserId ?? "system",
      );
      const now = new Date().toISOString();
      await createDb(env.DB)
        .update(politicalParties)
        .set({
          logoObjectKey: saved.objectKey,
          logoContentType: saved.contentType,
          logoByteSize: saved.byteSize,
          logoEtag: saved.etag,
          logoUploadedAt: saved.uploadedAt,
          updatedAt: now,
        })
        .where(and(eq(politicalParties.id, row.id), isNull(politicalParties.logoObjectKey)));
      await recordAuditEvent(env.DB, {
        actorUserId: actorUserId ?? null,
        action: "party.logo_generated",
        resourceType: "political_party",
        resourceId: row.id,
        outcome: "success",
        detail: { objectKey: saved.objectKey, byteSize: saved.byteSize },
      });
      stored += 1;
    } catch {
      // A logo failure must not hide the party list or block other parties.
    }
  }
  return stored;
}

export async function getPartyLogoBytes(
  env: Env,
  partyId: string,
  actorUserId?: string | null,
): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  let row = await getPartyRow(env.DB, partyId);
  if (!row.logoObjectKey) {
    await materializeMissingPartyLogos(env, actorUserId);
    row = await getPartyRow(env.DB, partyId);
  }
  if (!row.logoObjectKey) {
    throw new AppError(404, "NOT_FOUND", "This party has no logo.");
  }
  const object = await readPartyLogoObject(env.EVIDENCE_BUCKET, row.logoObjectKey);
  if (!object) {
    throw new AppError(404, "NOT_FOUND", "Party logo object is missing from storage.");
  }
  return object;
}

export async function getPartyParticipations(
  database: D1Database,
  partyId: string,
): Promise<PoliticalPartyParticipation> {
  await getPartyRow(database, partyId);
  const { listParticipationsForParty } = await import("../elections/service");
  const items = await listParticipationsForParty(database, partyId);
  return {
    items,
    available: true,
    message:
      items.length === 0
        ? "This party is not assigned to any contests yet."
        : "Participation is based on contest party assignments; historical results keep this stable party id.",
  };
}

/** Soft-delete is not supported as hard delete; callers must deactivate. */
export async function refuseHardDelete(): Promise<never> {
  throw new AppError(
    405,
    "METHOD_NOT_ALLOWED",
    "Parties cannot be hard-deleted. Deactivate the party to prevent new assignments.",
  );
}
