import type {
  ContestScopeLevel,
  PublicAggregateResult,
  PublicDefaultLocation,
  PublicElectionCategory,
  PublicElectionSummary,
  PublicEvidenceItem,
  PublicGeoChild,
  PublicGeoLevel,
  PublicPartyResult,
  PublicPortalStats,
  PublicPublishedContest,
  PublicPublishedElection,
  PublicSearchResult,
  PublicVoterStatistics,
} from "@election/api-contracts";
import { coalesce } from "../../shared/coalesce";
import { AppError } from "../../shared/errors";
import { KNOWN_REGIONS } from "../elections/coverage";
import {
  buildNationalChildren,
  loadAllStatesDirectory,
  loadLgaDirectory,
  loadRegionDirectory,
  loadStateDirectory,
  loadWardDirectory,
  type RegionDirectory,
} from "./directory-rollup";
import {
  countActiveSubmissions,
  expectedPollingUnitsForElection,
  loadCoverageConstraint,
  type CoverageConstraint,
} from "../publication/coverage-count";
import { getActivePublication } from "../publication/service";

const REGION_LABELS: Record<string, string> = {
  "north-central": "North Central",
  "north-east": "North East",
  "north-west": "North West",
  "south-east": "South East",
  "south-south": "South South",
  "south-west": "South West",
};

const productionLimitedGeoCache = new Map<string, { rows: Array<{ id: string; name: string; code: string | null; expectedPollingUnits: number }>; total: number }>();

async function cachedLimitedGeo<T extends { rows: Array<{ id: string; name: string; code: string | null; expectedPollingUnits: number }>; total: number }>(
  key: string,
  edgeCache: boolean | undefined,
  load: () => Promise<T>,
): Promise<T> {
  if (edgeCache) {
    const hit = productionLimitedGeoCache.get(key);
    if (hit) return hit as T;
  }
  return coalesce(`geo-limited:${key}`, async () => {
    if (edgeCache) {
      const again = productionLimitedGeoCache.get(key);
      if (again) return again as T;
    }
    const fresh = await load();
    if (edgeCache) {
      if (productionLimitedGeoCache.size > 300) {
        const oldest = productionLimitedGeoCache.keys().next().value;
        if (oldest) productionLimitedGeoCache.delete(oldest);
      }
      productionLimitedGeoCache.set(key, fresh);
    }
    return fresh;
  });
}

type LocationQuery = {
  level: PublicGeoLevel;
  regionId?: string;
  stateId?: string;
  lgaId?: string;
  wardId?: string;
  pollingUnitId?: string;
};

function publicCacheMeta(updatedAt: string) {
  return {
    updatedAt,
    /** Short public cache; publication updates bump updatedAt for invalidation via short TTL. */
    cacheControl: "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
  };
}

async function listPublishedElectionRows(database: D1Database) {
  return database
    .prepare(
      `SELECT e.id AS id,
              e.name AS name,
              e.election_type AS electionType,
              e.election_date AS electionDate,
              e.year AS year,
              e.coverage_level AS coverageLevel,
              e.description AS description,
              COUNT(DISTINCT p.contest_id) AS publishedContestCount,
              MAX(p.published_at) AS latestPublishedAt,
              MAX(p.updated_at) AS latestUpdatedAt
       FROM result_publications p
       JOIN elections e ON e.id = p.election_id
       WHERE p.status = 'PUBLISHED'
       GROUP BY e.id
       ORDER BY MAX(p.updated_at) DESC`,
    )
    .all<{
      id: string;
      name: string;
      electionType: string;
      electionDate: string;
      year: number;
      coverageLevel: string;
      description: string | null;
      publishedContestCount: number;
      latestPublishedAt: string;
      latestUpdatedAt: string;
    }>();
}

function mapElection(row: {
  id: string;
  name: string;
  electionType: string;
  electionDate: string;
  year: number;
  coverageLevel: string;
  description: string | null;
  publishedContestCount: number;
  latestPublishedAt: string;
  latestUpdatedAt: string;
}): PublicPublishedElection {
  return {
    id: row.id,
    name: row.name,
    electionType: row.electionType as PublicPublishedElection["electionType"],
    electionDate: row.electionDate,
    year: row.year,
    coverageLevel: row.coverageLevel as PublicPublishedElection["coverageLevel"],
    description: row.description,
    publishedContestCount: Number(row.publishedContestCount),
    latestPublishedAt: row.latestPublishedAt,
    latestUpdatedAt: row.latestUpdatedAt,
  };
}

function isSyntheticRecord(name: string, description: string | null): boolean {
  const n = name.trim().toLowerCase();
  const d = (description ?? "").toLowerCase();
  return (
    n.includes("[synthetic test]") ||
    n.includes("synthetic") ||
    n === "test election" ||
    n.startsWith("test election ") ||
    d.includes("synthetic test")
  );
}

function isFctState(stateId?: string | null, stateName?: string | null): boolean {
  return stateId === "st-37" || (stateName ?? "").trim().toUpperCase() === "FCT";
}

function resolveElectionCategory(input: {
  electionType: string;
  electionName: string;
  coverageLevel: string;
  positions: string[];
}): PublicElectionCategory {
  const et = input.electionType.toLowerCase();
  const name = input.electionName.toLowerCase();
  const posJoined = input.positions.join(" ").toLowerCase();

  if (et.includes("presidential") || posJoined.includes("president")) {
    return "Presidential Election";
  }
  if (et.includes("governorship") || posJoined.includes("governor")) {
    return "Governorship Election";
  }
  if (posJoined.includes("senator") || name.includes("senate")) {
    return "Senate Election";
  }
  if (
    posJoined.includes("house of representatives") ||
    name.includes("house of representatives") ||
    name.includes("hor ")
  ) {
    return "House of Representatives Election";
  }
  if (et.includes("state assembly") || posJoined.includes("state house of assembly")) {
    return "State House of Assembly Election";
  }
  if (
    input.coverageLevel === "ward" ||
    posJoined.includes("councillor") ||
    name.includes("councillor")
  ) {
    return "Councillorship Election";
  }
  if (et.includes("fct area council") || posJoined.includes("area council")) {
    return "FCT Area Council Chairmanship Election";
  }
  if (et.includes("local government") || posJoined.includes("chairman")) {
    return "Local Government Chairmanship Election";
  }
  if (et.includes("national assembly")) {
    return "Senate Election";
  }
  return "Local Government Chairmanship Election";
}

function resolveScopeLabel(input: {
  electionType: string;
  position?: string | null;
  constituency?: string | null;
  coverageLevel: string;
  geoType?: string | null;
  isFct: boolean;
}): string {
  const et = input.electionType.toLowerCase();
  const pos = (input.position ?? "").toLowerCase();
  if (et.includes("senate") || pos.includes("senator")) return "Senatorial District";
  if (et.includes("house of representatives") || pos.includes("house of representatives")) {
    return "Federal Constituency";
  }
  if (et.includes("state house of assembly") || et.includes("state assembly") || pos.includes("state house of assembly")) {
    return "State Constituency";
  }
  if (et.includes("councillor") || pos.includes("councillor") || input.geoType === "ward" || input.coverageLevel === "ward") {
    return "Ward";
  }
  if (input.isFct && (et.includes("area council") || input.geoType === "lga" || input.coverageLevel === "lga")) {
    return "FCT Area Council";
  }
  if (et.includes("local government") || input.geoType === "lga" || input.coverageLevel === "lga") {
    return "LGA";
  }
  if (et.includes("governorship") || input.geoType === "state" || input.coverageLevel === "state") {
    return "State";
  }
  if (input.geoType === "region" || input.coverageLevel === "regional") {
    return "Geopolitical Zone";
  }
  if (input.geoType === "polling_unit" || input.coverageLevel === "polling_unit") {
    return "Polling Unit";
  }
  return "National";
}

type RawCovItem = { geoType: string; geoId: string };

