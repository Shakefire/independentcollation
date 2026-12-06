/**
 * Validate local D1 geography integrity against source counts and hierarchy rules.
 */
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(root, "data", "geography", "source");
const d1Dir = path.join(root, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");

const EXPECTED = { states: 37, lgas: 774, wards: 8809, polling_units: 176846 };

const KNOWN_STATES = [
  ["01", "Abia"],
  ["02", "Adamawa"],
  ["03", "Akwa Ibom"],
  ["04", "Anambra"],
  ["05", "Bauchi"],
  ["06", "Bayelsa"],
  ["07", "Benue"],
  ["08", "Borno"],
  ["09", "Cross River"],
  ["10", "Delta"],
  ["11", "Ebonyi"],
  ["12", "Edo"],
  ["13", "Ekiti"],
  ["14", "Enugu"],
  ["15", "Gombe"],
  ["16", "Imo"],
  ["17", "Jigawa"],
  ["18", "Kaduna"],
  ["19", "Kano"],
  ["20", "Katsina"],
  ["21", "Kebbi"],
  ["22", "Kogi"],
  ["23", "Kwara"],
  ["24", "Lagos"],
  ["25", "Nasarawa"],
  ["26", "Niger"],
  ["27", "Ogun"],
  ["28", "Ondo"],
  ["29", "Osun"],
  ["30", "Oyo"],
  ["31", "Plateau"],
  ["32", "Rivers"],
  ["33", "Sokoto"],
  ["34", "Taraba"],
  ["35", "Yobe"],
  ["36", "Zamfara"],
  ["37", "FCT"],
];

async function findLocalD1Path() {
  const entries = await readdir(d1Dir);
  let best = null;
  let bestMigrationId = -1;
  for (const name of entries) {
    if (!name.endsWith(".sqlite") || name === "metadata.sqlite") continue;
    const full = path.join(d1Dir, name);
    try {
      const db = new DatabaseSync(full, { readOnly: true });
      const hasGeo = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='geo_states'")
        .get();
      if (!hasGeo) {
        db.close();
        continue;
      }
      const latest = db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM d1_migrations").get();
      const migrationId = Number(latest?.id ?? 0);
      db.close();
      if (migrationId >= bestMigrationId) {
        bestMigrationId = migrationId;
        best = full;
      }
    } catch {
      // skip
    }
  }
  return best;
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

async function loadSourcePuCodes() {
  const stream = createReadStream(path.join(sourceDir, "polling-units.csv"), { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  let headers = null;
  const codes = new Set();
  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCsvLine(line);
    if (!headers) {
      headers = cols;
      continue;
    }
    const row = Object.fromEntries(headers.map((h, i) => [h, cols[i] ?? ""]));
    codes.add(
      `pu-${row.state_code.padStart(2, "0")}-${row.lga_code.padStart(2, "0")}-${row.ward_code.padStart(2, "0")}-${row.pu_code.padStart(3, "0")}`,
    );
  }
  return codes;
}

function dupKeys(rows, keyFn) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
}

const dbPath = await findLocalD1Path();
if (!dbPath) {
  console.error(JSON.stringify({ ok: false, error: "local D1 not found" }));
  process.exit(1);
}

const db = new DatabaseSync(dbPath, { readOnly: true });
const manifest = JSON.parse(await readFile(path.join(sourceDir, "manifest.json"), "utf8"));

const states = db.prepare("SELECT id, name, code, region_id FROM geo_states ORDER BY code").all();
const lgas = db.prepare("SELECT id, state_id, name, code FROM geo_lgas ORDER BY state_id, code").all();
const wards = db.prepare("SELECT id, lga_id, name, code FROM geo_wards ORDER BY lga_id, code").all();
const pus = db
  .prepare("SELECT id, ward_id, name, code FROM geo_polling_units ORDER BY ward_id, code")
  .all();

const stateById = new Map(states.map((s) => [s.id, s]));
const lgaById = new Map(lgas.map((l) => [l.id, l]));
const wardById = new Map(wards.map((w) => [w.id, w]));

const counts = {
  states: states.length,
  lgas: lgas.length,
  wards: wards.length,
  polling_units: pus.length,
};

const issues = [];

// --- States ---
const stateCodes = new Set(states.map((s) => s.code));
const missingKnownStates = KNOWN_STATES.filter(([code]) => !stateCodes.has(code));
const unexpectedStates = states.filter((s) => !KNOWN_STATES.some(([c]) => c === s.code));
const stateNameMismatches = KNOWN_STATES.filter(([code, name]) => {
  const row = states.find((s) => s.code === code);
  return row && row.name.toLowerCase() !== name.toLowerCase();
}).map(([code, name]) => ({ code, expected: name, actual: states.find((s) => s.code === code)?.name }));

if (counts.states !== EXPECTED.states) issues.push(`state count ${counts.states} != ${EXPECTED.states}`);
if (missingKnownStates.length) issues.push(`missing known states: ${missingKnownStates.map((x) => x[0]).join(",")}`);
if (unexpectedStates.length) issues.push(`unexpected states: ${unexpectedStates.map((s) => s.code).join(",")}`);

const perState = KNOWN_STATES.map(([code, expectedName]) => {
  const state = states.find((s) => s.code === code);
  const stateLgas = lgas.filter((l) => l.state_id === `st-${code}`);
  const stateWards = wards.filter((w) => stateLgas.some((l) => l.id === w.lga_id));
  const statePus = pus.filter((p) => stateWards.some((w) => w.id === p.ward_id));
  return {
    code,
    id: state?.id ?? null,
    name: state?.name ?? null,
    expectedName,
    region_id: state?.region_id ?? null,
    present: Boolean(state),
    lgas: stateLgas.length,
    wards: stateWards.length,
    polling_units: statePus.length,
  };
});

// --- Parent integrity ---
const orphanLgas = lgas.filter((l) => !stateById.has(l.state_id));
const orphanWards = wards.filter((w) => !lgaById.has(w.lga_id));
const orphanPus = pus.filter((p) => !wardById.has(p.ward_id));

const badLgaIdShape = lgas.filter((l) => {
  const m = /^lga-(\d{2})-(\d{2})$/.exec(l.id);
  if (!m) return true;
  return m[1] !== l.state_id.replace(/^st-/, "") || m[2] !== l.code;
});
const badWardIdShape = wards.filter((w) => {
  const m = /^ward-(\d{2})-(\d{2})-(\d{2})$/.exec(w.id);
  if (!m) return true;
  const lga = lgaById.get(w.lga_id);
  if (!lga) return true;
  const stateCode = lga.state_id.replace(/^st-/, "");
  return m[1] !== stateCode || m[2] !== lga.code || m[3] !== w.code;
});
const badPuIdShape = pus.filter((p) => {
  const m = /^pu-(\d{2})-(\d{2})-(\d{2})-(\d{3})$/.exec(p.id);
  if (!m) return true;
  const ward = wardById.get(p.ward_id);
  if (!ward) return true;
  const lga = lgaById.get(ward.lga_id);
  if (!lga) return true;
  const stateCode = lga.state_id.replace(/^st-/, "");
  return m[1] !== stateCode || m[2] !== lga.code || m[3] !== ward.code || m[4] !== p.code;
});

if (orphanLgas.length) issues.push(`orphan LGAs: ${orphanLgas.length}`);
if (orphanWards.length) issues.push(`orphan wards: ${orphanWards.length}`);
if (orphanPus.length) issues.push(`orphan PUs: ${orphanPus.length}`);
if (badLgaIdShape.length) issues.push(`bad LGA id/code shape: ${badLgaIdShape.length}`);
if (badWardIdShape.length) issues.push(`bad ward id/code shape: ${badWardIdShape.length}`);
if (badPuIdShape.length) issues.push(`bad PU id/code shape: ${badPuIdShape.length}`);

if (counts.lgas !== EXPECTED.lgas) issues.push(`lga count ${counts.lgas} != ${EXPECTED.lgas}`);
if (counts.wards !== EXPECTED.wards) issues.push(`ward count ${counts.wards} != ${EXPECTED.wards}`);
if (counts.polling_units !== EXPECTED.polling_units) {
  issues.push(`pu count ${counts.polling_units} != ${EXPECTED.polling_units}`);
}

// --- Duplicate codes (scoped) ---
const dupStateCodes = dupKeys(states, (s) => s.code);
const dupStateIds = dupKeys(states, (s) => s.id);
const dupLgaCodesInState = dupKeys(lgas, (l) => `${l.state_id}|${l.code}`);
const dupLgaIds = dupKeys(lgas, (l) => l.id);
const dupWardCodesInLga = dupKeys(wards, (w) => `${w.lga_id}|${w.code}`);
const dupWardIds = dupKeys(wards, (w) => w.id);
const dupPuCodesInWard = dupKeys(pus, (p) => `${p.ward_id}|${p.code}`);
const dupPuIds = dupKeys(pus, (p) => p.id);

const missingStateCodes = states.filter((s) => !s.code);
const missingLgaCodes = lgas.filter((l) => !l.code);
const missingWardCodes = wards.filter((w) => !w.code);
const missingPuCodes = pus.filter((p) => !p.code);

if (dupStateCodes.length || dupStateIds.length) issues.push("duplicate state codes/ids");
if (dupLgaCodesInState.length || dupLgaIds.length) issues.push("duplicate LGA codes/ids");
if (dupWardCodesInLga.length || dupWardIds.length) issues.push("duplicate ward codes/ids");
if (dupPuCodesInWard.length || dupPuIds.length) issues.push("duplicate PU codes/ids");
if (missingStateCodes.length || missingLgaCodes.length || missingWardCodes.length || missingPuCodes.length) {
  issues.push("missing codes present");
}

// --- Duplicate names (informational; not always errors) ---
const dupStateNames = dupKeys(states, (s) => s.name.toLowerCase());
const dupLgaNamesGlobal = dupKeys(lgas, (l) => l.name.toLowerCase());
const dupLgaNamesInState = dupKeys(lgas, (l) => `${l.state_id}|${l.name.toLowerCase()}`);
const dupWardNamesInLga = dupKeys(wards, (w) => `${w.lga_id}|${w.name.toLowerCase()}`);
const dupPuNamesInWard = dupKeys(pus, (p) => `${p.ward_id}|${p.name.toLowerCase()}`);

// --- Source parity ---
const sourcePuIds = await loadSourcePuCodes();
const dbPuIds = new Set(pus.map((p) => p.id));
const onlyInDb = [...dbPuIds].filter((id) => !sourcePuIds.has(id));
const onlyInSource = [...sourcePuIds].filter((id) => !dbPuIds.has(id));
if (onlyInDb.length || onlyInSource.length) {
  issues.push(`source/db PU mismatch db-only=${onlyInDb.length} source-only=${onlyInSource.length}`);
}

const report = {
  ok: issues.length === 0,
  issues,
  provenance: {
    source_repo: "saidiadegoke/nigeria-inec-geo",
    upstream: manifest.source,
    scraped_at: manifest.scraped_at,
    inec_published_counts: manifest.inec_published,
    local_source_counts: manifest.counts,
    removed_duplicates_in_source: manifest.removed_duplicates ?? [],
    db_path: path.relative(root, dbPath),
  },
  counts: {
    expected: EXPECTED,
    database: counts,
    match:
      counts.states === EXPECTED.states &&
      counts.lgas === EXPECTED.lgas &&
      counts.wards === EXPECTED.wards &&
      counts.polling_units === EXPECTED.polling_units,
  },
  states: {
    all_36_plus_fct_present: missingKnownStates.length === 0 && states.length === 37,
    missing: missingKnownStates,
    unexpected: unexpectedStates.map((s) => ({ id: s.id, code: s.code, name: s.name })),
    name_mismatches: stateNameMismatches,
    per_state: perState,
  },
  parents: {
    orphan_lgas: orphanLgas.length,
    orphan_wards: orphanWards.length,
    orphan_polling_units: orphanPus.length,
    bad_lga_id_shape: badLgaIdShape.length,
    bad_ward_id_shape: badWardIdShape.length,
    bad_pu_id_shape: badPuIdShape.length,
    sample_orphans: {
      lgas: orphanLgas.slice(0, 5),
      wards: orphanWards.slice(0, 5),
      pus: orphanPus.slice(0, 5),
    },
  },
  codes: {
    duplicate_state_codes: dupStateCodes,
    duplicate_state_ids: dupStateIds,
    duplicate_lga_codes_within_state: dupLgaCodesInState.slice(0, 20),
    duplicate_lga_ids: dupLgaIds.slice(0, 20),
    duplicate_ward_codes_within_lga: dupWardCodesInLga.slice(0, 20),
    duplicate_ward_ids: dupWardIds.slice(0, 20),
    duplicate_pu_codes_within_ward: dupPuCodesInWard.slice(0, 20),
    duplicate_pu_ids: dupPuIds.slice(0, 20),
    missing_code_counts: {
      states: missingStateCodes.length,
      lgas: missingLgaCodes.length,
      wards: missingWardCodes.length,
      polling_units: missingPuCodes.length,
    },
  },
  names: {
    note: "Duplicate names are common and valid when codes differ (e.g. multiple 'Central Primary School'). Scoped duplicates within the same parent are flagged.",
    duplicate_state_names: dupStateNames,
    duplicate_lga_names_within_state: dupLgaNamesInState.slice(0, 30),
    duplicate_lga_names_within_state_count: dupLgaNamesInState.length,
    duplicate_lga_names_global_count: dupLgaNamesGlobal.length,
    duplicate_ward_names_within_lga_count: dupWardNamesInLga.length,
    duplicate_ward_names_within_lga_sample: dupWardNamesInLga.slice(0, 15),
    duplicate_pu_names_within_ward_count: dupPuNamesInWard.length,
    duplicate_pu_names_within_ward_sample: dupPuNamesInWard.slice(0, 15),
  },
  source_parity: {
    source_pu_count: sourcePuIds.size,
    db_pu_count: dbPuIds.size,
    only_in_db: onlyInDb.slice(0, 10),
    only_in_source: onlyInSource.slice(0, 10),
    only_in_db_count: onlyInDb.length,
    only_in_source_count: onlyInSource.length,
  },
};

db.close();

const outDir = path.join(root, "data", "geography");
await mkdir(outDir, { recursive: true });
const outPath = path.join(outDir, "validation-report.json");
await writeFile(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(
  JSON.stringify(
    {
      ok: report.ok,
      issues: report.issues,
      wrote: path.relative(root, outPath),
      counts: report.counts.database,
      states_ok: report.states.all_36_plus_fct_present,
      parents: report.parents,
      code_dups: {
        state: report.codes.duplicate_state_codes.length,
        lga: report.codes.duplicate_lga_codes_within_state.length,
        ward: report.codes.duplicate_ward_codes_within_lga.length,
        pu: report.codes.duplicate_pu_codes_within_ward.length,
      },
      name_dups_scoped: {
        lga_in_state: report.names.duplicate_lga_names_within_state_count,
        ward_in_lga: report.names.duplicate_ward_names_within_lga_count,
        pu_in_ward: report.names.duplicate_pu_names_within_ward_count,
      },
      source_parity: report.source_parity,
    },
    null,
    2,
  ),
);
