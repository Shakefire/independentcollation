import { KNOWN_REGIONS } from "../elections/coverage";
import { coalesce } from "../../shared/coalesce";
import type { PublicGeoChild } from "@election/api-contracts";

const REGION_LABELS: Record<string, string> = {
  "north-central": "North Central",
  "north-east": "North East",
  "north-west": "North West",
  "south-east": "South East",
  "south-south": "South South",
  "south-west": "South West",
};

export type RegionDirectoryRow = {
  regionId: string;
  expectedPollingUnits: number;
};

export type RegionDirectory = {
  rows: RegionDirectoryRow[];
  total: number;
};

export type GeoChildCountRow = {
  id: string;
  name: string;
  code: string;
  expectedPollingUnits: number;
};

export type GeoChildDirectory = {
  rows: GeoChildCountRow[];
  total: number;
};

const DIRECTORY_KEY = "geo-region-counts-v1";
const EDGE_URL = "https://erms-internal.local/geo-region-counts-v1";

let productionDirectory: RegionDirectory | null = null;
let productionAllStatesDir: {
  rows: Array<GeoChildCountRow & { regionId: string }>;
  total: number;
} | null = null;
const productionStateDirs = new Map<string, GeoChildDirectory>();
const productionLgaDirs = new Map<string, GeoChildDirectory>();
const productionWardDirs = new Map<string, GeoChildDirectory>();

export function buildNationalChildren(
  directory: RegionDirectory,
  publishedByRegion: ReadonlyMap<string, number>,
): PublicGeoChild[] {
  return directory.rows
    .filter((row) => (KNOWN_REGIONS as readonly string[]).includes(row.regionId))
    .slice()
    .sort((a, b) => a.regionId.localeCompare(b.regionId))
    .map((row) => ({
      level: "region" as const,
      id: row.regionId,
      name: REGION_LABELS[row.regionId] ?? row.regionId,
      code: null,
      publishedPollingUnits: publishedByRegion.get(row.regionId) ?? 0,
      expectedPollingUnits: row.expectedPollingUnits,
    }));
}

async function queryRegionDirectory(database: D1Database): Promise<RegionDirectory> {
  const listed = await database
    .prepare(
      `SELECT s.region_id AS regionId, COUNT(*) AS expectedPollingUnits
       FROM geo_polling_units pu
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       GROUP BY s.region_id`,
    )
    .all<{ regionId: string; expectedPollingUnits: number }>();
  const rows = (listed.results ?? []).map((row) => ({
    regionId: row.regionId,
    expectedPollingUnits: Number(row.expectedPollingUnits),
  }));
  return {
    rows,
    total: rows.reduce((sum, row) => sum + row.expectedPollingUnits, 0),
  };
}

async function readEdgeDirectory(): Promise<RegionDirectory | null> {
  try {
    const hit = await caches.default.match(EDGE_URL);
    if (!hit) return null;
    const body = (await hit.json()) as RegionDirectory;
    if (!Array.isArray(body.rows) || typeof body.total !== "number") return null;
    return {
      total: body.total,
      rows: body.rows.map((row) => ({
        regionId: String(row.regionId),
        expectedPollingUnits: Number(row.expectedPollingUnits),
      })),
    };
  } catch {
    return null;
  }
}

async function writeEdgeDirectory(directory: RegionDirectory): Promise<void> {
  try {
    await caches.default.put(
      EDGE_URL,
      new Response(JSON.stringify(directory), {
        headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
      }),
    );
  } catch {
    // The in-flight coalesce still protects this isolate if the edge cache is unavailable.
  }
}

/** One grouped geography read per isolate burst. Production keeps the static directory counts. */
export function loadRegionDirectory(
  database: D1Database,
  options?: { edgeCache?: boolean },
): Promise<RegionDirectory> {
  if (options?.edgeCache && productionDirectory) return Promise.resolve(productionDirectory);
  return coalesce(DIRECTORY_KEY, async () => {
    if (options?.edgeCache) {
      const edge = await readEdgeDirectory();
      if (edge) {
        productionDirectory = edge;
        return edge;
      }
    }
    const directory = await queryRegionDirectory(database);
    if (options?.edgeCache) {
      productionDirectory = directory;
      await writeEdgeDirectory(directory);
    }
    return directory;
  });
}