async function resolveCoverageMetadata(
  database: D1Database,
  electionType: string,
  coverageLevel: string,
  items: RawCovItem[],
  contestMeta?: { position?: string | null; constituency?: string | null },
  options?: { edgeCache?: boolean },
): Promise<{
  expectedPollingUnits: number;
  jurisdictionLabel: string;
  scopeLabel: string;
  defaultLocation: PublicDefaultLocation;
}> {
  if (items.length === 0 || coverageLevel === "national") {
    const dir = await loadRegionDirectory(database, options);
    const scopeLabel = resolveScopeLabel({
      electionType,
      position: contestMeta?.position,
      constituency: contestMeta?.constituency,
      coverageLevel: "national",
      geoType: null,
      isFct: false,
    });
    return {
      expectedPollingUnits: dir.total,
      jurisdictionLabel: "Nigeria (36 States & FCT)",
      scopeLabel,
      defaultLocation: { level: "national", label: "Nigeria" },
    };
  }

  const geoType = items[0]!.geoType;
  const ids = items.filter((i) => i.geoType === geoType).map((i) => i.geoId);
  const placeholders = ids.map(() => "?").join(",");

  if (geoType === "ward") {
    const rows = await database
      .prepare(
        `SELECT w.id AS wardId, w.name AS wardName, l.id AS lgaId, l.name AS lgaName,
                s.id AS stateId, s.name AS stateName, s.region_id AS regionId,
                (SELECT COUNT(*) FROM geo_polling_units pu WHERE pu.ward_id = w.id) AS puCount
         FROM geo_wards w
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         WHERE w.id IN (${placeholders})`,
      )
      .bind(...ids)
      .all<{
        wardId: string;
        wardName: string;
        lgaId: string;
        lgaName: string;
        stateId: string;
        stateName: string;
        regionId: string;
        puCount: number;
      }>();
    const list = rows.results ?? [];
    const expected = list.reduce((sum, r) => sum + Number(r.puCount), 0);
    const first = list[0];
    const fct = isFctState(first?.stateId, first?.stateName);
    const scopeLabel = resolveScopeLabel({
      electionType,
      position: contestMeta?.position,
      constituency: contestMeta?.constituency,
      coverageLevel,
      geoType: "ward",
      isFct: fct,
    });
    if (list.length === 1 && first) {
      const lgaSuffix = fct ? "Area Council" : "LGA";
      const stateSuffix = fct ? "FCT" : `${first.stateName} State`;
      return {
        expectedPollingUnits: expected,
        jurisdictionLabel: `${first.wardName} Ward, ${first.lgaName} ${lgaSuffix}, ${stateSuffix}`,
        scopeLabel,
        defaultLocation: {
          level: "ward",
          regionId: first.regionId,
          stateId: first.stateId,
          lgaId: first.lgaId,
          wardId: first.wardId,
          label: `${first.wardName} Ward`,
        },
      };
    }
    const uniqueLgas = [...new Set(list.map((r) => r.lgaId))];
    if (uniqueLgas.length === 1 && first) {
      return {
        expectedPollingUnits: expected,
        jurisdictionLabel: `${list.length} Wards in ${first.lgaName} ${fct ? "Area Council" : "LGA"}`,
        scopeLabel,
        defaultLocation: {
          level: "lga",
          regionId: first.regionId,
          stateId: first.stateId,
          lgaId: first.lgaId,
          label: `${first.lgaName} ${fct ? "Area Council" : "LGA"}`,
        },
      };
    }
    return {
      expectedPollingUnits: expected,
      jurisdictionLabel: `${list.length} Wards`,
      scopeLabel,
      defaultLocation: { level: "national", label: "Nigeria" },
    };
  }

  if (geoType === "lga") {
    const rows = await database
      .prepare(
        `SELECT l.id AS lgaId, l.name AS lgaName, s.id AS stateId, s.name AS stateName, s.region_id AS regionId,
                (SELECT COUNT(*) FROM geo_polling_units pu JOIN geo_wards w ON w.id = pu.ward_id WHERE w.lga_id = l.id) AS puCount
         FROM geo_lgas l
         JOIN geo_states s ON s.id = l.state_id
         WHERE l.id IN (${placeholders})`,
      )
      .bind(...ids)
      .all<{
        lgaId: string;
        lgaName: string;
        stateId: string;
        stateName: string;
        regionId: string;
        puCount: number;
      }>();
    const list = rows.results ?? [];
    const expected = list.reduce((sum, r) => sum + Number(r.puCount), 0);
    const first = list[0];
    const fct = isFctState(first?.stateId, first?.stateName);
    const scopeLabel = resolveScopeLabel({
      electionType,
      position: contestMeta?.position,
      constituency: contestMeta?.constituency,
      coverageLevel,
      geoType: "lga",
      isFct: fct,
    });
    if (list.length === 1 && first) {
      const lgaSuffix = fct ? "Area Council" : "LGA";
      const stateSuffix = fct ? "FCT" : `${first.stateName} State`;
      return {
        expectedPollingUnits: expected,
        jurisdictionLabel: contestMeta?.constituency
          ? `${contestMeta.constituency} (${first.lgaName} ${lgaSuffix}, ${stateSuffix})`
          : `${first.lgaName} ${lgaSuffix}, ${stateSuffix}`,
        scopeLabel,
        defaultLocation: {
          level: "lga",
          regionId: first.regionId,
          stateId: first.stateId,
          lgaId: first.lgaId,
          label: `${first.lgaName} ${lgaSuffix}`,
        },
      };
    }
    const uniqueStates = [...new Set(list.map((r) => r.stateId))];
    if (uniqueStates.length === 1 && first) {
      const names = list.map((r) => r.lgaName).join(", ");
      const stateSuffix = fct ? "FCT" : `${first.stateName} State`;
      return {
        expectedPollingUnits: expected,
        jurisdictionLabel: contestMeta?.constituency
          ? `${contestMeta.constituency} (${names}, ${stateSuffix})`
          : `${names}, ${stateSuffix}`,
        scopeLabel,
        defaultLocation: {
          level: "state",
          regionId: first.regionId,
          stateId: first.stateId,
          label: contestMeta?.constituency ?? stateSuffix,
        },
      };
    }
    return {
      expectedPollingUnits: expected,
      jurisdictionLabel: contestMeta?.constituency ?? `${list.length} LGAs`,
      scopeLabel,
      defaultLocation: { level: "national", label: "Nigeria" },
    };
  }

  if (geoType === "state") {
    const allStates = await loadAllStatesDirectory(database, options);
    const byId = new Map(allStates.rows.map((r) => [r.id, r]));
    const matched = ids.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => Boolean(r));
    const expected = matched.reduce((sum, r) => sum + r.expectedPollingUnits, 0);
    const first = matched[0];
    const fct = isFctState(first?.id, first?.name);
    const scopeLabel = resolveScopeLabel({
      electionType,
      position: contestMeta?.position,
      constituency: contestMeta?.constituency,
      coverageLevel,
      geoType: "state",
      isFct: fct,
    });
    if (matched.length === 1 && first) {
      const label = fct ? "FCT" : `${first.name} State`;
      return {
        expectedPollingUnits: expected,
        jurisdictionLabel: label,
        scopeLabel,
        defaultLocation: {
          level: "state",
          regionId: first.regionId,
          stateId: first.id,
          label,
        },
      };
    }
    return {
      expectedPollingUnits: expected,
      jurisdictionLabel: matched.map((m) => m.name).join(", ") || `${ids.length} States`,
      scopeLabel,
      defaultLocation: { level: "national", label: "Nigeria" },
    };
  }

  if (geoType === "region") {
    const dir = await loadRegionDirectory(database, options);
    const expected = dir.rows
      .filter((r) => ids.includes(r.regionId))
      .reduce((sum, r) => sum + r.expectedPollingUnits, 0);
    const scopeLabel = resolveScopeLabel({
      electionType,
      position: contestMeta?.position,
      constituency: contestMeta?.constituency,
      coverageLevel,
      geoType: "region",
      isFct: false,
    });
    if (ids.length === 1) {
      const rId = ids[0]!;
      const label = REGION_LABELS[rId] ?? rId;
      return {
        expectedPollingUnits: expected,
        jurisdictionLabel: `${label} Zone`,
        scopeLabel,
        defaultLocation: { level: "region", regionId: rId, label },
      };
    }
    return {
      expectedPollingUnits: expected,
      jurisdictionLabel: ids.map((r) => REGION_LABELS[r] ?? r).join(", "),
      scopeLabel,
      defaultLocation: { level: "national", label: "Nigeria" },
    };
  }

  // polling_unit
  return {
    expectedPollingUnits: ids.length,
    jurisdictionLabel: `${ids.length} Polling Unit${ids.length === 1 ? "" : "s"}`,
    scopeLabel: "Polling Unit",
    defaultLocation:
      ids.length === 1
        ? { level: "polling_unit", pollingUnitId: ids[0]!, label: "Polling Unit" }
        : { level: "national", label: "Nigeria" },
  };
}

