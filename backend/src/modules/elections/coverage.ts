import { eq, inArray } from "drizzle-orm";
import type { CoverageGeoType, CoverageItemDto, CoverageLevel } from "@election/api-contracts";
import { createDb } from "../../db/client";
import { geoLgas, geoPollingUnits, geoStates, geoWards } from "../../db/schema";
import { AppError } from "../../shared/errors";

export const KNOWN_REGIONS = [
  "north-central",
  "north-east",
  "north-west",
  "south-east",
  "south-south",
  "south-west",
] as const;

export type KnownRegion = (typeof KNOWN_REGIONS)[number];

export type ResolvedCoverage = {
  level: CoverageLevel;
  items: CoverageItemDto[];
  /** Expanded state ids covered by this election (empty = national / unrestricted). */
  stateIds: Set<string>;
  lgaIds: Set<string>;
  wardIds: Set<string>;
  pollingUnitIds: Set<string>;
  regionIds: Set<string>;
  /** True when coverage is national (all geography in scope). */
  isNational: boolean;
};

function isKnownRegion(value: string): value is KnownRegion {
  return (KNOWN_REGIONS as readonly string[]).includes(value);
}

function assertNoDuplicates(items: CoverageItemDto[]): void {
  const seen = new Set<string>();
  for (const item of items) {
    const key = `${item.geoType}:${item.geoId}`;
    if (seen.has(key)) {
      throw new AppError(400, "INVALID_COVERAGE", `Duplicate coverage entry: ${key}`);
    }
    seen.add(key);
  }
}

function assertOnlyLevel(items: CoverageItemDto[], expected: CoverageGeoType): void {
  for (const item of items) {
    if (item.geoType !== expected) {
      throw new AppError(
        400,
        "INVALID_COVERAGE",
        `Coverage level requires only ${expected} items; found ${item.geoType}.`,
      );
    }
  }
}

export async function validateAndResolveElectionCoverage(
  database: D1Database,
  level: CoverageLevel,
  items: CoverageItemDto[],
): Promise<ResolvedCoverage> {
  assertNoDuplicates(items);
  const db = createDb(database);

  if (level === "national") {
    if (items.length > 0) {
      throw new AppError(
        400,
        "INVALID_COVERAGE",
        "National coverage must not include geography items.",
      );
    }
    return {
      level,
      items: [],
      stateIds: new Set(),
      lgaIds: new Set(),
      wardIds: new Set(),
      pollingUnitIds: new Set(),
      regionIds: new Set(),
      isNational: true,
    };
  }

  if (items.length === 0) {
    throw new AppError(400, "INVALID_COVERAGE", `Select at least one ${level} for coverage.`);
  }

  if (level === "regional") {
    assertOnlyLevel(items, "region");
    const regionIds = new Set<string>();
    for (const item of items) {
      if (!isKnownRegion(item.geoId)) {
        throw new AppError(400, "INVALID_COVERAGE", `Unknown region: ${item.geoId}`);
      }
      regionIds.add(item.geoId);
    }
    const states = await db
      .select({ id: geoStates.id, regionId: geoStates.regionId })
      .from(geoStates)
      .where(inArray(geoStates.regionId, [...regionIds]));
    if (states.length === 0) {
      throw new AppError(400, "INVALID_COVERAGE", "Selected regions do not resolve to any states.");
    }
    for (const regionId of regionIds) {
      if (!states.some((s) => s.regionId === regionId)) {
        throw new AppError(
          400,
          "INVALID_COVERAGE",
          `Region ${regionId} does not resolve to any states.`,
        );
      }
    }
    return {
      level,
      items,
      stateIds: new Set(states.map((s) => s.id)),
      lgaIds: new Set(),
      wardIds: new Set(),
      pollingUnitIds: new Set(),
      regionIds,
      isNational: false,
    };
  }

  if (level === "state") {
    assertOnlyLevel(items, "state");
    const ids = items.map((i) => i.geoId);
    const states = await db.select({ id: geoStates.id }).from(geoStates).where(inArray(geoStates.id, ids));
    if (states.length !== ids.length) {
      throw new AppError(400, "INVALID_COVERAGE", "One or more state ids are invalid.");
    }
    return {
      level,
      items,
      stateIds: new Set(ids),
      lgaIds: new Set(),
      wardIds: new Set(),
      pollingUnitIds: new Set(),
      regionIds: new Set(),
      isNational: false,
    };
  }

  if (level === "lga") {
    assertOnlyLevel(items, "lga");
    const ids = items.map((i) => i.geoId);
    const lgas = await db
      .select({ id: geoLgas.id, stateId: geoLgas.stateId })
      .from(geoLgas)
      .where(inArray(geoLgas.id, ids));
    if (lgas.length !== ids.length) {
      throw new AppError(400, "INVALID_COVERAGE", "One or more LGA ids are invalid.");
    }
    return {
      level,
      items,
      stateIds: new Set(lgas.map((l) => l.stateId)),
      lgaIds: new Set(ids),
      wardIds: new Set(),
      pollingUnitIds: new Set(),
      regionIds: new Set(),
      isNational: false,
    };
  }

  if (level === "ward") {
    assertOnlyLevel(items, "ward");
    const ids = items.map((i) => i.geoId);
    const wards = await db
      .select({ id: geoWards.id, lgaId: geoWards.lgaId })
      .from(geoWards)
      .where(inArray(geoWards.id, ids));
    if (wards.length !== ids.length) {
      throw new AppError(400, "INVALID_COVERAGE", "One or more ward ids are invalid.");
    }
    const lgaIds = [...new Set(wards.map((w) => w.lgaId))];
    const lgas = await db
      .select({ id: geoLgas.id, stateId: geoLgas.stateId })
      .from(geoLgas)
      .where(inArray(geoLgas.id, lgaIds));
    if (lgas.length !== lgaIds.length) {
      throw new AppError(
        400,
        "INVALID_COVERAGE",
        "One or more wards reference an LGA that does not exist in the hierarchy.",
      );
    }
    return {
      level,
      items,
      stateIds: new Set(lgas.map((l) => l.stateId)),
      lgaIds: new Set(lgaIds),
      wardIds: new Set(ids),
      pollingUnitIds: new Set(),
      regionIds: new Set(),
      isNational: false,
    };
  }

  // polling_unit
  assertOnlyLevel(items, "polling_unit");
  const ids = items.map((i) => i.geoId);
  const pus = await db
    .select({ id: geoPollingUnits.id, wardId: geoPollingUnits.wardId })
    .from(geoPollingUnits)
    .where(inArray(geoPollingUnits.id, ids));
  if (pus.length !== ids.length) {
    throw new AppError(400, "INVALID_COVERAGE", "One or more polling unit ids are invalid.");
  }
  const wardIds = [...new Set(pus.map((p) => p.wardId))];
  const wards = await db
    .select({ id: geoWards.id, lgaId: geoWards.lgaId })
    .from(geoWards)
    .where(inArray(geoWards.id, wardIds));
  if (wards.length !== wardIds.length) {
    throw new AppError(
      400,
      "INVALID_COVERAGE",
      "One or more polling units reference a ward that does not exist in the hierarchy.",
    );
  }
  const lgaIds = [...new Set(wards.map((w) => w.lgaId))];
  const lgas = await db
    .select({ id: geoLgas.id, stateId: geoLgas.stateId })
    .from(geoLgas)
    .where(inArray(geoLgas.id, lgaIds));
  if (lgas.length !== lgaIds.length) {
    throw new AppError(
      400,
      "INVALID_COVERAGE",
      "One or more polling units resolve to an LGA that does not exist in the hierarchy.",
    );
  }
  return {
    level,
    items,
    stateIds: new Set(lgas.map((l) => l.stateId)),
    lgaIds: new Set(lgaIds),
    wardIds: new Set(wardIds),
    pollingUnitIds: new Set(ids),
    regionIds: new Set(),
    isNational: false,
  };
}

