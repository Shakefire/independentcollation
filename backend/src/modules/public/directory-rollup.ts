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

const DIRECTORY_KEY = "geo-region-counts-v1";
const EDGE_URL = "https://erms-internal.local/geo-region-counts-v1";

let productionDirectory: RegionDirectory | null = null;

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

/** One grouped geography read per isolate burst. Production keeps the result. */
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