async function enrichPublishedElections(
  database: D1Database,
  rows: Array<{
    id: string;
    name: string;
    electionType: string;
    electionDate: string;
    year: number;
    coverageLevel: string;
    description: string | null;
    publishedContestCount: number;
    latestPublishedAt: string;
    latestUpdatedAt: string;
  }>,
  options?: { edgeCache?: boolean },
): Promise<PublicPublishedElection[]> {
  if (rows.length === 0) return [];
  const electionIds = rows.map((r) => r.id);
  const elPlaceholders = electionIds.map(() => "?").join(",");

  const [contestStatsRes, partyStatsRes, electionCovRes, contestCovRes] = await Promise.all([
    database
      .prepare(
        `SELECT
           p.election_id AS electionId,
           p.contest_id AS contestId,
           c.name AS contestName,
           c.position AS position,
           c.constituency AS constituency,
           c.scope_level AS scopeLevel,
           c.sort_order AS sortOrder,
           p.include_public_evidence AS includePublicEvidence,
           COUNT(DISTINCT CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.polling_unit_id END) AS publishedPus,
           COALESCE(SUM(CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.total_valid_votes ELSE 0 END), 0) AS totalValidVotes,
           COALESCE(SUM(CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.total_votes_cast ELSE 0 END), 0) AS totalVotesCast
         FROM result_publications p
         JOIN election_contests c ON c.id = p.contest_id
         LEFT JOIN result_submissions rs
           ON rs.election_id = p.election_id
          AND rs.contest_id = p.contest_id
          AND rs.status IN ('SUBMITTED', 'CORRECTED')
         WHERE p.status = 'PUBLISHED' AND p.election_id IN (${elPlaceholders})
         GROUP BY p.election_id, p.contest_id
         ORDER BY c.sort_order ASC, c.name COLLATE NOCASE ASC`,
      )
      .bind(...electionIds)
      .all<{
        electionId: string;
        contestId: string;
        contestName: string;
        position: string;
        constituency: string | null;
        scopeLevel: string;
        sortOrder: number;
        includePublicEvidence: number;
        publishedPus: number;
        totalValidVotes: number;
        totalVotesCast: number;
      }>(),
    database
      .prepare(
        `SELECT
           rs.election_id AS electionId,
           rs.contest_id AS contestId,
           pp.id AS partyId,
           pp.acronym AS partyAcronym,
           pp.name AS partyName,
           COALESCE(SUM(rpv.votes), 0) AS votes
         FROM result_publications p
         JOIN result_submissions rs
           ON rs.election_id = p.election_id
          AND rs.contest_id = p.contest_id
          AND rs.status IN ('SUBMITTED', 'CORRECTED')
         JOIN result_party_votes rpv ON rpv.submission_id = rs.id
         JOIN political_parties pp ON pp.id = rpv.party_id
         WHERE p.status = 'PUBLISHED' AND p.election_id IN (${elPlaceholders})
         GROUP BY rs.election_id, rs.contest_id, pp.id
         ORDER BY votes DESC, pp.acronym COLLATE NOCASE ASC`,
      )
      .bind(...electionIds)
      .all<{
        electionId: string;
        contestId: string;
        partyId: string;
        partyAcronym: string;
        partyName: string;
        votes: number;
      }>(),
    database
      .prepare(
        `SELECT election_id AS electionId, geo_type AS geoType, geo_id AS geoId
         FROM election_coverage_items
         WHERE election_id IN (${elPlaceholders})`,
      )
      .bind(...electionIds)
      .all<{ electionId: string; geoType: string; geoId: string }>(),
    database
      .prepare(
        `SELECT c.election_id AS electionId, ci.contest_id AS contestId, ci.geo_type AS geoType, ci.geo_id AS geoId
         FROM contest_coverage_items ci
         JOIN election_contests c ON c.id = ci.contest_id
         WHERE c.election_id IN (${elPlaceholders})`,
      )
      .bind(...electionIds)
      .all<{ electionId: string; contestId: string; geoType: string; geoId: string }>(),
  ]);

  const contestsByElection = new Map<string, typeof contestStatsRes.results>();
  for (const row of contestStatsRes.results ?? []) {
    const arr = contestsByElection.get(row.electionId) ?? [];
    arr.push(row);
    contestsByElection.set(row.electionId, arr);
  }

  const partiesByContest = new Map<string, typeof partyStatsRes.results>();
  for (const row of partyStatsRes.results ?? []) {
    const arr = partiesByContest.get(row.contestId) ?? [];
    arr.push(row);
    partiesByContest.set(row.contestId, arr);
  }

  const elCovMap = new Map<string, RawCovItem[]>();
  for (const row of electionCovRes.results ?? []) {
    const arr = elCovMap.get(row.electionId) ?? [];
    arr.push({ geoType: row.geoType, geoId: row.geoId });
    elCovMap.set(row.electionId, arr);
  }

  const ctCovMap = new Map<string, RawCovItem[]>();
  for (const row of contestCovRes.results ?? []) {
    const arr = ctCovMap.get(row.contestId) ?? [];
    arr.push({ geoType: row.geoType, geoId: row.geoId });
    ctCovMap.set(row.contestId, arr);
  }

  const enriched: PublicPublishedElection[] = [];
  for (const row of rows) {
    const contests = contestsByElection.get(row.id) ?? [];
    const primary = contests[0] ?? null;
    const elCov = elCovMap.get(row.id) ?? [];

    let totalPublishedPus = 0;
    let totalExpectedPus = 0;
    let totalValidVotes = 0;
    let totalVotesCast = 0;
    let hasPublicEvidence = false;
    let primaryMeta: Awaited<ReturnType<typeof resolveCoverageMetadata>> | null = null;
    const jurisdictionParts: string[] = [];

    for (const c of contests) {
      totalPublishedPus += Number(c.publishedPus);
      totalValidVotes += Number(c.totalValidVotes);
      totalVotesCast += Number(c.totalVotesCast);
      if (c.includePublicEvidence) hasPublicEvidence = true;
      const cCov = ctCovMap.get(c.contestId) ?? [];
      const effectiveCov = cCov.length > 0 ? cCov : elCov;
      const effectiveLevel = cCov.length > 0 ? cCov[0]!.geoType : row.coverageLevel;
      const meta = await resolveCoverageMetadata(
        database,
        row.electionType,
        effectiveLevel,
        effectiveCov,
        { position: c.position, constituency: c.constituency },
        options,
      );
      totalExpectedPus += meta.expectedPollingUnits;
      if (!primaryMeta) primaryMeta = meta;
      if (meta.jurisdictionLabel && !jurisdictionParts.includes(meta.jurisdictionLabel)) {
        jurisdictionParts.push(meta.jurisdictionLabel);
      }
    }

    if (!primaryMeta) {
      primaryMeta = await resolveCoverageMetadata(
        database,
        row.electionType,
        row.coverageLevel,
        elCov,
        undefined,
        options,
      );
      totalExpectedPus = primaryMeta.expectedPollingUnits;
    }

    // Leading party for single-contest elections (for multi-contest elections, each contest has its own race)
    let leadingParty: PublicElectionSummary["leadingParty"] = null;
    if (contests.length === 1 && primary) {
      const pRows = partiesByContest.get(primary.contestId) ?? [];
      const top = pRows[0];
      if (top && Number(top.votes) > 0) {
        const tied = pRows.filter((p) => Number(p.votes) === Number(top.votes));
        if (tied.length === 1) {
          const valid = Number(primary.totalValidVotes);
          leadingParty = {
            partyId: top.partyId,
            partyAcronym: top.partyAcronym,
            partyName: top.partyName,
            votes: Number(top.votes),
            percentage: valid > 0 ? Math.round((Number(top.votes) / valid) * 1000) / 10 : 0,
          };
        }
      }
    }

    const unpublished = Math.max(0, totalExpectedPus - totalPublishedPus);
    const coveragePercent =
      totalExpectedPus > 0
        ? Math.round((totalPublishedPus / totalExpectedPus) * 1000) / 10
        : 0;

    const jurisdictionLabel =
      contests.length > 1
        ? jurisdictionParts.slice(0, 2).join(" · ") +
          (jurisdictionParts.length > 2 ? ` +${jurisdictionParts.length - 2} more` : "")
        : primaryMeta.jurisdictionLabel;

    const electionCategory = resolveElectionCategory({
      electionType: row.electionType,
      electionName: row.name,
      coverageLevel: row.coverageLevel,
      positions: contests.map((c) => c.position),
    });

    enriched.push({
      ...mapElection(row),
      summary: {
        publishedPollingUnits: totalPublishedPus,
        expectedPollingUnits: totalExpectedPus,
        unpublishedPollingUnits: unpublished,
        coveragePercent,
        totalValidVotes,
        totalVotesCast,
        leadingParty,
        primaryContestId: primary?.contestId ?? null,
        primaryContestName: primary?.contestName ?? null,
        primaryPosition: primary?.position ?? null,
        primaryConstituency: primary?.constituency ?? null,
        electionCategory,
        jurisdictionLabel,
        scopeLabel: primaryMeta.scopeLabel,
        defaultLocation: primaryMeta.defaultLocation,
        isSynthetic: isSyntheticRecord(row.name, row.description),
        hasPublicEvidence,
      },
    });
  }

  return enriched;
}

async function loadPortalStats(database: D1Database): Promise<PublicPortalStats> {
  const row = await database
    .prepare(
      `SELECT
         COUNT(DISTINCT p.election_id) AS publishedElections,
         COUNT(DISTINCT p.contest_id) AS publishedContests,
         COUNT(DISTINCT CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.polling_unit_id END) AS distinctPublishedPollingUnits,
         COUNT(DISTINCT CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.id END) AS publishedSubmissions,
         COALESCE(SUM(CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.total_valid_votes ELSE 0 END), 0) AS totalValidVotes,
         MAX(p.published_at) AS latestPublishedAt
       FROM result_publications p
       LEFT JOIN result_submissions rs
         ON rs.election_id = p.election_id
        AND rs.contest_id = p.contest_id
        AND rs.status IN ('SUBMITTED', 'CORRECTED')
       WHERE p.status = 'PUBLISHED'`,
    )
    .first<{
      publishedElections: number;
      publishedContests: number;
      distinctPublishedPollingUnits: number;
      publishedSubmissions: number;
      totalValidVotes: number;
      latestPublishedAt: string | null;
    }>();
  return {
    publishedElections: Number(row?.publishedElections ?? 0),
    publishedContests: Number(row?.publishedContests ?? 0),
    distinctPublishedPollingUnits: Number(row?.distinctPublishedPollingUnits ?? 0),
    publishedSubmissions: Number(row?.publishedSubmissions ?? 0),
    totalValidVotes: Number(row?.totalValidVotes ?? 0),
    latestPublishedAt: row?.latestPublishedAt ?? null,
  };
}

