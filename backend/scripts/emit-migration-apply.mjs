/**
 * Emits a single migration's statements as JSON for Cloudflare D1 apply tooling.
 * Usage: node scripts/emit-migration-apply.mjs 0002_rename_polling_unit_officer.sql
 */
import fs from "node:fs";
import path from "node:path";

const name = process.argv[2];
if (!name) {
  console.error("Usage: node scripts/emit-migration-apply.mjs <migration.sql>");
  process.exit(1);
}

const plan = JSON.parse(
  fs.readFileSync(path.resolve("tmp-prod-migration-plan.json"), "utf8"),
);
const entry = plan.find((item) => item.name === name);
if (!entry) {
  console.error(`Migration not found: ${name}`);
  process.exit(1);
}

process.stdout.write(JSON.stringify(entry));
