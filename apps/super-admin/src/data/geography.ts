/** Shared Nigerian geopolitical hierarchy for Super Admin UI fixtures. */

export type RegionId =
  | "north-central"
  | "north-east"
  | "north-west"
  | "south-east"
  | "south-south"
  | "south-west";

export type CoverageLevel = "national" | "regional" | "state" | "lga" | "ward" | "polling_unit";

export type ElectionCoverage = {
  level: CoverageLevel;
  regionIds: RegionId[];
  stateIds: string[];
  lgaIds: string[];
  wardIds: string[];
  pollingUnitIds: string[];
};

export type GeoFilterValue = {
  regionId: string;
  stateId: string;
  lgaId: string;
  wardId: string;
  pollingUnitId: string;
};

export const emptyGeoFilter: GeoFilterValue = {
  regionId: "",
  stateId: "",
  lgaId: "",
  wardId: "",
  pollingUnitId: "",
};

export const regions: Array<{ id: RegionId; name: string }> = [
  { id: "north-central", name: "North Central" },
  { id: "north-east", name: "North East" },
  { id: "north-west", name: "North West" },
  { id: "south-east", name: "South East" },
  { id: "south-south", name: "South South" },
  { id: "south-west", name: "South West" },
];

export type GeoState = {
  id: string;
  name: string;
  code: string;
  regionId: RegionId;
  lgaCount: number;
  userCount: number;
};

export type GeoLga = {
  id: string;
  stateId: string;
  name: string;
  code: string;
  wardCount: number;
  userCount: number;
};

export type GeoWard = {
  id: string;
  lgaId: string;
  name: string;
  code: string;
  pollingUnitCount: number;
  userCount: number;
};

export type GeoPollingUnit = {
  id: string;
  wardId: string;
  name: string;
  code: string;
  userCount: number;
  submissionCount: number;
};

export const states: GeoState[] = [
  { id: "st-fct", name: "FCT", code: "FCT", regionId: "north-central", lgaCount: 1, userCount: 4 },
  { id: "st-nig", name: "Niger", code: "NIG", regionId: "north-central", lgaCount: 1, userCount: 3 },
  { id: "st-bau", name: "Bauchi", code: "BAU", regionId: "north-east", lgaCount: 3, userCount: 18 },
  { id: "st-bor", name: "Borno", code: "BOR", regionId: "north-east", lgaCount: 1, userCount: 5 },
  { id: "st-kan", name: "Kano", code: "KAN", regionId: "north-west", lgaCount: 2, userCount: 12 },
  { id: "st-kad", name: "Kaduna", code: "KAD", regionId: "north-west", lgaCount: 1, userCount: 4 },
  { id: "st-enu", name: "Enugu", code: "ENU", regionId: "south-east", lgaCount: 1, userCount: 3 },
  { id: "st-riv", name: "Rivers", code: "RIV", regionId: "south-south", lgaCount: 1, userCount: 4 },
  { id: "st-lag", name: "Lagos", code: "LAG", regionId: "south-west", lgaCount: 2, userCount: 9 },
  { id: "st-oyo", name: "Oyo", code: "OYO", regionId: "south-west", lgaCount: 1, userCount: 3 },
];

export const lgas: GeoLga[] = [
  { id: "lga-amc", stateId: "st-fct", name: "Municipal", code: "AMC", wardCount: 1, userCount: 2 },
  { id: "lga-min", stateId: "st-nig", name: "Minna", code: "MIN", wardCount: 1, userCount: 2 },
  { id: "lga-kat", stateId: "st-bau", name: "Katagum", code: "KAT", wardCount: 3, userCount: 8 },
  { id: "lga-gan", stateId: "st-bau", name: "Ganjuwa", code: "GAN", wardCount: 2, userCount: 5 },
  { id: "lga-dar", stateId: "st-bau", name: "Darazo", code: "DAR", wardCount: 2, userCount: 5 },
  { id: "lga-zak", stateId: "st-bau", name: "Zaki", code: "ZAK", wardCount: 1, userCount: 2 },
  { id: "lga-mmc", stateId: "st-bor", name: "Maiduguri", code: "MMC", wardCount: 1, userCount: 3 },
  { id: "lga-nas", stateId: "st-kan", name: "Nassarawa", code: "NAS", wardCount: 2, userCount: 6 },
  { id: "lga-fal", stateId: "st-kan", name: "Fagge", code: "FAL", wardCount: 2, userCount: 6 },
  { id: "lga-kdn", stateId: "st-kad", name: "Kaduna North", code: "KDN", wardCount: 1, userCount: 2 },
  { id: "lga-ens", stateId: "st-enu", name: "Enugu South", code: "ENS", wardCount: 1, userCount: 2 },
  { id: "lga-phc", stateId: "st-riv", name: "Port Harcourt", code: "PHC", wardCount: 1, userCount: 2 },
  { id: "lga-ike", stateId: "st-lag", name: "Ikeja", code: "IKE", wardCount: 2, userCount: 5 },
  { id: "lga-eti", stateId: "st-lag", name: "Eti-Osa", code: "ETI", wardCount: 2, userCount: 4 },
  { id: "lga-iba", stateId: "st-oyo", name: "Ibadan North", code: "IBA", wardCount: 1, userCount: 2 },
];