export async function listPublicElections(
  database: D1Database,
  query: { search?: string; electionType?: string; page: number; pageSize: number },
  options?: { edgeCache?: boolean },
) {
  const [publishedRowsRes, portalStats] = await Promise.all([
    listPublishedElectionRows(database),
    loadPortalStats(database),
  ]);
  const all = publishedRowsRes.results ?? [];
  const needle = query.search?.trim().toLowerCase() ?? "";
  const filtered = all.filter((row) => {
    if (query.electionType && row.electionType !== query.electionType) return false;
    if (!needle) return true;
    return (
      row.name.toLowerCase().includes(needle) ||
      row.electionType.toLowerCase().includes(needle) ||
      row.electionDate.includes(needle)
    );
  });
  const offset = (query.page - 1) * query.pageSize;
  const pageRows = filtered.slice(offset, offset + query.pageSize);
  const items = await enrichPublishedElections(database, pageRows, options);
  const latest = items[0]?.latestUpdatedAt ?? new Date(0).toISOString();
  return {
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    items,
    portalStats,
    ...publicCacheMeta(latest),
  };
}

export async function getPublicElection(
  database: D1Database,
  electionId: string,
  options?: { edgeCache?: boolean },
) {
  const all = (await listPublishedElectionRows(database)).results ?? [];
  const row = all.find((item) => item.id === electionId);
  if (!row) {
    throw new AppError(404, "NOT_PUBLISHED", "This election has no active published results.");
  }
  const [enrichedList, contests] = await Promise.all([
    enrichPublishedElections(database, [row], options),
    listPublicContests(database, electionId, options),
  ]);
  return {
    election: enrichedList[0]!,
    contests: contests.items,
    ...publicCacheMeta(row.latestUpdatedAt),
  };
}

export async function listPublicContests(
  database: D1Database,
  electionId: string,
  options?: { edgeCache?: boolean },
) {
  const [rows, electionRow, elCovRows, ctCovRows] = await Promise.all([
    database
      .prepare(
        `SELECT c.id AS id,
                c.election_id AS electionId,
                c.name AS name,
                c.position AS position,
                c.constituency AS constituency,
                c.scope_level AS scopeLevel,
                p.id AS publicationId,
                p.published_at AS publishedAt,
                p.updated_at AS updatedAt,
                p.include_reporting_progress AS includeReportingProgress,
                p.include_public_evidence AS includePublicEvidence,
                p.version AS version,
                COUNT(DISTINCT CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.polling_unit_id END) AS publishedPus,
                COALESCE(SUM(CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.total_valid_votes ELSE 0 END), 0) AS totalValidVotes
         FROM result_publications p
         JOIN election_contests c ON c.id = p.contest_id
         LEFT JOIN result_submissions rs
           ON rs.election_id = p.election_id
          AND rs.contest_id = p.contest_id
          AND rs.status IN ('SUBMITTED', 'CORRECTED')
         WHERE p.status = 'PUBLISHED' AND p.election_id = ?
         GROUP BY p.id, c.id
         ORDER BY c.sort_order ASC, c.name COLLATE NOCASE ASC`,
      )
      .bind(electionId)
      .all<{
        id: string;
        electionId: string;
        name: string;
        position: string;
        constituency: string | null;
        scopeLevel: string;
        publicationId: string;
        publishedAt: string;
        updatedAt: string;
        includeReportingProgress: number;
        includePublicEvidence: number;
        version: number;
        publishedPus: number;
        totalValidVotes: number;
      }>(),
    database
      .prepare(`SELECT election_type AS electionType, coverage_level AS coverageLevel FROM elections WHERE id = ? LIMIT 1`)
      .bind(electionId)
      .first<{ electionType: string; coverageLevel: string }>(),
    database
      .prepare(`SELECT geo_type AS geoType, geo_id AS geoId FROM election_coverage_items WHERE election_id = ?`)
      .bind(electionId)
      .all<RawCovItem>(),
    database
      .prepare(
        `SELECT ci.contest_id AS contestId, ci.geo_type AS geoType, ci.geo_id AS geoId
         FROM contest_coverage_items ci
         JOIN election_contests c ON c.id = ci.contest_id
         WHERE c.election_id = ?`,
      )
      .bind(electionId)
      .all<{ contestId: string; geoType: string; geoId: string }>(),
  ]);

  const rawList = rows.results ?? [];
  if (rawList.length === 0) {
    throw new AppError(404, "NOT_PUBLISHED", "No published contests for this election.");
  }

  const elCov = elCovRows.results ?? [];
  const ctCovByContest = new Map<string, RawCovItem[]>();
  for (const r of ctCovRows.results ?? []) {
    const arr = ctCovByContest.get(r.contestId) ?? [];
    arr.push({ geoType: r.geoType, geoId: r.geoId });
    ctCovByContest.set(r.contestId, arr);
  }

  const items: PublicPublishedContest[] = [];
  for (const row of rawList) {
    const cCov = ctCovByContest.get(row.id) ?? [];
    const effectiveCov = cCov.length > 0 ? cCov : elCov;
    const effectiveLevel =
      cCov.length > 0 ? cCov[0]!.geoType : (electionRow?.coverageLevel ?? "national");
    const meta = await resolveCoverageMetadata(
      database,
      electionRow?.electionType ?? "Presidential Election",
      effectiveLevel,
      effectiveCov,
      { position: row.position, constituency: row.constituency },
      options,
    );
    items.push({
      id: row.id,
      electionId: row.electionId,
      name: row.name,
      position: row.position,
      constituency: row.constituency,
      scopeLevel: row.scopeLevel as ContestScopeLevel,
      publicationId: row.publicationId,
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
      includeReportingProgress: Boolean(row.includeReportingProgress),
      includePublicEvidence: Boolean(row.includePublicEvidence),
      version: row.version,
      publishedPollingUnits: Number(row.publishedPus),
      expectedPollingUnits: meta.expectedPollingUnits,
      totalValidVotes: Number(row.totalValidVotes),
      defaultLocation: meta.defaultLocation,
      jurisdictionLabel: meta.jurisdictionLabel,
      scopeLabel: meta.scopeLabel,
    });
  }

  const latest = items.reduce(
    (max, item) => (item.updatedAt > max ? item.updatedAt : max),
    items[0]!.updatedAt,
  );
  return { items, ...publicCacheMeta(latest) };
}

async function requirePublishedContest(
  database: D1Database,
  electionId: string,
  contestId: string,
  options?: { edgeCache?: boolean },
) {
  const publication = await getActivePublication(database, electionId, contestId);
  if (!publication) {
    throw new AppError(404, "NOT_PUBLISHED", "This contest is not publicly published.");
  }
  const electionBundle = await getPublicElection(database, electionId, options);
  const contest = electionBundle.contests.find((item) => item.id === contestId);
  if (!contest) {
    throw new AppError(404, "NOT_PUBLISHED", "This contest is not publicly published.");
  }
  return { publication, election: electionBundle.election, contest };
}

function locationFilters(location: LocationQuery) {
  const where: string[] = [];
  const binds: unknown[] = [];
  if (location.level === "polling_unit" && location.pollingUnitId) {
    where.push("pu.id = ?");
    binds.push(location.pollingUnitId);
  } else if (location.level === "ward" && location.wardId) {
    where.push("w.id = ?");
    binds.push(location.wardId);
  } else if (location.level === "lga" && location.lgaId) {
    where.push("l.id = ?");
    binds.push(location.lgaId);
  } else if (location.level === "state" && location.stateId) {
    where.push("s.id = ?");
    binds.push(location.stateId);
  } else if (location.level === "region" && location.regionId) {
    where.push("s.region_id = ?");
    binds.push(location.regionId);
  }
  return { where, binds };
}

