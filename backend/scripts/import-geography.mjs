/**
 * Import complete Nigeria INEC geography into local D1.
 *
 * Source: backend/data/geography/source/ (saidiadegoke/nigeria-inec-geo,
 * scraped from https://cvr.inecnigeria.org/pu , 2026-08-10).
 *
 * ID scheme (stable, code-derived):
 *   state          st-{SS}
 *   lga            lga-{SS}-{LL}
 *   ward           ward-{SS}-{LL}-{WW}
 *   polling unit   pu-{SS}-{LL}-{WW}-{PPP}
 *
 * Codes stored as INEC numeric segments (e.g. state code "05", PU "001").
 * Names stored in title case for UI readability.
 *
 * Usage (from backend/):
 *   node scripts/import-geography.mjs
 *   node scripts/import-geography.mjs --apply   # write into local D1 sqlite
 *
 * Refuses --remote / production. Full national load is local-only for now.
 */
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(root, "data", "geography", "source");
const generatedDir = path.join(root, "data", "geography", "generated");
const d1Dir = path.join(root, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");

const CREATED_AT = "2026-08-10T05:40:24.108Z";

const REGION_BY_STATE_CODE = {
  "01": "south-east",
  "02": "north-east",
  "03": "south-south",
  "04": "south-east",
  "05": "north-east",
  "06": "south-south",
  "07": "north-central",
  "08": "north-east",
  "09": "south-south",
  "10": "south-south",
  "11": "south-east",
  "12": "south-south",
  "13": "south-west",
  "14": "south-east",
  "15": "north-east",
  "16": "south-east",
  "17": "north-west",
  "18": "north-west",
  "19": "north-west",
  "20": "north-west",
  "21": "north-west",
  "22": "north-central",
  "23": "north-central",
  "24": "south-west",
  "25": "north-central",
  "26": "north-central",
  "27": "south-west",
  "28": "south-west",
  "29": "south-west",
  "30": "south-west",
  "31": "north-central",
  "32": "south-south",
  "33": "north-west",
  "34": "north-east",
  "35": "north-east",
  "36": "north-west",
  "37": "north-central",
};

if (process.argv.includes("--remote") || process.argv.includes("--production")) {
  console.error("Refusing remote/production geography import.");
  process.exit(1);
}

const shouldApply = process.argv.includes("--apply");

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function titleCase(raw) {
  const upper = String(raw ?? "").trim();
  if (!upper) return upper;
  if (upper === "FCT") return "FCT";
  return upper
    .toLowerCase()
    .split(/\s+/)
    .map((part) =>
      part
        .split(/([-/])/)
        .map((token) => {
          if (token === "-" || token === "/") return token;
          if (!token) return token;
          // Keep possessives like "Head's"; capitalize Irish-style "O'Brien".
          if (token.includes("'")) {
            const [left, ...rest] = token.split("'");
            const right = rest.join("'");
            const leftCased = left.charAt(0).toUpperCase() + left.slice(1);
            if (!right) return `${leftCased}'`;
            if (right.length <= 2) return `${leftCased}'${right}`;
            return `${leftCased}'${right.charAt(0).toUpperCase()}${right.slice(1)}`;
          }
          return token.charAt(0).toUpperCase() + token.slice(1);
        })
        .join(""),
    )
    .join(" ");
}

async function loadJson(name) {
  return JSON.parse(await readFile(path.join(sourceDir, name), "utf8"));
}

async function loadPollingUnits() {
  const filePath = path.join(sourceDir, "polling-units.csv");
  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  let headers = null;
  const rows = [];
  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCsvLine(line);
    if (!headers) {
      headers = cols;
      continue;
    }
    const row = Object.fromEntries(headers.map((h, i) => [h, cols[i] ?? ""]));
    rows.push(row);
  }
  return rows;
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
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function buildRows(states, lgas, wards, pollingUnits) {
  const stateRows = states.map((s) => {
    const code = String(s.code).padStart(2, "0");
    const regionId = REGION_BY_STATE_CODE[code];
    if (!regionId) throw new Error(`Missing region mapping for state ${code}`);
    return {
      id: `st-${code}`,
      name: titleCase(s.name),
      code,
      regionId,
      createdAt: CREATED_AT,
    };
  });

  const lgaRows = lgas.map((l) => {
    const stateCode = String(l.state_code).padStart(2, "0");
    const code = String(l.code).padStart(2, "0");
    return {
      id: `lga-${stateCode}-${code}`,
      stateId: `st-${stateCode}`,
      name: titleCase(l.name),
      code,
      createdAt: CREATED_AT,
    };
  });

  const wardRows = wards.map((w) => {
    const stateCode = String(w.state_code).padStart(2, "0");
    const lgaCode = String(w.lga_code).padStart(2, "0");
    const code = String(w.code).padStart(2, "0");
    return {
      id: `ward-${stateCode}-${lgaCode}-${code}`,
      lgaId: `lga-${stateCode}-${lgaCode}`,
      name: titleCase(w.name),
      code,
      createdAt: CREATED_AT,
    };
  });

  const puRows = pollingUnits.map((p) => {
    const stateCode = String(p.state_code).padStart(2, "0");
    const lgaCode = String(p.lga_code).padStart(2, "0");
    const wardCode = String(p.ward_code).padStart(2, "0");
    const code = String(p.pu_code).padStart(3, "0");
    return {
      id: `pu-${stateCode}-${lgaCode}-${wardCode}-${code}`,
      wardId: `ward-${stateCode}-${lgaCode}-${wardCode}`,
      name: titleCase(p.pu_name),
      code,
      createdAt: CREATED_AT,
    };
  });

  return { stateRows, lgaRows, wardRows, puRows };
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function writeSqlFiles({ stateRows, lgaRows, wardRows, puRows }) {
  await mkdir(generatedDir, { recursive: true });

  const meta = {
    source: "nigeria-inec-geo / cvr.inecnigeria.org",
    scraped_at: CREATED_AT,
    counts: {
      states: stateRows.length,
      lgas: lgaRows.length,
      wards: wardRows.length,
      polling_units: puRows.length,
    },
    id_scheme: {
      state: "st-{SS}",
      lga: "lga-{SS}-{LL}",
      ward: "ward-{SS}-{LL}-{WW}",
      polling_unit: "pu-{SS}-{LL}-{WW}-{PPP}",
    },
  };
  await writeFile(path.join(generatedDir, "manifest.json"), `${JSON.stringify(meta, null, 2)}\n`);

  const files = [];

  const statesSql = [
    "-- Generated geography: states",
    "DELETE FROM geo_polling_units;",
    "DELETE FROM geo_wards;",
    "DELETE FROM geo_lgas;",
    "DELETE FROM geo_states;",
    "INSERT INTO geo_states (id, name, code, region_id, created_at) VALUES",
    stateRows
      .map(
        (r) =>
          `  (${sqlLiteral(r.id)}, ${sqlLiteral(r.name)}, ${sqlLiteral(r.code)}, ${sqlLiteral(r.regionId)}, ${sqlLiteral(r.createdAt)})`,
      )
      .join(",\n") + ";",
  ].join("\n");
  const statesPath = path.join(generatedDir, "01-states.sql");
  await writeFile(statesPath, `${statesSql}\n`);
  files.push(statesPath);

  const lgaChunks = chunk(lgaRows, 200);
  for (let i = 0; i < lgaChunks.length; i += 1) {
    const sql = [
      `-- Generated geography: lgas batch ${i + 1}`,
      "INSERT INTO geo_lgas (id, state_id, name, code, created_at) VALUES",
      lgaChunks[i]
        .map(
          (r) =>
            `  (${sqlLiteral(r.id)}, ${sqlLiteral(r.stateId)}, ${sqlLiteral(r.name)}, ${sqlLiteral(r.code)}, ${sqlLiteral(r.createdAt)})`,
        )
        .join(",\n") + ";",
    ].join("\n");
    const filePath = path.join(generatedDir, `02-lgas-${String(i + 1).padStart(2, "0")}.sql`);
    await writeFile(filePath, `${sql}\n`);
    files.push(filePath);
  }

  const wardChunks = chunk(wardRows, 200);
  for (let i = 0; i < wardChunks.length; i += 1) {
    const sql = [
      `-- Generated geography: wards batch ${i + 1}`,
      "INSERT INTO geo_wards (id, lga_id, name, code, created_at) VALUES",
      wardChunks[i]
        .map(
          (r) =>
            `  (${sqlLiteral(r.id)}, ${sqlLiteral(r.lgaId)}, ${sqlLiteral(r.name)}, ${sqlLiteral(r.code)}, ${sqlLiteral(r.createdAt)})`,
        )
        .join(",\n") + ";",
    ].join("\n");
    const filePath = path.join(generatedDir, `03-wards-${String(i + 1).padStart(3, "0")}.sql`);
    await writeFile(filePath, `${sql}\n`);
    files.push(filePath);
  }

  const puChunks = chunk(puRows, 250);
  for (let i = 0; i < puChunks.length; i += 1) {
    const sql = [
      `-- Generated geography: polling units batch ${i + 1}`,
      "INSERT INTO geo_polling_units (id, ward_id, name, code, created_at) VALUES",
      puChunks[i]
        .map(
          (r) =>
            `  (${sqlLiteral(r.id)}, ${sqlLiteral(r.wardId)}, ${sqlLiteral(r.name)}, ${sqlLiteral(r.code)}, ${sqlLiteral(r.createdAt)})`,
        )
        .join(",\n") + ";",
    ].join("\n");
    const filePath = path.join(generatedDir, `04-polling-units-${String(i + 1).padStart(4, "0")}.sql`);
    await writeFile(filePath, `${sql}\n`);
    files.push(filePath);
  }

  return { files, meta };
}

async function findLocalD1Path() {
  const entries = await readdir(d1Dir);
  const candidates = entries.filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite");
  let best = null;
  let bestMigrationId = -1;
  for (const name of candidates) {
    const full = path.join(d1Dir, name);
    try {
      const db = new DatabaseSync(full, { readOnly: true });
      const hasGeo = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'geo_states'")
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
      // try next
    }
  }
  return best;
}

function applyToLocalSqlite(dbPath, rows) {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("BEGIN;");
  try {
    db.exec(`
      UPDATE users SET state_id = NULL, lga_id = NULL, ward_id = NULL, polling_unit_id = NULL;
      DELETE FROM geo_polling_units;
      DELETE FROM geo_wards;
      DELETE FROM geo_lgas;
      DELETE FROM geo_states;
    `);

    const insertState = db.prepare(
      "INSERT INTO geo_states (id, name, code, region_id, created_at) VALUES (?, ?, ?, ?, ?)",
    );
    for (const r of rows.stateRows) {
      insertState.run(r.id, r.name, r.code, r.regionId, r.createdAt);
    }

    const insertLga = db.prepare(
      "INSERT INTO geo_lgas (id, state_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
    );
    for (const r of rows.lgaRows) {
      insertLga.run(r.id, r.stateId, r.name, r.code, r.createdAt);
    }

    const insertWard = db.prepare(
      "INSERT INTO geo_wards (id, lga_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
    );
    for (const r of rows.wardRows) {
      insertWard.run(r.id, r.lgaId, r.name, r.code, r.createdAt);
    }

    const insertPu = db.prepare(
      "INSERT INTO geo_polling_units (id, ward_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
    );
    for (const r of rows.puRows) {
      insertPu.run(r.id, r.wardId, r.name, r.code, r.createdAt);
    }

    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    db.close();
    throw error;
  }

  const counts = {
    states: db.prepare("SELECT COUNT(*) AS c FROM geo_states").get().c,
    lgas: db.prepare("SELECT COUNT(*) AS c FROM geo_lgas").get().c,
    wards: db.prepare("SELECT COUNT(*) AS c FROM geo_wards").get().c,
    polling_units: db.prepare("SELECT COUNT(*) AS c FROM geo_polling_units").get().c,
  };
  db.close();
  return counts;
}

function ensureLocalMigrations() {
  const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
  console.log("Applying local migrations (erms-local-db)...");
  execFileSync(process.execPath, [wrangler, "d1", "migrations", "apply", "erms-local-db", "--local"], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
}

const states = await loadJson("states.json");
const lgas = await loadJson("lgas.json");
const wards = await loadJson("wards.json");
console.log("Loading polling-units.csv (large)...");
const pollingUnits = await loadPollingUnits();

const rows = buildRows(states, lgas, wards, pollingUnits);
console.log(
  `Built rows: states=${rows.stateRows.length} lgas=${rows.lgaRows.length} wards=${rows.wardRows.length} pus=${rows.puRows.length}`,
);

const { meta } = await writeSqlFiles(rows);
console.log(`Wrote SQL batches under ${path.relative(root, generatedDir)}`);
console.log(JSON.stringify(meta.counts));

if (!shouldApply) {
  console.log("Dry run complete. Re-run with --apply to load into local D1.");
  process.exit(0);
}

ensureLocalMigrations();
const dbPath = await findLocalD1Path();
if (!dbPath) {
  console.error("Could not find local D1 sqlite with geo_states. Run db:migrate:local first.");
  process.exit(1);
}

console.log(`Importing into ${path.relative(root, dbPath)} ...`);
const counts = applyToLocalSqlite(dbPath, rows);
console.log("Local D1 geography loaded:", counts);