export async function assertContestCoverageWithinElection(
  database: D1Database,
  election: ResolvedCoverage,
  contestItems: CoverageItemDto[],
): Promise<ResolvedCoverage> {
  assertNoDuplicates(contestItems);
  if (contestItems.length === 0) {
    return {
      level: election.level,
      items: [],
      stateIds: new Set(),
      lgaIds: new Set(),
      wardIds: new Set(),
      pollingUnitIds: new Set(),
      regionIds: new Set(),
      isNational: false,
    };
  }

  // Infer contest geo level from first item type (all must match).
  const geoType = contestItems[0]!.geoType;
  for (const item of contestItems) {
    if (item.geoType !== geoType) {
      throw new AppError(
        400,
        "INVALID_COVERAGE",
        "Contest coverage items must share a single geography type.",
      );
    }
  }

  const resolved = await validateAndResolveElectionCoverage(
    database,
    geoType === "region" ? "regional" : geoType,
    contestItems,
  );

  if (election.isNational) {
    return resolved;
  }

  // Subset checks against parent election resolved sets.
  if (geoType === "region") {
    for (const id of resolved.regionIds) {
      if (!election.regionIds.has(id) && election.level === "regional") {
        throw new AppError(
          400,
          "INVALID_COVERAGE",
          `Contest region ${id} is outside the election coverage.`,
        );
      }
    }
    // Regional contest under state election: every resolved state must be in election states
    for (const stateId of resolved.stateIds) {
      if (election.stateIds.size > 0 && !election.stateIds.has(stateId)) {
        throw new AppError(
          400,
          "INVALID_COVERAGE",
          `Contest region resolves to state ${stateId} outside election coverage.`,
        );
      }
    }
  }

  if (geoType === "state") {
    for (const stateId of resolved.stateIds) {
      if (!electionContainsState(election, stateId)) {
        throw new AppError(
          400,
          "INVALID_COVERAGE",
          `Contest state ${stateId} is outside the election coverage.`,
        );
      }
    }
  }

  if (geoType === "lga") {
    for (const lgaId of resolved.lgaIds) {
      if (!electionContainsLga(election, lgaId, resolved.stateIds)) {
        throw new AppError(
          400,
          "INVALID_COVERAGE",
          `Contest LGA ${lgaId} is outside the election coverage.`,
        );
      }
    }
  }

  if (geoType === "ward") {
    for (const wardId of resolved.wardIds) {
      if (!electionContainsWard(election, wardId, resolved.lgaIds, resolved.stateIds)) {
        throw new AppError(
          400,
          "INVALID_COVERAGE",
          `Contest ward ${wardId} is outside the election coverage.`,
        );
      }
    }
  }

  if (geoType === "polling_unit") {
    for (const puId of resolved.pollingUnitIds) {
      if (
        !electionContainsPu(
          election,
          puId,
          resolved.wardIds,
          resolved.lgaIds,
          resolved.stateIds,
        )
      ) {
        throw new AppError(
          400,
          "INVALID_COVERAGE",
          `Contest polling unit ${puId} is outside the election coverage.`,
        );
      }
    }
  }

  return resolved;
}