async function resolveLocationLabel(
  database: D1Database,
  location: LocationQuery,
): Promise<{
  id: string | null;
  name: string;
  code: string | null;
  breadcrumbs: PublicAggregateResult["location"]["breadcrumbs"];
}> {
  const breadcrumbs: PublicAggregateResult["location"]["breadcrumbs"] = [
    { level: "national", id: null, name: "Nigeria" },
  ];
  if (location.level === "national") {
    return { id: null, name: "Nigeria", code: null, breadcrumbs };
  }

  if (location.regionId) {
    breadcrumbs.push({
      level: "region",
      id: location.regionId,
      name: REGION_LABELS[location.regionId] ?? location.regionId,
    });
  }
  if (location.stateId) {
    const state = await database
      .prepare("SELECT id, name, code, region_id AS regionId FROM geo_states WHERE id = ?")
      .bind(location.stateId)
      .first<{ id: string; name: string; code: string; regionId: string }>();
    if (!state) throw new AppError(404, "NOT_FOUND", "State not found.");
    if (!location.regionId) {
      breadcrumbs.push({
        level: "region",
        id: state.regionId,
        name: REGION_LABELS[state.regionId] ?? state.regionId,
      });
    }
    breadcrumbs.push({ level: "state", id: state.id, name: state.name });
    if (location.level === "state") {
      return { id: state.id, name: state.name, code: state.code, breadcrumbs };
    }
  }
  if (location.lgaId) {
    const lga = await database
      .prepare(
        `SELECT l.id, l.name, l.code, l.state_id AS stateId, s.name AS stateName, s.code AS stateCode, s.region_id AS regionId
         FROM geo_lgas l JOIN geo_states s ON s.id = l.state_id WHERE l.id = ?`,
      )
      .bind(location.lgaId)
      .first<{
        id: string;
        name: string;
        code: string;
        stateId: string;
        stateName: string;
        stateCode: string;
        regionId: string;
      }>();
    if (!lga) throw new AppError(404, "NOT_FOUND", "LGA not found.");
    if (breadcrumbs.length === 1) {
      breadcrumbs.push({
        level: "region",
        id: lga.regionId,
        name: REGION_LABELS[lga.regionId] ?? lga.regionId,
      });
      breadcrumbs.push({ level: "state", id: lga.stateId, name: lga.stateName });
    }
    breadcrumbs.push({ level: "lga", id: lga.id, name: lga.name });
    if (location.level === "lga") {
      return { id: lga.id, name: lga.name, code: lga.code, breadcrumbs };
    }
  }
  if (location.wardId) {
    const ward = await database
      .prepare(
        `SELECT w.id, w.name, w.code, w.lga_id AS lgaId, l.name AS lgaName, l.state_id AS stateId,
                s.name AS stateName, s.region_id AS regionId
         FROM geo_wards w
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         WHERE w.id = ?`,
      )
      .bind(location.wardId)
      .first<{
        id: string;
        name: string;
        code: string;
        lgaId: string;
        lgaName: string;
        stateId: string;
        stateName: string;
        regionId: string;
      }>();
    if (!ward) throw new AppError(404, "NOT_FOUND", "Ward not found.");
    if (breadcrumbs.length === 1) {
      breadcrumbs.push({
        level: "region",
        id: ward.regionId,
        name: REGION_LABELS[ward.regionId] ?? ward.regionId,
      });
      breadcrumbs.push({ level: "state", id: ward.stateId, name: ward.stateName });
      breadcrumbs.push({ level: "lga", id: ward.lgaId, name: ward.lgaName });
    }
    breadcrumbs.push({ level: "ward", id: ward.id, name: ward.name });
    if (location.level === "ward") {
      return { id: ward.id, name: ward.name, code: ward.code, breadcrumbs };
    }
  }
  if (location.pollingUnitId) {
    const unit = await database
      .prepare(
        `SELECT pu.id, pu.name, pu.code, pu.ward_id AS wardId, w.name AS wardName,
                w.lga_id AS lgaId, l.name AS lgaName, l.state_id AS stateId, s.name AS stateName,
                s.region_id AS regionId
         FROM geo_polling_units pu
         JOIN geo_wards w ON w.id = pu.ward_id
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         WHERE pu.id = ?`,
      )
      .bind(location.pollingUnitId)
      .first<{
        id: string;
        name: string;
        code: string;
        wardId: string;
        wardName: string;
        lgaId: string;
        lgaName: string;
        stateId: string;
        stateName: string;
        regionId: string;
      }>();
    if (!unit) throw new AppError(404, "NOT_FOUND", "Polling unit not found.");
    if (breadcrumbs.length === 1) {
      breadcrumbs.push({
        level: "region",
        id: unit.regionId,
        name: REGION_LABELS[unit.regionId] ?? unit.regionId,
      });
      breadcrumbs.push({ level: "state", id: unit.stateId, name: unit.stateName });
      breadcrumbs.push({ level: "lga", id: unit.lgaId, name: unit.lgaName });
      breadcrumbs.push({ level: "ward", id: unit.wardId, name: unit.wardName });
    }
    breadcrumbs.push({ level: "polling_unit", id: unit.id, name: unit.name });
    return { id: unit.id, name: unit.name, code: unit.code, breadcrumbs };
  }

  if (location.level === "region" && location.regionId) {
    return {
      id: location.regionId,
      name: REGION_LABELS[location.regionId] ?? location.regionId,
      code: null,
      breadcrumbs,
    };
  }

  throw new AppError(400, "INVALID_LOCATION", "Incomplete geographical location.");
}

async function aggregatePartyVotes(
  database: D1Database,
  electionId: string,
  contestId: string,
  location: LocationQuery,
): Promise<{ parties: PublicPartyResult[]; stats: PublicVoterStatistics }> {
  const { where, binds } = locationFilters(location);
  const geoWhere = where.length ? `AND ${where.join(" AND ")}` : "";
  const partyRows = await database
    .prepare(
      `SELECT pp.id AS partyId, pp.name AS partyName, pp.acronym AS partyAcronym,
              COALESCE(SUM(rpv.votes), 0) AS votes,
              CASE WHEN pp.logo_object_key IS NOT NULL THEN 1 ELSE 0 END AS hasLogo
       FROM result_submissions rs
       JOIN result_party_votes rpv ON rpv.submission_id = rs.id
       JOIN political_parties pp ON pp.id = rpv.party_id
       JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE rs.election_id = ? AND rs.contest_id = ?
         AND rs.status IN ('SUBMITTED', 'CORRECTED')
         ${geoWhere}
       GROUP BY pp.id
       ORDER BY votes DESC, pp.acronym COLLATE NOCASE ASC`,
    )
    .bind(electionId, contestId, ...binds)
    .all<{
      partyId: string;
      partyName: string;
      partyAcronym: string;
      votes: number;
      hasLogo: number;
    }>();

  const statsRow = await database
    .prepare(
      `SELECT COALESCE(SUM(rs.registered_voters), 0) AS registeredVoters,
              COALESCE(SUM(rs.accredited_voters), 0) AS accreditedVoters,
              COALESCE(SUM(rs.ballot_papers_issued), 0) AS ballotPapersIssued,
              COALESCE(SUM(rs.unused_ballot_papers), 0) AS unusedBallotPapers,
              COALESCE(SUM(rs.spoilt_ballot_papers), 0) AS spoiltBallotPapers,
              COALESCE(SUM(rs.rejected_ballots), 0) AS rejectedBallots,
              COALESCE(SUM(rs.total_valid_votes), 0) AS totalValidVotes,
              COALESCE(SUM(rs.total_votes_cast), 0) AS totalVotesCast
       FROM result_submissions rs
       JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE rs.election_id = ? AND rs.contest_id = ?
         AND rs.status IN ('SUBMITTED', 'CORRECTED')
         ${geoWhere}`,
    )
    .bind(electionId, contestId, ...binds)
    .first<{
      registeredVoters: number;
      accreditedVoters: number;
      ballotPapersIssued: number;
      unusedBallotPapers: number;
      spoiltBallotPapers: number;
      rejectedBallots: number;
      totalValidVotes: number;
      totalVotesCast: number;
    }>();

  const totalValid = Number(statsRow?.totalValidVotes ?? 0);
  const parties: PublicPartyResult[] = (partyRows.results ?? []).map((row) => {
    const votes = Number(row.votes);
    return {
      partyId: row.partyId,
      partyName: row.partyName,
      partyAcronym: row.partyAcronym,
      votes,
      percentage: totalValid > 0 ? Math.round((votes / totalValid) * 1000) / 10 : 0,
      logoDownloadPath: row.hasLogo ? `/api/v1/public/parties/${row.partyId}/logo` : null,
    };
  });

  return {
    parties,
    stats: {
      registeredVoters: Number(statsRow?.registeredVoters ?? 0),
      accreditedVoters: Number(statsRow?.accreditedVoters ?? 0),
      ballotPapersIssued: Number(statsRow?.ballotPapersIssued ?? 0),
      unusedBallotPapers: Number(statsRow?.unusedBallotPapers ?? 0),
      spoiltBallotPapers: Number(statsRow?.spoiltBallotPapers ?? 0),
      rejectedBallots: Number(statsRow?.rejectedBallots ?? 0),
      totalValidVotes: totalValid,
      totalVotesCast: Number(statsRow?.totalVotesCast ?? 0),
    },
  };
}

async function publishedCountsByGroup(
  database: D1Database,
  electionId: string,
  contestId: string,
  groupColumn: "s.region_id" | "s.id" | "l.id" | "w.id",
  filter?: { sql: string; binds: unknown[] },
): Promise<Map<string, number>> {
  const filterSql = filter?.sql ? ` AND ${filter.sql}` : "";
  const listed = await database
    .prepare(
      `SELECT ${groupColumn} AS id, COUNT(DISTINCT rs.polling_unit_id) AS publishedPollingUnits
       FROM result_submissions rs
       JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE rs.election_id = ? AND rs.contest_id = ?
         AND rs.status IN ('SUBMITTED', 'CORRECTED')${filterSql}
       GROUP BY ${groupColumn}`,
    )
    .bind(electionId, contestId, ...(filter?.binds ?? []))
    .all<{ id: string; publishedPollingUnits: number }>();
  return new Map(
    (listed.results ?? []).map((row) => [row.id, Number(row.publishedPollingUnits)]),
  );
}

