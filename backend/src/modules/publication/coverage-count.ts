import { eq } from "drizzle-orm";
import { createDb } from "../../db/client";
import { electionCoverageItems, elections } from "../../db/schema";

/**
 * Expected polling units for an election using the same coverage rules as the admin dashboard.
 */
export async function expectedPollingUnitsForElection(
  database: D1Database,
  electionId: string,
): Promise<{ expected: number; note: string }> {
  const db = createDb(database);
  const totalRow = await database
    .prepare("SELECT COUNT(*) AS c FROM geo_polling_units")
    .first<{ c: number }>();
  const nationalTotal = Number(totalRow?.c ?? 0);

  const electionRows = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
  const election = electionRows[0];
  if (!election) {
    return { expected: 0, note: "Election not found." };
  }

  const coverage = await db
    .select()
    .from(electionCoverageItems)
    .where(eq(electionCoverageItems.electionId, electionId));

  if (election.coverageLevel === "national" || coverage.length === 0) {
    return {
      expected: nationalTotal,
      note: "Election coverage is national (or empty items). Expected PUs = all polling units.",
    };
  }

  if (election.coverageLevel === "regional") {
    const regionIds = coverage.filter((i) => i.geoType === "region").map((i) => i.geoId);
    if (!regionIds.length) return { expected: 0, note: "No region coverage items." };
    const row = await database
      .prepare(
        `SELECT COUNT(*) AS c
         FROM geo_polling_units pu
         JOIN geo_wards w ON w.id = pu.ward_id
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         WHERE s.region_id IN (${regionIds.map(() => "?").join(",")})`,
      )
      .bind(...regionIds)
      .first<{ c: number }>();
    return {
      expected: Number(row?.c ?? 0),
      note: "Expected PUs derived from selected regional coverage.",
    };
  }

  if (election.coverageLevel === "state") {
    const stateIds = coverage.filter((i) => i.geoType === "state").map((i) => i.geoId);
    if (!stateIds.length) return { expected: 0, note: "No state coverage items." };
    const row = await database
      .prepare(
        `SELECT COUNT(*) AS c
         FROM geo_polling_units pu
         JOIN geo_wards w ON w.id = pu.ward_id
         JOIN geo_lgas l ON l.id = w.lga_id
         WHERE l.state_id IN (${stateIds.map(() => "?").join(",")})`,
      )
      .bind(...stateIds)
      .first<{ c: number }>();
    return {
      expected: Number(row?.c ?? 0),
      note: "Expected PUs derived from selected state coverage.",
    };
  }

  if (election.coverageLevel === "lga") {
    const lgaIds = coverage.filter((i) => i.geoType === "lga").map((i) => i.geoId);
    if (!lgaIds.length) return { expected: 0, note: "No LGA coverage items." };
    const row = await database
      .prepare(
        `SELECT COUNT(*) AS c
         FROM geo_polling_units pu
         JOIN geo_wards w ON w.id = pu.ward_id
         WHERE w.lga_id IN (${lgaIds.map(() => "?").join(",")})`,
      )
      .bind(...lgaIds)
      .first<{ c: number }>();
    return {
      expected: Number(row?.c ?? 0),
      note: "Expected PUs derived from selected LGA coverage.",
    };
  }

  if (election.coverageLevel === "ward") {
    const wardIds = coverage.filter((i) => i.geoType === "ward").map((i) => i.geoId);
    if (!wardIds.length) return { expected: 0, note: "No ward coverage items." };
    const row = await database
      .prepare(
        `SELECT COUNT(*) AS c FROM geo_polling_units WHERE ward_id IN (${wardIds
          .map(() => "?")
          .join(",")})`,
      )
      .bind(...wardIds)
      .first<{ c: number }>();
    return {
      expected: Number(row?.c ?? 0),
      note: "Expected PUs derived from selected ward coverage.",
    };
  }

  if (election.coverageLevel === "polling_unit") {
    const count = coverage.filter((i) => i.geoType === "polling_unit").length;
    return {
      expected: count,
      note: "Expected PUs = explicit polling-unit coverage items.",
    };
  }

  return { expected: nationalTotal, note: "Fallback to national polling-unit count." };
}

