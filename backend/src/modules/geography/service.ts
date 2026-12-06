import { eq } from "drizzle-orm";
import type { AuthUser } from "@election/api-contracts";
import { createDb } from "../../db/client";
import { geoLgas, geoPollingUnits, geoStates, geoWards } from "../../db/schema";
import { AppError } from "../../shared/errors";
import { bytesToArrayBuffer, toCsv, toSpreadsheetMl } from "../../shared/export-files";
import { recordAuditEvent } from "../audit/service";
import type {
  createLgaSchema,
  createPollingUnitSchema,
  createStateSchema,
  createWardSchema,
  geographyExportQuerySchema,
  updateLgaSchema,
  updatePollingUnitSchema,
  updateStateSchema,
  updateWardSchema,
} from "./validation";
import type { z } from "zod";

type D1 = D1Database;
type CreateState = z.infer<typeof createStateSchema>;
type UpdateState = z.infer<typeof updateStateSchema>;
type CreateLga = z.infer<typeof createLgaSchema>;
type UpdateLga = z.infer<typeof updateLgaSchema>;
type CreateWard = z.infer<typeof createWardSchema>;
type UpdateWard = z.infer<typeof updateWardSchema>;
type CreatePu = z.infer<typeof createPollingUnitSchema>;
type UpdatePu = z.infer<typeof updatePollingUnitSchema>;
type ExportQuery = z.infer<typeof geographyExportQuerySchema>;

function nowIso() {
  return new Date().toISOString();
}

function slugId(prefix: string, code: string) {
  return `${prefix}-${code.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`.replace(/-+$/g, "");
}

function assertCanReadStates(user: AuthUser) {
  if (user.roles.includes("SUPER_ADMIN")) return;
  if (!user.assignedStateId && !user.roles.includes("SUPER_ADMIN")) {
    throw new AppError(403, "FORBIDDEN", "Geography access requires an assigned jurisdiction.");
  }
}

export async function listStates(database: D1, user: AuthUser) {
  assertCanReadStates(user);
  const db = createDb(database);
  if (user.roles.includes("SUPER_ADMIN")) {
    return db
      .select({
        id: geoStates.id,
        name: geoStates.name,
        code: geoStates.code,
        regionId: geoStates.regionId,
      })
      .from(geoStates)
      .orderBy(geoStates.name);
  }
  if (!user.assignedStateId) {
    throw new AppError(403, "FORBIDDEN", "No assigned state.");
  }
  return db
    .select({
      id: geoStates.id,
      name: geoStates.name,
      code: geoStates.code,
      regionId: geoStates.regionId,
    })
    .from(geoStates)
    .where(eq(geoStates.id, user.assignedStateId));
}

export async function listLgas(database: D1, user: AuthUser, stateId: string) {
  if (!user.roles.includes("SUPER_ADMIN")) {
    if (user.assignedStateId && user.assignedStateId !== stateId) {
      throw new AppError(403, "FORBIDDEN", "Outside assigned state.");
    }
    if (user.assignedLgaId && !user.roles.includes("STATE_ADMIN")) {
      // LGA/ward roles still list siblings only when parent matches assigned state
    }
  }
  const db = createDb(database);
  if (user.roles.includes("LGA_ADMIN") || user.roles.includes("WARD_SUPERVISOR") || user.roles.includes("POLLING_UNIT_OFFICER")) {
    if (user.assignedLgaId) {
      return db
        .select({
          id: geoLgas.id,
          stateId: geoLgas.stateId,
          name: geoLgas.name,
          code: geoLgas.code,
        })
        .from(geoLgas)
        .where(eq(geoLgas.id, user.assignedLgaId));
    }
  }
  return db
    .select({
      id: geoLgas.id,
      stateId: geoLgas.stateId,
      name: geoLgas.name,
      code: geoLgas.code,
    })
    .from(geoLgas)
    .where(eq(geoLgas.stateId, stateId))
    .orderBy(geoLgas.name);
}

export async function listWards(database: D1, user: AuthUser, lgaId: string) {
  if (!user.roles.includes("SUPER_ADMIN") && !user.roles.includes("STATE_ADMIN")) {
    if (user.assignedLgaId && user.assignedLgaId !== lgaId) {
      throw new AppError(403, "FORBIDDEN", "Outside assigned LGA.");
    }
  }
  const db = createDb(database);
  if (user.roles.includes("WARD_SUPERVISOR") || user.roles.includes("POLLING_UNIT_OFFICER")) {
    if (user.assignedWardId) {
      return db
        .select({
          id: geoWards.id,
          lgaId: geoWards.lgaId,
          name: geoWards.name,
          code: geoWards.code,
        })
        .from(geoWards)
        .where(eq(geoWards.id, user.assignedWardId));
    }
  }
  return db
    .select({
      id: geoWards.id,
      lgaId: geoWards.lgaId,
      name: geoWards.name,
      code: geoWards.code,
    })
    .from(geoWards)
    .where(eq(geoWards.lgaId, lgaId))
    .orderBy(geoWards.name);
}