async function listChildren(
  database: D1Database,
  electionId: string,
  contestId: string,
  location: LocationQuery,
  directory?: RegionDirectory | null,
  coverage?: CoverageConstraint,
  options?: { edgeCache?: boolean },
): Promise<{ children: PublicGeoChild[]; expectedFromChildren: number | null }> {
  if (location.level === "polling_unit") {
    return { children: [], expectedFromChildren: 1 };
  }

  const limited = Boolean(coverage?.sql);

  if (location.level === "national" && directory) {
    const published = await publishedCountsByGroup(database, electionId, contestId, "s.region_id");
    return {
      children: buildNationalChildren(directory, published),
      expectedFromChildren: directory.total,
    };
  }

  if (location.level === "national") {
    const covKey = `nat:${coverage?.sql ?? ""}:${(coverage?.binds ?? []).join(",")}`;
    const [geoDir, published] = await Promise.all([
      cachedLimitedGeo(covKey, options?.edgeCache, async () => {
        const geoRows = await database
          .prepare(
            `SELECT s.region_id AS id, COUNT(pu.id) AS expectedPollingUnits
             FROM geo_polling_units pu
             JOIN geo_wards w ON w.id = pu.ward_id
             JOIN geo_lgas l ON l.id = w.lga_id
             JOIN geo_states s ON s.id = l.state_id
             WHERE 1 = 1${coverage?.sql ?? ""}
             GROUP BY s.region_id
             ORDER BY s.region_id`,
          )
          .bind(...(coverage?.binds ?? []))
          .all<{ id: string; expectedPollingUnits: number }>();
        const rows = (geoRows.results ?? [])
          .filter((row) => (KNOWN_REGIONS as readonly string[]).includes(row.id))
          .map((row) => ({
            id: row.id,
            name: REGION_LABELS[row.id] ?? row.id,
            code: null as string | null,
            expectedPollingUnits: Number(row.expectedPollingUnits),
          }));
        return { rows, total: rows.reduce((sum, c) => sum + c.expectedPollingUnits, 0) };
      }),
      publishedCountsByGroup(database, electionId, contestId, "s.region_id"),
    ]);
    const children = geoDir.rows.map((row) => ({
      level: "region" as const,
      id: row.id,
      name: row.name,
      code: null,
      publishedPollingUnits: published.get(row.id) ?? 0,
      expectedPollingUnits: row.expectedPollingUnits,
    }));
    return {
      children,
      expectedFromChildren: geoDir.total,
    };
  }

  if (location.level === "region" && location.regionId) {
    const [geoDir, published] = await Promise.all([
      limited
        ? cachedLimitedGeo(
            `reg:${location.regionId}:${coverage?.sql ?? ""}:${(coverage?.binds ?? []).join(",")}`,
            options?.edgeCache,
            () =>
              database
                .prepare(
                  `SELECT s.id AS id, s.name AS name, s.code AS code,
                          COUNT(pu.id) AS expectedPollingUnits
                   FROM geo_states s
                   JOIN geo_lgas l ON l.state_id = s.id
                   JOIN geo_wards w ON w.lga_id = l.id
                   JOIN geo_polling_units pu ON pu.ward_id = w.id
                   WHERE s.region_id = ?${coverage?.sql ?? ""}
                   GROUP BY s.id
                   ORDER BY s.name COLLATE NOCASE`,
                )
                .bind(location.regionId, ...(coverage?.binds ?? []))
                .all<{ id: string; name: string; code: string; expectedPollingUnits: number }>()
                .then((r) => {
                  const rows = (r.results ?? []).map((row) => ({
                    id: row.id,
                    name: row.name,
                    code: row.code,
                    expectedPollingUnits: Number(row.expectedPollingUnits),
                  }));
                  return { rows, total: rows.reduce((s, row) => s + row.expectedPollingUnits, 0) };
                }),
          )
        : loadStateDirectory(database, location.regionId, options),
      publishedCountsByGroup(database, electionId, contestId, "s.id", {
        sql: "s.region_id = ?",
        binds: [location.regionId],
      }),
    ]);
    return {
      children: geoDir.rows.map((row) => ({
        level: "state" as const,
        id: row.id,
        name: row.name,
        code: row.code,
        publishedPollingUnits: published.get(row.id) ?? 0,
        expectedPollingUnits: row.expectedPollingUnits,
      })),
      expectedFromChildren: geoDir.total,
    };
  }

  if (location.level === "state" && location.stateId) {
    const [geoDir, published] = await Promise.all([
      limited
        ? cachedLimitedGeo(
            `st:${location.stateId}:${coverage?.sql ?? ""}:${(coverage?.binds ?? []).join(",")}`,
            options?.edgeCache,
            () =>
              database
                .prepare(
                  `SELECT l.id AS id, l.name AS name, l.code AS code,
                          COUNT(pu.id) AS expectedPollingUnits
                   FROM geo_lgas l
                   JOIN geo_wards w ON w.lga_id = l.id
                   JOIN geo_polling_units pu ON pu.ward_id = w.id
                   JOIN geo_states s ON s.id = l.state_id
                   WHERE l.state_id = ?${coverage?.sql ?? ""}
                   GROUP BY l.id
                   ORDER BY l.name COLLATE NOCASE`,
                )
                .bind(location.stateId, ...(coverage?.binds ?? []))
                .all<{ id: string; name: string; code: string; expectedPollingUnits: number }>()
                .then((r) => {
                  const rows = (r.results ?? []).map((row) => ({
                    id: row.id,
                    name: row.name,
                    code: row.code,
                    expectedPollingUnits: Number(row.expectedPollingUnits),
                  }));
                  return { rows, total: rows.reduce((s, row) => s + row.expectedPollingUnits, 0) };
                }),
          )
        : loadLgaDirectory(database, location.stateId, options),
      publishedCountsByGroup(database, electionId, contestId, "l.id", {
        sql: "l.state_id = ?",
        binds: [location.stateId],
      }),
    ]);
    const fct = isFctState(location.stateId, null);
    return {
      children: geoDir.rows.map((row) => ({
        level: "lga" as const,
        id: row.id,
        name: row.name,
        code: row.code,
        publishedPollingUnits: published.get(row.id) ?? 0,
        expectedPollingUnits: row.expectedPollingUnits,
        isFct: fct,
      })),
      expectedFromChildren: geoDir.total,
    };
  }

  if (location.level === "lga" && location.lgaId) {
    const [geoDir, published] = await Promise.all([
      limited
        ? database
            .prepare(
              `SELECT w.id AS id, w.name AS name, w.code AS code,
                      COUNT(pu.id) AS expectedPollingUnits
               FROM geo_wards w
               JOIN geo_polling_units pu ON pu.ward_id = w.id
               JOIN geo_lgas l ON l.id = w.lga_id
               JOIN geo_states s ON s.id = l.state_id
               WHERE w.lga_id = ?${coverage?.sql ?? ""}
               GROUP BY w.id
               ORDER BY w.name COLLATE NOCASE`,
            )
            .bind(location.lgaId, ...(coverage?.binds ?? []))
            .all<{ id: string; name: string; code: string; expectedPollingUnits: number }>()
            .then((r) => {
              const rows = (r.results ?? []).map((row) => ({
                id: row.id,
                name: row.name,
                code: row.code,
                expectedPollingUnits: Number(row.expectedPollingUnits),
              }));
              return { rows, total: rows.reduce((s, row) => s + row.expectedPollingUnits, 0) };
            })
        : loadWardDirectory(database, location.lgaId, options),
      publishedCountsByGroup(database, electionId, contestId, "w.id", {
        sql: "w.lga_id = ?",
        binds: [location.lgaId],
      }),
    ]);
    return {
      children: geoDir.rows.map((row) => ({
        level: "ward" as const,
        id: row.id,
        name: row.name,
        code: row.code,
        publishedPollingUnits: published.get(row.id) ?? 0,
        expectedPollingUnits: row.expectedPollingUnits,
      })),
      expectedFromChildren: geoDir.total,
    };
  }

  if (location.level === "ward" && location.wardId) {
    // Only list polling units that have published (active) results — never invent zeros.
    const rows = await database
      .prepare(
        `SELECT pu.id AS id, pu.name AS name, pu.code AS code
         FROM result_submissions rs
         JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
         WHERE rs.election_id = ? AND rs.contest_id = ?
           AND rs.status IN ('SUBMITTED', 'CORRECTED')
           AND pu.ward_id = ?
         ORDER BY pu.name COLLATE NOCASE
         LIMIT 500`,
      )
      .bind(electionId, contestId, location.wardId)
      .all<{ id: string; name: string; code: string }>();
    return {
      children: (rows.results ?? []).map((row) => ({
        level: "polling_unit" as const,
        id: row.id,
        name: row.name,
        code: row.code,
        publishedPollingUnits: 1,
        expectedPollingUnits: 1,
      })),
      expectedFromChildren: null,
    };
  }

  return { children: [], expectedFromChildren: null };
}