/** Static PU counts for all 36 states + FCT (for direct National -> State IReV exploration). */
export function loadAllStatesDirectory(
  database: D1Database,
  options?: { edgeCache?: boolean },
): Promise<{ rows: Array<GeoChildCountRow & { regionId: string }>; total: number }> {
  if (options?.edgeCache && productionAllStatesDir) {
    return Promise.resolve(productionAllStatesDir);
  }
  return coalesce("geo-all-states-dir-v1", async () => {
    if (options?.edgeCache && productionAllStatesDir) return productionAllStatesDir;
    const listed = await database
      .prepare(
        `SELECT s.id AS id, s.name AS name, s.code AS code, s.region_id AS regionId,
                COUNT(pu.id) AS expectedPollingUnits
         FROM geo_states s
         JOIN geo_lgas l ON l.state_id = s.id
         JOIN geo_wards w ON w.lga_id = l.id
         JOIN geo_polling_units pu ON pu.ward_id = w.id
         GROUP BY s.id
         ORDER BY s.name COLLATE NOCASE`,
      )
      .all<GeoChildCountRow & { regionId: string }>();
    const rows = (listed.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      regionId: r.regionId,
      expectedPollingUnits: Number(r.expectedPollingUnits),
    }));
    const dir = {
      rows,
      total: rows.reduce((sum, r) => sum + r.expectedPollingUnits, 0),
    };
    if (options?.edgeCache) productionAllStatesDir = dir;
    return dir;
  });
}

/** Static state PU counts within a region (no join to result_submissions). */
export function loadStateDirectory(
  database: D1Database,
  regionId: string,
  options?: { edgeCache?: boolean },
): Promise<GeoChildDirectory> {
  if (options?.edgeCache) {
    const hit = productionStateDirs.get(regionId);
    if (hit) return Promise.resolve(hit);
  }
  return coalesce(`geo-states-dir:${regionId}`, async () => {
    const listed = await database
      .prepare(
        `SELECT s.id AS id, s.name AS name, s.code AS code,
                COUNT(pu.id) AS expectedPollingUnits
         FROM geo_states s
         JOIN geo_lgas l ON l.state_id = s.id
         JOIN geo_wards w ON w.lga_id = l.id
         JOIN geo_polling_units pu ON pu.ward_id = w.id
         WHERE s.region_id = ?
         GROUP BY s.id
         ORDER BY s.name COLLATE NOCASE`,
      )
      .bind(regionId)
      .all<GeoChildCountRow>();
    const rows = (listed.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      expectedPollingUnits: Number(r.expectedPollingUnits),
    }));
    const dir = {
      rows,
      total: rows.reduce((sum, r) => sum + r.expectedPollingUnits, 0),
    };
    if (options?.edgeCache) productionStateDirs.set(regionId, dir);
    return dir;
  });
}

/** Static LGA PU counts within a state (no join to result_submissions). */
export function loadLgaDirectory(
  database: D1Database,
  stateId: string,
  options?: { edgeCache?: boolean },
): Promise<GeoChildDirectory> {
  if (options?.edgeCache) {
    const hit = productionLgaDirs.get(stateId);
    if (hit) return Promise.resolve(hit);
  }
  return coalesce(`geo-lgas-dir:${stateId}`, async () => {
    const listed = await database
      .prepare(
        `SELECT l.id AS id, l.name AS name, l.code AS code,
                COUNT(pu.id) AS expectedPollingUnits
         FROM geo_lgas l
         JOIN geo_wards w ON w.lga_id = l.id
         JOIN geo_polling_units pu ON pu.ward_id = w.id
         WHERE l.state_id = ?
         GROUP BY l.id
         ORDER BY l.name COLLATE NOCASE`,
      )
      .bind(stateId)
      .all<GeoChildCountRow>();
    const rows = (listed.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      expectedPollingUnits: Number(r.expectedPollingUnits),
    }));
    const dir = {
      rows,
      total: rows.reduce((sum, r) => sum + r.expectedPollingUnits, 0),
    };
    if (options?.edgeCache) productionLgaDirs.set(stateId, dir);
    return dir;
  });
}

/** Static ward PU counts within an LGA (no join to result_submissions). */
export function loadWardDirectory(
  database: D1Database,
  lgaId: string,
  options?: { edgeCache?: boolean },
): Promise<GeoChildDirectory> {
  if (options?.edgeCache) {
    const hit = productionWardDirs.get(lgaId);
    if (hit) return Promise.resolve(hit);
  }
  return coalesce(`geo-wards-dir:${lgaId}`, async () => {
    const listed = await database
      .prepare(
        `SELECT w.id AS id, w.name AS name, w.code AS code,
                COUNT(pu.id) AS expectedPollingUnits
         FROM geo_wards w
         JOIN geo_polling_units pu ON pu.ward_id = w.id
         WHERE w.lga_id = ?
         GROUP BY w.id
         ORDER BY w.name COLLATE NOCASE`,
      )
      .bind(lgaId)
      .all<GeoChildCountRow>();
    const rows = (listed.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      expectedPollingUnits: Number(r.expectedPollingUnits),
    }));
    const dir = {
      rows,
      total: rows.reduce((sum, r) => sum + r.expectedPollingUnits, 0),
    };
    if (options?.edgeCache) productionWardDirs.set(lgaId, dir);
    return dir;
  });
}
