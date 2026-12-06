import type { ManagedRole } from "@election/api-contracts";
import { eq } from "drizzle-orm";
import { createDb } from "../../db/client";
import { geoStates, loginIdCounters } from "../../db/schema";
import { AppError } from "../../shared/errors";
import type { ResolvedJurisdiction } from "./jurisdiction";

function padSerial(serial: number): string {
  return String(serial).padStart(4, "0");
}

async function loadCodes(
  database: D1Database,
  role: ManagedRole,
  jurisdiction: ResolvedJurisdiction,
): Promise<{ prefix: string }> {
  const db = createDb(database);

  if (role === "STATE_ADMIN") {
    const state = await db
      .select({ code: geoStates.code })
      .from(geoStates)
      .where(eq(geoStates.id, jurisdiction.stateId!))
      .limit(1);
    if (!state[0]) throw new AppError(400, "VALIDATION_ERROR", "Select a valid state.");
    return { prefix: `STA-${state[0].code}` };
  }

  if (role === "LGA_ADMIN") {
    const rows = await database
      .prepare(
        `SELECT s.code AS stateCode, l.code AS lgaCode
         FROM geo_lgas l
         JOIN geo_states s ON s.id = l.state_id
         WHERE l.id = ?`,
      )
      .bind(jurisdiction.lgaId)
      .first<{ stateCode: string; lgaCode: string }>();
    if (!rows) throw new AppError(400, "VALIDATION_ERROR", "Select a valid LGA.");
    return { prefix: `LGA-${rows.stateCode}-${rows.lgaCode}` };
  }

  if (role === "WARD_SUPERVISOR") {
    const rows = await database
      .prepare(
        `SELECT s.code AS stateCode, l.code AS lgaCode, w.code AS wardCode
         FROM geo_wards w
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         WHERE w.id = ?`,
      )
      .bind(jurisdiction.wardId)
      .first<{ stateCode: string; lgaCode: string; wardCode: string }>();
    if (!rows) throw new AppError(400, "VALIDATION_ERROR", "Select a valid ward.");
    return { prefix: `WRD-${rows.stateCode}-${rows.lgaCode}-${rows.wardCode}` };
  }

  const rows = await database
    .prepare(
      `SELECT s.code AS stateCode, l.code AS lgaCode, w.code AS wardCode, p.code AS puCode
       FROM geo_polling_units p
       JOIN geo_wards w ON w.id = p.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE p.id = ?`,
    )
    .bind(jurisdiction.pollingUnitId)
    .first<{ stateCode: string; lgaCode: string; wardCode: string; puCode: string }>();
  if (!rows) throw new AppError(400, "VALIDATION_ERROR", "Select a valid polling unit.");
  return {
    prefix: `PUO-${rows.stateCode}-${rows.lgaCode}-${rows.wardCode}-${rows.puCode}`,
  };
}

/**
 * Allocate the next login id for a role/jurisdiction prefix.
 * Uses login_id_counters with retry on unique races.
 */
export async function allocateLoginId(
  database: D1Database,
  role: ManagedRole,
  jurisdiction: ResolvedJurisdiction,
): Promise<string> {
  const { prefix } = await loadCodes(database, role, jurisdiction);
  const db = createDb(database);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const existing = await db
      .select()
      .from(loginIdCounters)
      .where(eq(loginIdCounters.prefix, prefix))
      .limit(1);

    let serial: number;
    if (!existing[0]) {
      try {
        await db.insert(loginIdCounters).values({ prefix, nextSerial: 2 });
        serial = 1;
      } catch {
        continue;
      }
    } else {
      serial = existing[0].nextSerial;
      const updated = await database
        .prepare(
          `UPDATE login_id_counters
           SET next_serial = next_serial + 1
           WHERE prefix = ? AND next_serial = ?`,
        )
        .bind(prefix, serial)
        .run();
      if ((updated.meta?.changes ?? 0) === 0) continue;
    }

    return `${prefix}-${padSerial(serial)}`;
  }

  throw new AppError(409, "CONFLICT", "Could not allocate a unique login ID. Retry.");
}