export const wards: GeoWard[] = [
  { id: "wrd-04", lgaId: "lga-kat", name: "Ward 04", code: "W04", pollingUnitCount: 4, userCount: 4 },
  { id: "wrd-01", lgaId: "lga-kat", name: "Ward 01", code: "W01", pollingUnitCount: 3, userCount: 2 },
  { id: "wrd-02", lgaId: "lga-kat", name: "Ward 02", code: "W02", pollingUnitCount: 3, userCount: 2 },
  { id: "wrd-g1", lgaId: "lga-gan", name: "Ward 01", code: "W01", pollingUnitCount: 2, userCount: 2 },
  { id: "wrd-g2", lgaId: "lga-gan", name: "Ward 02", code: "W02", pollingUnitCount: 2, userCount: 1 },
  { id: "wrd-z1", lgaId: "lga-zak", name: "Ward 01", code: "W01", pollingUnitCount: 2, userCount: 1 },
  { id: "wrd-amc", lgaId: "lga-amc", name: "Ward 01", code: "W01", pollingUnitCount: 1, userCount: 1 },
  { id: "wrd-ike1", lgaId: "lga-ike", name: "Ward 01", code: "W01", pollingUnitCount: 1, userCount: 1 },
];

export const pollingUnits: GeoPollingUnit[] = [
  { id: "pu-001", wardId: "wrd-04", name: "PU 001", code: "PU001", userCount: 1, submissionCount: 1 },
  { id: "pu-002", wardId: "wrd-04", name: "PU 002", code: "PU002", userCount: 1, submissionCount: 1 },
  { id: "pu-003", wardId: "wrd-04", name: "PU 003", code: "PU003", userCount: 1, submissionCount: 1 },
  { id: "pu-004", wardId: "wrd-04", name: "PU 004", code: "PU004", userCount: 1, submissionCount: 0 },
  { id: "pu-101", wardId: "wrd-01", name: "PU 101", code: "PU101", userCount: 1, submissionCount: 1 },
  { id: "pu-102", wardId: "wrd-01", name: "PU 102", code: "PU102", userCount: 0, submissionCount: 0 },
  { id: "pu-z01", wardId: "wrd-z1", name: "PU 201", code: "PU201", userCount: 0, submissionCount: 0 },
  { id: "pu-fct1", wardId: "wrd-amc", name: "PU 301", code: "PU301", userCount: 1, submissionCount: 0 },
  { id: "pu-ike1", wardId: "wrd-ike1", name: "PU 401", code: "PU401", userCount: 1, submissionCount: 0 },
];

export function regionById(id: string) {
  return regions.find((region) => region.id === id);
}

export function stateById(id: string) {
  return states.find((state) => state.id === id);
}

export function lgaById(id: string) {
  return lgas.find((lga) => lga.id === id);
}

export function wardById(id: string) {
  return wards.find((ward) => ward.id === id);
}

export function pollingUnitById(id: string) {
  return pollingUnits.find((unit) => unit.id === id);
}

export function statesForRegion(regionId: string) {
  if (!regionId) return states;
  return states.filter((state) => state.regionId === regionId);
}

export function lgasForState(stateId: string) {
  if (!stateId) return lgas;
  return lgas.filter((lga) => lga.stateId === stateId);
}

export function wardsForLga(lgaId: string) {
  if (!lgaId) return wards;
  return wards.filter((ward) => ward.lgaId === lgaId);
}

export function unitsForWard(wardId: string) {
  if (!wardId) return pollingUnits;
  return pollingUnits.filter((unit) => unit.wardId === wardId);
}

export function resolveGeoPath(pollingUnitId: string) {
  const unit = pollingUnitById(pollingUnitId);
  const ward = unit ? wardById(unit.wardId) : undefined;
  const lga = ward ? lgaById(ward.lgaId) : undefined;
  const state = lga ? stateById(lga.stateId) : undefined;
  const region = state ? regionById(state.regionId) : undefined;
  return { unit, ward, lga, state, region };
}