export async function getPublicAggregate(
  database: D1Database,
  electionId: string,
  contestId: string,
  location: LocationQuery,
  options?: { edgeCache?: boolean },
): Promise<PublicAggregateResult & { cacheControl: string }> {
  const { publication, election, contest } = await requirePublishedContest(
    database,
    electionId,
    contestId,
    options,
  );

  // Unpublished locations must not appear as zero-vote results at PU level.
  if (location.level === "polling_unit") {
    if (!location.pollingUnitId) {
      throw new AppError(400, "INVALID_LOCATION", "pollingUnitId is required.");
    }
    const exists = await countActiveSubmissions(database, electionId, contestId, {
      pollingUnitId: location.pollingUnitId,
    });
    if (!exists) {
      throw new AppError(
        404,
        "NOT_PUBLISHED",
        "No published result exists for this polling unit.",
      );
    }
  }

  const [label, { parties, stats }, coverage, publishedCount] = await Promise.all([
    resolveLocationLabel(database, location),
    aggregatePartyVotes(database, electionId, contestId, location),
    loadCoverageConstraint(database, electionId, contestId),
    countActiveSubmissions(database, electionId, contestId, {
      regionId: location.regionId,
      stateId: location.stateId,
      lgaId: location.lgaId,
      wardId: location.wardId,
      pollingUnitId: location.pollingUnitId,
    }),
  ]);

  const usesNationalDirectory = location.level === "national" && coverage.sql === "";
  const [nationalDirectory, allStatesDir, publishedByState] = usesNationalDirectory
    ? await Promise.all([
        loadRegionDirectory(database, { edgeCache: options?.edgeCache }),
        loadAllStatesDirectory(database, { edgeCache: options?.edgeCache }),
        publishedCountsByGroup(database, electionId, contestId, "s.id"),
      ])
    : [null, null, null];

  const stateChildren: PublicGeoChild[] | undefined = allStatesDir
    ? allStatesDir.rows.map((row) => ({
        level: "state" as const,
        id: row.id,
        name: row.name,
        code: row.code,
        publishedPollingUnits: publishedByState?.get(row.id) ?? 0,
        expectedPollingUnits: row.expectedPollingUnits,
        regionId: row.regionId,
        isFct: isFctState(row.id, row.name),
      }))
    : undefined;

  const { children, expectedFromChildren } = await listChildren(
    database,
    electionId,
    contestId,
    location,
    nationalDirectory,
    coverage,
    options,
  );

  // Reuse expected count from children rollup whenever available (avoids scanning geo tables twice).
  let scopedExpected: number;
  if (expectedFromChildren !== null) {
    scopedExpected = expectedFromChildren;
  } else if (location.level === "polling_unit") {
    scopedExpected = 1;
  } else if (location.level === "ward" && location.wardId) {
    if (coverage.sql) {
      const row = await database
        .prepare(
          `SELECT COUNT(*) AS c
           FROM geo_polling_units pu
           JOIN geo_wards w ON w.id = pu.ward_id
           JOIN geo_lgas l ON l.id = w.lga_id
           JOIN geo_states s ON s.id = l.state_id
           WHERE pu.ward_id = ?${coverage.sql}`,
        )
        .bind(location.wardId, ...coverage.binds)
        .first<{ c: number }>();
      scopedExpected = Number(row?.c ?? publishedCount);
    } else {
      const row = await database
        .prepare("SELECT COUNT(*) AS c FROM geo_polling_units WHERE ward_id = ?")
        .bind(location.wardId)
        .first<{ c: number }>();
      scopedExpected = Number(row?.c ?? publishedCount);
    }
  } else {
    scopedExpected = (await expectedPollingUnitsForElection(database, electionId, contestId)).expected;
  }

  let pollingUnitResult: PublicAggregateResult["pollingUnitResult"] = null;
  if (location.level === "polling_unit" && location.pollingUnitId) {
    const row = await database
      .prepare(
        `SELECT rs.id AS submissionId, rs.submission_reference AS submissionReference,
                rs.updated_at AS publishedAt,
                pu.name AS pollingUnitName, pu.code AS pollingUnitCode,
                w.name AS wardName, l.name AS lgaName, s.name AS stateName
         FROM result_submissions rs
         JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
         JOIN geo_wards w ON w.id = pu.ward_id
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         WHERE rs.election_id = ? AND rs.contest_id = ? AND rs.polling_unit_id = ?
           AND rs.status IN ('SUBMITTED', 'CORRECTED')
         LIMIT 1`,
      )
      .bind(electionId, contestId, location.pollingUnitId)
      .first<{
        submissionId: string;
        submissionReference: string;
        publishedAt: string;
        pollingUnitName: string;
        pollingUnitCode: string;
        wardName: string;
        lgaName: string;
        stateName: string;
      }>();
    if (row) {
      pollingUnitResult = {
        submissionId: row.submissionId,
        submissionReference: row.submissionReference,
        publishedAt: row.publishedAt,
        stateName: row.stateName,
        lgaName: row.lgaName,
        wardName: row.wardName,
        pollingUnitName: row.pollingUnitName,
        pollingUnitCode: row.pollingUnitCode,
      };
    }
  }

  const unpublished = Math.max(0, scopedExpected - publishedCount);
  const coveragePercent =
    scopedExpected > 0 ? Math.round((publishedCount / scopedExpected) * 1000) / 10 : 0;

  let leadingParty: PublicPartyResult | null = null;
  if (parties.length > 0) {
    const top = parties[0]!;
    const tied = parties.filter((party) => party.votes === top.votes);
    if (tied.length === 1 && top.votes > 0) leadingParty = top;
  }

  return {
    election,
    contest,
    location: {
      level: location.level,
      id: label.id,
      name: label.name,
      code: label.code,
      breadcrumbs: label.breadcrumbs,
    },
    publicationStatus: "PUBLISHED",
    partyResults: parties,
    voterStatistics: stats,
    coverage: publication.includeReportingProgress
      ? {
          expectedPollingUnits: scopedExpected,
          publishedPollingUnits: publishedCount,
          unpublishedPollingUnits: unpublished,
          coveragePercent,
          reportingProgressPublic: true,
          note:
            "Unpublished polling units are not shown as zero-vote results. Coverage uses election geography, not the national directory by default.",
        }
      : null,
    children,
    ...(stateChildren ? { stateChildren } : {}),
    pollingUnitResult,
    leadingParty,
    ...publicCacheMeta(publication.updatedAt),
  };
}

export async function listPublicEvidence(
  database: D1Database,
  electionId: string,
  contestId: string,
  pollingUnitId: string,
): Promise<{ items: PublicEvidenceItem[]; cacheControl: string; updatedAt: string }> {
  const { publication } = await requirePublishedContest(database, electionId, contestId);
  if (!publication.includePublicEvidence) {
    return {
      items: [],
      updatedAt: publication.updatedAt,
      cacheControl: publicCacheMeta(publication.updatedAt).cacheControl,
    };
  }
  const submitted = await countActiveSubmissions(database, electionId, contestId, {
    pollingUnitId,
  });
  if (!submitted) {
    throw new AppError(404, "NOT_PUBLISHED", "No published result for this polling unit.");
  }
  const rows = await database
    .prepare(
      `SELECT se.id AS id, se.original_filename AS originalFilename, se.mime_type AS mimeType,
              se.file_size_bytes AS fileSizeBytes, se.verified_at AS verifiedAt
       FROM submission_evidence se
       JOIN result_submissions rs ON rs.id = se.submission_id
       WHERE rs.election_id = ? AND rs.contest_id = ? AND rs.polling_unit_id = ?
         AND rs.status IN ('SUBMITTED', 'CORRECTED')
         AND se.evidence_type = 'EC8A_IMAGE'
         AND se.upload_status = 'VERIFIED'
         AND se.verification_status = 'PASSED'`,
    )
    .bind(electionId, contestId, pollingUnitId)
    .all<{
      id: string;
      originalFilename: string;
      mimeType: string | null;
      fileSizeBytes: number | null;
      verifiedAt: string | null;
    }>();

  return {
    items: (rows.results ?? []).map((row) => ({
      id: row.id,
      evidenceType: "EC8A_IMAGE" as const,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      fileSizeBytes: row.fileSizeBytes,
      verifiedAt: row.verifiedAt,
      downloadPath: `/api/v1/public/evidence/${row.id}/download`,
    })),
    updatedAt: publication.updatedAt,
    cacheControl: publicCacheMeta(publication.updatedAt).cacheControl,
  };
}