export async function listPollingUnits(database: D1, user: AuthUser, wardId: string) {
  if (!user.roles.includes("SUPER_ADMIN") && !user.roles.includes("STATE_ADMIN") && !user.roles.includes("LGA_ADMIN")) {
    if (user.assignedWardId && user.assignedWardId !== wardId) {
      throw new AppError(403, "FORBIDDEN", "Outside assigned ward.");
    }
  }
  const db = createDb(database);
  if (user.roles.includes("POLLING_UNIT_OFFICER") && user.assignedPollingUnitId) {
    return db
      .select({
        id: geoPollingUnits.id,
        wardId: geoPollingUnits.wardId,
        name: geoPollingUnits.name,
        code: geoPollingUnits.code,
      })
      .from(geoPollingUnits)
      .where(eq(geoPollingUnits.id, user.assignedPollingUnitId));
  }
  return db
    .select({
      id: geoPollingUnits.id,
      wardId: geoPollingUnits.wardId,
      name: geoPollingUnits.name,
      code: geoPollingUnits.code,
    })
    .from(geoPollingUnits)
    .where(eq(geoPollingUnits.wardId, wardId))
    .orderBy(geoPollingUnits.name);
}

export async function createState(database: D1, actorUserId: string, input: CreateState) {
  const db = createDb(database);
  const id = input.id ?? slugId("st", input.code);
  try {
    await db.insert(geoStates).values({
      id,
      name: input.name,
      code: input.code,
      regionId: input.regionId,
      createdAt: nowIso(),
    });
  } catch {
    throw new AppError(409, "CONFLICT", "A state with that id or code already exists.");
  }
  await recordAuditEvent(database, { actorUserId, action: "geography.state_created", resourceType: "geo_state", resourceId: id, outcome: "success", detail: { after: input }, });
  return { id, name: input.name, code: input.code, regionId: input.regionId };
}

export async function updateState(database: D1, actorUserId: string, id: string, input: UpdateState) {
  const db = createDb(database);
  const existing = await db.select().from(geoStates).where(eq(geoStates.id, id)).get();
  if (!existing) throw new AppError(404, "NOT_FOUND", "State not found.");
  await db
    .update(geoStates)
    .set({
      name: input.name ?? existing.name,
      code: input.code ?? existing.code,
      regionId: input.regionId ?? existing.regionId,
    })
    .where(eq(geoStates.id, id));
  await recordAuditEvent(database, {
    actorUserId,
    action: "geography.state_updated",
    resourceType: "geo_state",
    resourceId: id,
    outcome: "success",
    detail: { before: existing, after: input },
  });
  return { id, name: input.name ?? existing.name, code: input.code ?? existing.code, regionId: input.regionId ?? existing.regionId };
}

export async function createLga(database: D1, actorUserId: string, input: CreateLga) {
  const db = createDb(database);
  const parent = await db.select().from(geoStates).where(eq(geoStates.id, input.stateId)).get();
  if (!parent) throw new AppError(400, "INVALID_PARENT", "stateId does not exist.");
  const id = input.id ?? slugId("lga", `${parent.code}-${input.code}`);
  try {
    await db.insert(geoLgas).values({
      id,
      stateId: input.stateId,
      name: input.name,
      code: input.code,
      createdAt: nowIso(),
    });
  } catch {
    throw new AppError(409, "CONFLICT", "An LGA with that id or code already exists under the state.");
  }
  await recordAuditEvent(database, { actorUserId, action: "geography.lga_created", resourceType: "geo_lga", resourceId: id, outcome: "success", detail: { after: input }, });
  return { id, stateId: input.stateId, name: input.name, code: input.code };
}

export async function updateLga(database: D1, actorUserId: string, id: string, input: UpdateLga) {
  const db = createDb(database);
  const existing = await db.select().from(geoLgas).where(eq(geoLgas.id, id)).get();
  if (!existing) throw new AppError(404, "NOT_FOUND", "LGA not found.");
  await db
    .update(geoLgas)
    .set({
      name: input.name ?? existing.name,
      code: input.code ?? existing.code,
    })
    .where(eq(geoLgas.id, id));
  await recordAuditEvent(database, {
    actorUserId,
    action: "geography.lga_updated",
    resourceType: "geo_lga",
    resourceId: id,
    outcome: "success",
    detail: { before: existing, after: input },
  });
  return { id, stateId: existing.stateId, name: input.name ?? existing.name, code: input.code ?? existing.code };
}

export async function createWard(database: D1, actorUserId: string, input: CreateWard) {
  const db = createDb(database);
  const parent = await db.select().from(geoLgas).where(eq(geoLgas.id, input.lgaId)).get();
  if (!parent) throw new AppError(400, "INVALID_PARENT", "lgaId does not exist.");
  const id = input.id ?? slugId("ward", `${parent.code}-${input.code}`);
  try {
    await db.insert(geoWards).values({
      id,
      lgaId: input.lgaId,
      name: input.name,
      code: input.code,
      createdAt: nowIso(),
    });
  } catch {
    throw new AppError(409, "CONFLICT", "A ward with that id or code already exists under the LGA.");
  }
  await recordAuditEvent(database, { actorUserId, action: "geography.ward_created", resourceType: "geo_ward", resourceId: id, outcome: "success", detail: { after: input }, });
  return { id, lgaId: input.lgaId, name: input.name, code: input.code };
}