function electionContainsState(election: ResolvedCoverage, stateId: string): boolean {
  if (election.isNational) return true;
  if (election.stateIds.size > 0) return election.stateIds.has(stateId);
  // LGA/ward/pu-level election: state must be among ancestor states
  return election.stateIds.has(stateId);
}

function electionContainsLga(
  election: ResolvedCoverage,
  lgaId: string,
  contestStateIds: Set<string>,
): boolean {
  if (election.isNational) return true;
  if (election.lgaIds.size > 0) return election.lgaIds.has(lgaId);
  // Parent is state or regional: LGA's state must be in election states
  for (const stateId of contestStateIds) {
    if (!election.stateIds.has(stateId)) return false;
  }
  return election.stateIds.size > 0;
}

function electionContainsWard(
  election: ResolvedCoverage,
  wardId: string,
  contestLgaIds: Set<string>,
  contestStateIds: Set<string>,
): boolean {
  if (election.isNational) return true;
  if (election.wardIds.size > 0) return election.wardIds.has(wardId);
  if (election.lgaIds.size > 0) {
    for (const lgaId of contestLgaIds) {
      if (!election.lgaIds.has(lgaId)) return false;
    }
    return true;
  }
  return electionContainsLga(election, [...contestLgaIds][0] ?? "", contestStateIds);
}

function electionContainsPu(
  election: ResolvedCoverage,
  puId: string,
  contestWardIds: Set<string>,
  contestLgaIds: Set<string>,
  contestStateIds: Set<string>,
): boolean {
  if (election.isNational) return true;
  if (election.pollingUnitIds.size > 0) return election.pollingUnitIds.has(puId);
  if (election.wardIds.size > 0) {
    for (const wardId of contestWardIds) {
      if (!election.wardIds.has(wardId)) return false;
    }
    return true;
  }
  return electionContainsWard(
    election,
    [...contestWardIds][0] ?? "",
    contestLgaIds,
    contestStateIds,
  );
}

export async function loadResolvedElectionCoverage(
  database: D1Database,
  level: CoverageLevel,
  items: CoverageItemDto[],
): Promise<ResolvedCoverage> {
  return validateAndResolveElectionCoverage(database, level, items);
}

/**
 * True when a polling unit (with ancestry) sits inside resolved coverage.
 * Empty contest coverage inherits the election coverage set (no extra narrowing).
 */
export function coverageContainsPollingUnit(
  coverage: ResolvedCoverage,
  ancestry: { stateId: string; lgaId: string; wardId: string; pollingUnitId: string },
): boolean {
  if (coverage.isNational) return true;
  if (coverage.pollingUnitIds.size > 0) {
    return coverage.pollingUnitIds.has(ancestry.pollingUnitId);
  }
  if (coverage.wardIds.size > 0) {
    return coverage.wardIds.has(ancestry.wardId);
  }
  if (coverage.lgaIds.size > 0) {
    return coverage.lgaIds.has(ancestry.lgaId);
  }
  if (coverage.stateIds.size > 0) {
    return coverage.stateIds.has(ancestry.stateId);
  }
  if (coverage.regionIds.size > 0) {
    return coverage.stateIds.has(ancestry.stateId);
  }
  return false;
}

/** Used when re-validating stored coverage without re-accepting invalid mixes. */
export async function loadStatesByIds(database: D1Database, stateIds: string[]) {
  if (stateIds.length === 0) return [];
  return createDb(database)
    .select()
    .from(geoStates)
    .where(inArray(geoStates.id, stateIds));
}

export async function getStateById(database: D1Database, stateId: string) {
  const rows = await createDb(database)
    .select()
    .from(geoStates)
    .where(eq(geoStates.id, stateId))
    .limit(1);
  return rows[0] ?? null;
}
