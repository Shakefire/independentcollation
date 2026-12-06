/**
 * Seed the 22 INEC-registered political parties (2026 register) into local D1.
 * Source: https://inecnigeria.org/parties/
 * Logos are left empty for later upload.
 *
 * Usage (from backend/):
 *   node scripts/seed-inec-parties.mjs
 */
import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const d1Dir = path.join(root, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");

if (process.argv.includes("--remote") || process.argv.includes("--production")) {
  console.error("Refusing remote/production party seed.");
  process.exit(1);
}

/** Official INEC register as of Dec 2026 check of inecnigeria.org/parties */
const INEC_PARTIES = [
  { name: "Accord", acronym: "A" },
  { name: "Action Alliance", acronym: "AA" },
  { name: "Action Democratic Party", acronym: "ADP" },
  { name: "Action Peoples Party", acronym: "APP" },
  { name: "African Action Congress", acronym: "AAC" },
  { name: "African Democratic Congress", acronym: "ADC" },
  { name: "All Progressives Congress", acronym: "APC" },
  { name: "All Progressives Grand Alliance", acronym: "APGA" },
  { name: "Allied Peoples Movement", acronym: "APM" },
  { name: "Boot Party", acronym: "BP" },
  { name: "Democratic Leadership Alliance", acronym: "DLA" },
  { name: "Labour Party", acronym: "LP" },
  { name: "National Democratic Party", acronym: "NDP" },
  { name: "National Rescue Movement", acronym: "NRM" },
  { name: "New Nigeria Peoples Party", acronym: "NNPP" },
  { name: "Nigeria Democratic Congress", acronym: "NDC" },
  { name: "Peoples Democratic Party", acronym: "PDP" },
  { name: "Peoples Redemption Party", acronym: "PRP" },
  { name: "Social Democratic Party", acronym: "SDP" },
  { name: "Young Progressives Party", acronym: "YPP" },
  { name: "Youth Party", acronym: "YP" },
  { name: "Zenith Labour Party", acronym: "ZLP" },
];

function normalizePartyName(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizePartyAcronym(value) {
  return value.trim().replace(/\s+/g, "").toLowerCase();
}

function hashPassword(password) {
  const iterations = 100_000;
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  return `pbkdf2-sha256$${iterations}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

async function findLocalD1Path() {
  const entries = await readdir(d1Dir);
  let best = null;
  let bestMigrationId = -1;
  for (const name of entries) {
    if (!name.endsWith(".sqlite") || name === "metadata.sqlite") continue;
    const full = path.join(d1Dir, name);
    try {
      const db = new DatabaseSync(full, { readOnly: true });
      const hasParties = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='political_parties'")
        .get();
      if (!hasParties) {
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

function ensureSeedActor(db) {
  const existing = db
    .prepare(
      `SELECT u.id AS id FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       WHERE ur.role = 'SUPER_ADMIN'
       LIMIT 1`,
    )
    .get();
  if (existing?.id) return existing.id;

  const now = new Date().toISOString();
  const userId = randomUUID();
  const roleId = randomUUID();
  const email = "party-seed@local.erms";
  db.prepare(
    `INSERT INTO users (id, full_name, email, password_hash, account_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'active', ?, ?)`,
  ).run(userId, "Local Party Seed", email, hashPassword("Local-seed-only-1"), now, now);
  db.prepare(`INSERT INTO user_roles (id, user_id, role, created_at) VALUES (?, ?, 'SUPER_ADMIN', ?)`).run(
    roleId,
    userId,
    now,
  );
  console.log(`Created local seed Super Admin ${email} (${userId})`);
  return userId;
}

const dbPath = await findLocalD1Path();
if (!dbPath) {
  console.error("Local D1 with political_parties not found. Run pnpm db:migrate:local first.");
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA foreign_keys = ON;");
db.exec("BEGIN;");

try {
  const actorId = ensureSeedActor(db);
  const now = new Date().toISOString();
  let inserted = 0;
  let skipped = 0;

  const insert = db.prepare(
    `INSERT INTO political_parties (
      id, name, name_normalized, acronym, acronym_normalized, description, status,
      logo_object_key, logo_content_type, logo_byte_size, logo_etag, logo_uploaded_at,
      created_by_user_id, updated_by_user_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', NULL, NULL, NULL, NULL, NULL, ?, ?, ?, ?)`,
  );

  const audit = db.prepare(
    `INSERT INTO audit_events (
      id, actor_user_id, action, resource_type, resource_id, scope_json, outcome, detail_json, created_at
    ) VALUES (?, ?, 'party.created', 'political_party', ?, NULL, 'success', ?, ?)`,
  );

  for (const party of INEC_PARTIES) {
    const nameNormalized = normalizePartyName(party.name);
    const acronymNormalized = normalizePartyAcronym(party.acronym);
    const exists = db
      .prepare(
        `SELECT id FROM political_parties
         WHERE name_normalized = ? OR acronym_normalized = ?
         LIMIT 1`,
      )
      .get(nameNormalized, acronymNormalized);

    if (exists) {
      skipped += 1;
      continue;
    }

    const id = randomUUID();
    insert.run(
      id,
      party.name,
      nameNormalized,
      party.acronym,
      acronymNormalized,
      "Imported from INEC registered parties register (inecnigeria.org/parties).",
      actorId,
      actorId,
      now,
      now,
    );
    audit.run(
      randomUUID(),
      actorId,
      id,
      JSON.stringify({ name: party.name, acronym: party.acronym, status: "ACTIVE", source: "inec-seed" }),
      now,
    );
    inserted += 1;
  }

  db.exec("COMMIT;");
  const total = db.prepare("SELECT COUNT(*) AS c FROM political_parties").get().c;
  console.log(`INEC party seed complete. inserted=${inserted} skipped=${skipped} total=${total}`);
  console.log(`Database: ${path.relative(root, dbPath)}`);
} catch (error) {
  db.exec("ROLLBACK;");
  throw error;
} finally {
  db.close();
}