export function matchesGeoFilter(
  pollingUnitId: string,
  filter: GeoFilterValue,
) {
  const path = resolveGeoPath(pollingUnitId);
  if (filter.regionId && path.region?.id !== filter.regionId) return false;
  if (filter.stateId && path.state?.id !== filter.stateId) return false;
  if (filter.lgaId && path.lga?.id !== filter.lgaId) return false;
  if (filter.wardId && path.ward?.id !== filter.wardId) return false;
  if (filter.pollingUnitId && path.unit?.id !== filter.pollingUnitId) return false;
  return true;
}

export function emptyCoverage(level: CoverageLevel = "national"): ElectionCoverage {
  return {
    level,
    regionIds: [],
    stateIds: [],
    lgaIds: [],
    wardIds: [],
    pollingUnitIds: [],
  };
}

export function summarizeCoverage(coverage: ElectionCoverage): string {
  if (coverage.level === "national") return "National Coverage — All States and FCT.";
  if (coverage.level === "regional") {
    const names = coverage.regionIds.map((id) => regionById(id)?.name ?? id);
    if (names.length === 0) return "Regional coverage — no zones selected.";
    return `${names.join(", ")} — All states within the selected zone${names.length > 1 ? "s" : ""}.`;
  }
  if (coverage.level === "state") {
    const names = coverage.stateIds.map((id) => stateById(id)?.name ?? id);
    if (names.length === 0) return "State coverage — no states selected.";
    return names.length === 1 ? `${names[0]} State.` : `${names.join(", ")} States.`;
  }
  if (coverage.level === "lga") {
    const state = stateById(coverage.stateIds[0] ?? "");
    const names = coverage.lgaIds.map((id) => lgaById(id)?.name ?? id);
    return `${state?.name ?? "State"} — ${names.join(" and ") || "no LGAs selected"} LGA${names.length === 1 ? "" : "s"}.`;
  }
  if (coverage.level === "ward") {
    const state = stateById(coverage.stateIds[0] ?? "");
    const lga = lgaById(coverage.lgaIds[0] ?? "");
    return `${state?.name ?? "State"} — ${lga?.name ?? "LGA"} LGA — Selected Wards (${coverage.wardIds.length}).`;
  }
  const state = stateById(coverage.stateIds[0] ?? "");
  const lga = lgaById(coverage.lgaIds[0] ?? "");
  const ward = wardById(coverage.wardIds[0] ?? "");
  return `${state?.name ?? "State"} — ${lga?.name ?? "LGA"} LGA — ${ward?.name ?? "Ward"} — Selected Polling Units (${coverage.pollingUnitIds.length}).`;
}

export function expectedPollingUnits(coverage: ElectionCoverage): number {
  if (coverage.level === "national") return pollingUnits.length;
  if (coverage.level === "regional") {
    const stateIds = new Set(
      states.filter((state) => coverage.regionIds.includes(state.regionId)).map((state) => state.id),
    );
    const lgaIds = new Set(lgas.filter((lga) => stateIds.has(lga.stateId)).map((lga) => lga.id));
    const wardIds = new Set(wards.filter((ward) => lgaIds.has(ward.lgaId)).map((ward) => ward.id));
    return pollingUnits.filter((unit) => wardIds.has(unit.wardId)).length;
  }
  if (coverage.level === "state") {
    const lgaIds = new Set(lgas.filter((lga) => coverage.stateIds.includes(lga.stateId)).map((lga) => lga.id));
    const wardIds = new Set(wards.filter((ward) => lgaIds.has(ward.lgaId)).map((ward) => ward.id));
    return pollingUnits.filter((unit) => wardIds.has(unit.wardId)).length;
  }
  if (coverage.level === "lga") {
    const wardIds = new Set(wards.filter((ward) => coverage.lgaIds.includes(ward.lgaId)).map((ward) => ward.id));
    return pollingUnits.filter((unit) => wardIds.has(unit.wardId)).length;
  }
  if (coverage.level === "ward") {
    return pollingUnits.filter((unit) => coverage.wardIds.includes(unit.wardId)).length;
  }
  return coverage.pollingUnitIds.length;
}

export function summarizeGeoFilter(filter: GeoFilterValue): string {
  const parts: string[] = [];
  if (filter.regionId) parts.push(regionById(filter.regionId)?.name ?? filter.regionId);
  if (filter.stateId) parts.push(stateById(filter.stateId)?.name ?? filter.stateId);
  if (filter.lgaId) parts.push(lgaById(filter.lgaId)?.name ?? filter.lgaId);
  if (filter.wardId) parts.push(wardById(filter.wardId)?.name ?? filter.wardId);
  if (filter.pollingUnitId) parts.push(pollingUnitById(filter.pollingUnitId)?.name ?? filter.pollingUnitId);
  return parts.length ? parts.join(" › ") : "All geography";
}