export async function countActiveSubmissions(
  database: D1Database,
  electionId: string,
  contestId: string,
  geoFilter?: {
    regionId?: string;
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    pollingUnitId?: string;
  },
): Promise<number> {
  const where = [
    "rs.election_id = ?",
    "rs.contest_id = ?",
    "rs.status IN ('SUBMITTED', 'CORRECTED')",
  ];
  const binds: unknown[] = [electionId, contestId];

  if (geoFilter?.pollingUnitId) {
    where.push("rs.polling_unit_id = ?");
    binds.push(geoFilter.pollingUnitId);
  } else if (geoFilter?.wardId) {
    where.push("pu.ward_id = ?");
    binds.push(geoFilter.wardId);
  } else if (geoFilter?.lgaId) {
    where.push("w.lga_id = ?");
    binds.push(geoFilter.lgaId);
  } else if (geoFilter?.stateId) {
    where.push("l.state_id = ?");
    binds.push(geoFilter.stateId);
  } else if (geoFilter?.regionId) {
    where.push("s.region_id = ?");
    binds.push(geoFilter.regionId);
  }

  const row = await database
    .prepare(
      `SELECT COUNT(*) AS c
       FROM result_submissions rs
       JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE ${where.join(" AND ")}`,
    )
    .bind(...binds)
    .first<{ c: number }>();
  return Number(row?.c ?? 0);
}

/**
 * SQL fragment that limits polling-unit counts to an election's coverage.
 * National elections, and elections with no coverage rows, return an empty fragment
 * so existing full-directory queries stay unchanged.
 * The fragment uses aliases pu, w, l, and s and must be appended after a WHERE clause.
 */
export type CoverageConstraint = {
  sql: string;
  binds: string[];
};

export async function loadCoverageConstraint(
  database: D1Database,
  electionId: string,
): Promise<CoverageConstraint> {
  const row = await database
    .prepare(
      `SELECT e.coverage_level AS coverageLevel,
              (SELECT COUNT(*) FROM election_coverage_items i WHERE i.election_id = e.id) AS itemCount
       FROM elections e WHERE e.id = ?`,
    )
    .bind(electionId)
    .first<{ coverageLevel: string; itemCount: number }>();
  if (!row || row.coverageLevel === "national" || Number(row.itemCount) === 0) {
    return { sql: "", binds: [] };
  }

  const geoType = row.coverageLevel === "regional" ? "region" : row.coverageLevel;
  const items = await database
    .prepare(
      `SELECT geo_id AS geoId
       FROM election_coverage_items
       WHERE election_id = ? AND geo_type = ?`,
    )
    .bind(electionId, geoType)
    .all<{ geoId: string }>();
  const ids = (items.results ?? []).map((item) => item.geoId);
  const column: Record<string, string> = {
    region: "s.region_id",
    state: "l.state_id",
    lga: "w.lga_id",
    ward: "pu.ward_id",
    polling_unit: "pu.id",
  };
  const columnName = column[geoType];
  if (!columnName || ids.length === 0) return { sql: " AND 1 = 0", binds: [] };
  if (ids.length > 80) {
    return {
      sql: ` AND EXISTS (
        SELECT 1 FROM election_coverage_items i
        WHERE i.election_id = ?
          AND (
            (i.geo_type = 'polling_unit' AND i.geo_id = pu.id)
            OR (i.geo_type = 'ward' AND i.geo_id = pu.ward_id)
            OR (i.geo_type = 'lga' AND i.geo_id = w.lga_id)
            OR (i.geo_type = 'state' AND i.geo_id = l.state_id)
            OR (i.geo_type = 'region' AND i.geo_id = s.region_id)
          )
      )`,
      binds: [electionId],
    };
  }
  return {
    sql: ` AND ${columnName} IN (${ids.map(() => "?").join(",")})`,
    binds: ids,
  };
}