export async function updateWard(database: D1, actorUserId: string, id: string, input: UpdateWard) {
  const db = createDb(database);
  const existing = await db.select().from(geoWards).where(eq(geoWards.id, id)).get();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Ward not found.");
  await db
    .update(geoWards)
    .set({
      name: input.name ?? existing.name,
      code: input.code ?? existing.code,
    })
    .where(eq(geoWards.id, id));
  await recordAuditEvent(database, {
    actorUserId,
    action: "geography.ward_updated",
    resourceType: "geo_ward",
    resourceId: id,
    outcome: "success",
    detail: { before: existing, after: input },
  });
  return { id, lgaId: existing.lgaId, name: input.name ?? existing.name, code: input.code ?? existing.code };
}

export async function createPollingUnit(database: D1, actorUserId: string, input: CreatePu) {
  const db = createDb(database);
  const parent = await db.select().from(geoWards).where(eq(geoWards.id, input.wardId)).get();
  if (!parent) throw new AppError(400, "INVALID_PARENT", "wardId does not exist.");
  const id = input.id ?? slugId("pu", `${parent.code}-${input.code}`);
  try {
    await db.insert(geoPollingUnits).values({
      id,
      wardId: input.wardId,
      name: input.name,
      code: input.code,
      createdAt: nowIso(),
    });
  } catch {
    throw new AppError(409, "CONFLICT", "A polling unit with that id or code already exists under the ward.");
  }
  await recordAuditEvent(database, { actorUserId, action: "geography.polling_unit_created", resourceType: "geo_polling_unit", resourceId: id, outcome: "success", detail: { after: input }, });
  return { id, wardId: input.wardId, name: input.name, code: input.code };
}

export async function updatePollingUnit(database: D1, actorUserId: string, id: string, input: UpdatePu) {
  const db = createDb(database);
  const existing = await db.select().from(geoPollingUnits).where(eq(geoPollingUnits.id, id)).get();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Polling unit not found.");
  await db
    .update(geoPollingUnits)
    .set({
      name: input.name ?? existing.name,
      code: input.code ?? existing.code,
    })
    .where(eq(geoPollingUnits.id, id));
  await recordAuditEvent(database, {
    actorUserId,
    action: "geography.polling_unit_updated",
    resourceType: "geo_polling_unit",
    resourceId: id,
    outcome: "success",
    detail: { before: existing, after: input },
  });
  return {
    id,
    wardId: existing.wardId,
    name: input.name ?? existing.name,
    code: input.code ?? existing.code,
  };
}

export async function exportGeography(database: D1, query: ExportQuery) {
  const db = createDb(database);
  let headers: string[] = [];
  let rows: Array<Array<string | number | null>> = [];

  if (query.level === "states") {
    const items = await db.select().from(geoStates).orderBy(geoStates.name);
    headers = ["id", "name", "code", "regionId", "createdAt"];
    rows = items.map((r) => [r.id, r.name, r.code, r.regionId, r.createdAt]);
  } else if (query.level === "lgas") {
    if (!query.parentId) throw new AppError(400, "PARENT_REQUIRED", "parentId (stateId) is required for LGA export.");
    const items = await db.select().from(geoLgas).where(eq(geoLgas.stateId, query.parentId)).orderBy(geoLgas.name);
    headers = ["id", "stateId", "name", "code", "createdAt"];
    rows = items.map((r) => [r.id, r.stateId, r.name, r.code, r.createdAt]);
  } else if (query.level === "wards") {
    if (!query.parentId) throw new AppError(400, "PARENT_REQUIRED", "parentId (lgaId) is required for ward export.");
    const items = await db.select().from(geoWards).where(eq(geoWards.lgaId, query.parentId)).orderBy(geoWards.name);
    headers = ["id", "lgaId", "name", "code", "createdAt"];
    rows = items.map((r) => [r.id, r.lgaId, r.name, r.code, r.createdAt]);
  } else {
    if (!query.parentId) {
      throw new AppError(400, "PARENT_REQUIRED", "parentId (wardId) is required for polling-unit export.");
    }
    const items = await db
      .select()
      .from(geoPollingUnits)
      .where(eq(geoPollingUnits.wardId, query.parentId))
      .orderBy(geoPollingUnits.name);
    headers = ["id", "wardId", "name", "code", "createdAt"];
    rows = items.map((r) => [r.id, r.wardId, r.name, r.code, r.createdAt]);
  }

  const filename = `geography-${query.level}-${Date.now()}.${query.format === "csv" ? "csv" : "xls"}`;
  if (query.format === "csv") {
    const body = toCsv(headers, rows);
    return {
      filename,
      contentType: "text/csv; charset=utf-8",
      body: bytesToArrayBuffer(new TextEncoder().encode(body)),
    };
  }
  const body = toSpreadsheetMl(`geography-${query.level}`, headers, rows);
  return {
    filename,
    contentType: "application/vnd.ms-excel",
    body: bytesToArrayBuffer(body),
  };
}