export async function authorizePublicEvidenceDownload(env: Env, evidenceId: string) {
  const row = await env.DB.prepare(
    `SELECT se.id AS id, se.storage_key AS storageKey, se.mime_type AS mimeType,
            se.file_size_bytes AS fileSizeBytes, se.checksum_sha256 AS checksumSha256,
            se.evidence_type AS evidenceType, se.upload_status AS uploadStatus,
            se.verification_status AS verificationStatus,
            rs.election_id AS electionId, rs.contest_id AS contestId
     FROM submission_evidence se
     JOIN result_submissions rs ON rs.id = se.submission_id
     WHERE se.id = ?
       AND rs.status IN ('SUBMITTED', 'CORRECTED')`,
  )
    .bind(evidenceId)
    .first<{
      id: string;
      storageKey: string;
      mimeType: string | null;
      fileSizeBytes: number | null;
      checksumSha256: string | null;
      evidenceType: string;
      uploadStatus: string;
      verificationStatus: string;
      electionId: string;
      contestId: string;
    }>();

  if (!row) throw new AppError(404, "NOT_FOUND", "Evidence not found.");
  if (row.evidenceType !== "EC8A_IMAGE") {
    throw new AppError(403, "FORBIDDEN", "This evidence type is not available publicly.");
  }
  if (row.uploadStatus !== "VERIFIED" || row.verificationStatus !== "PASSED") {
    throw new AppError(403, "FORBIDDEN", "Evidence is not verified for public release.");
  }

  const publication = await getActivePublication(env.DB, row.electionId, row.contestId);
  if (!publication || !publication.includePublicEvidence) {
    throw new AppError(403, "FORBIDDEN", "Public evidence release is not enabled for this publication.");
  }

  const { presignGetObject, readR2S3Config } = await import("../evidence/presign");
  const config = readR2S3Config(env);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  if (config) {
    const signed = await presignGetObject(config, {
      key: row.storageKey,
      expiresSeconds: 300,
    });
    return {
      evidenceId: row.id,
      contentType: row.mimeType ?? "application/octet-stream",
      byteSize: row.fileSizeBytes ?? 0,
      checksumSha256: row.checksumSha256,
      downloadPath: `/api/v1/public/evidence/${row.id}/download`,
      downloadUrl: signed.url,
      expiresAt,
      storageKey: row.storageKey,
      bindingDownloadSimulation: false,
    };
  }

  return {
    evidenceId: row.id,
    contentType: row.mimeType ?? "application/octet-stream",
    byteSize: row.fileSizeBytes ?? 0,
    checksumSha256: row.checksumSha256,
    downloadPath: `/api/v1/public/evidence/${row.id}/download`,
    downloadUrl: null as string | null,
    expiresAt,
    storageKey: row.storageKey,
    bindingDownloadSimulation: true,
  };
}

export async function publicSearch(
  database: D1Database,
  query: { q?: string; page: number; pageSize: number },
): Promise<PublicSearchResult & { cacheControl: string; updatedAt: string }> {
  const needle = query.q?.trim() ?? "";
  const electionsList = await listPublicElections(database, {
    search: needle || undefined,
    page: 1,
    pageSize: 100,
  });

  const like = `%${needle}%`;
  const contestRows = needle
    ? await database
        .prepare(
          `SELECT c.id AS id, c.election_id AS electionId, c.name AS name, c.position AS position,
                  c.constituency AS constituency, p.id AS publicationId, p.published_at AS publishedAt,
                  p.updated_at AS updatedAt, p.include_reporting_progress AS includeReportingProgress,
                  p.include_public_evidence AS includePublicEvidence, p.version AS version,
                  e.name AS electionName
           FROM result_publications p
           JOIN election_contests c ON c.id = p.contest_id
           JOIN elections e ON e.id = p.election_id
           WHERE p.status = 'PUBLISHED'
             AND (c.name LIKE ? OR c.position LIKE ? OR COALESCE(c.constituency, '') LIKE ? OR e.name LIKE ?)
           ORDER BY p.updated_at DESC
           LIMIT 50`,
        )
        .bind(like, like, like, like)
        .all<{
          id: string;
          electionId: string;
          name: string;
          position: string;
          constituency: string | null;
          publicationId: string;
          publishedAt: string;
          updatedAt: string;
          includeReportingProgress: number;
          includePublicEvidence: number;
          version: number;
          electionName: string;
        }>()
    : { results: [] as Array<never> };

  // Strictly search geography that has actual published submissions in active published contests
  // (never leak unpublished polling units or cross-join states outside an election's coverage).
  const geography =
    needle.length >= 2
      ? await database
          .prepare(
            `SELECT * FROM (
               SELECT DISTINCT 'state' AS level, s.id AS id, s.name AS name, s.code AS code,
                      p.election_id AS electionId, p.contest_id AS contestId,
                      e.name AS electionName, c.name AS contestName,
                      NULL AS parentLabel
               FROM result_submissions rs
               JOIN result_publications p
                 ON p.election_id = rs.election_id AND p.contest_id = rs.contest_id AND p.status = 'PUBLISHED'
               JOIN elections e ON e.id = p.election_id
               JOIN election_contests c ON c.id = p.contest_id
               JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
               JOIN geo_wards w ON w.id = pu.ward_id
               JOIN geo_lgas l ON l.id = w.lga_id
               JOIN geo_states s ON s.id = l.state_id
               WHERE rs.status IN ('SUBMITTED', 'CORRECTED')
                 AND (s.name LIKE ? OR s.code LIKE ?)
               UNION ALL
               SELECT DISTINCT 'lga' AS level, l.id AS id, l.name AS name, l.code AS code,
                      p.election_id AS electionId, p.contest_id AS contestId,
                      e.name AS electionName, c.name AS contestName,
                      CASE WHEN s.id = 'st-37' THEN 'FCT' ELSE s.name || ' State' END AS parentLabel
               FROM result_submissions rs
               JOIN result_publications p
                 ON p.election_id = rs.election_id AND p.contest_id = rs.contest_id AND p.status = 'PUBLISHED'
               JOIN elections e ON e.id = p.election_id
               JOIN election_contests c ON c.id = p.contest_id
               JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
               JOIN geo_wards w ON w.id = pu.ward_id
               JOIN geo_lgas l ON l.id = w.lga_id
               JOIN geo_states s ON s.id = l.state_id
               WHERE rs.status IN ('SUBMITTED', 'CORRECTED')
                 AND (l.name LIKE ? OR l.code LIKE ?)
               UNION ALL
               SELECT DISTINCT 'ward' AS level, w.id AS id, w.name AS name, w.code AS code,
                      p.election_id AS electionId, p.contest_id AS contestId,
                      e.name AS electionName, c.name AS contestName,
                      l.name || CASE WHEN s.id = 'st-37' THEN ' Area Council, FCT' ELSE ' LGA, ' || s.name END AS parentLabel
               FROM result_submissions rs
               JOIN result_publications p
                 ON p.election_id = rs.election_id AND p.contest_id = rs.contest_id AND p.status = 'PUBLISHED'
               JOIN elections e ON e.id = p.election_id
               JOIN election_contests c ON c.id = p.contest_id
               JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
               JOIN geo_wards w ON w.id = pu.ward_id
               JOIN geo_lgas l ON l.id = w.lga_id
               JOIN geo_states s ON s.id = l.state_id
               WHERE rs.status IN ('SUBMITTED', 'CORRECTED')
                 AND (w.name LIKE ? OR w.code LIKE ?)
               UNION ALL
               SELECT DISTINCT 'polling_unit' AS level, pu.id AS id, pu.name AS name, pu.code AS code,
                      p.election_id AS electionId, p.contest_id AS contestId,
                      e.name AS electionName, c.name AS contestName,
                      w.name || ' Ward, ' || l.name || CASE WHEN s.id = 'st-37' THEN ' Area Council, FCT' ELSE ' LGA, ' || s.name END AS parentLabel
               FROM result_submissions rs
               JOIN result_publications p
                 ON p.election_id = rs.election_id AND p.contest_id = rs.contest_id AND p.status = 'PUBLISHED'
               JOIN elections e ON e.id = p.election_id
               JOIN election_contests c ON c.id = p.contest_id
               JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
               JOIN geo_wards w ON w.id = pu.ward_id
               JOIN geo_lgas l ON l.id = w.lga_id
               JOIN geo_states s ON s.id = l.state_id
               WHERE rs.status IN ('SUBMITTED', 'CORRECTED')
                 AND (pu.name LIKE ? OR pu.code LIKE ? OR pu.id LIKE ?)
             )
             LIMIT 60`,
          )
          .bind(like, like, like, like, like, like, like, like, like)
          .all<{
            level: "state" | "lga" | "ward" | "polling_unit";
            id: string;
            name: string;
            code: string | null;
            electionId: string;
            contestId: string;
            electionName: string;
            contestName: string;
            parentLabel: string | null;
          }>()
      : { results: [] as Array<never> };

  const contests = (contestRows.results ?? []).map((row) => ({
    id: row.id,
    electionId: row.electionId,
    name: row.name,
    position: row.position,
    constituency: row.constituency,
    publicationId: row.publicationId,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    includeReportingProgress: Boolean(row.includeReportingProgress),
    includePublicEvidence: Boolean(row.includePublicEvidence),
    version: row.version,
    electionName: row.electionName,
  }));

  const offset = (query.page - 1) * query.pageSize;
  const electionsPage = electionsList.items.slice(offset, offset + query.pageSize);

  return {
    total: electionsList.total + contests.length + (geography.results?.length ?? 0),
    page: query.page,
    pageSize: query.pageSize,
    elections: electionsPage,
    contests,
    geography: (geography.results ?? []).map((row) => ({
      level: row.level,
      id: row.id,
      name: row.name,
      code: row.code,
      electionId: row.electionId,
      contestId: row.contestId,
      electionName: row.electionName,
      contestName: row.contestName,
      parentLabel: row.parentLabel,
    })),
    updatedAt: electionsList.updatedAt,
    cacheControl: electionsList.cacheControl,
  };
}
