/**
 * Apply generated geography SQL batches to production D1 via Cloudflare REST API.
 * Requires CLOUDFLARE_API_TOKEN. Resumable via --start-after=<filename>.
 *
 * Usage (from backend/):
 *   node scripts/apply-geography-remote.mjs
 *   node scripts/apply-geography-remote.mjs --start-after=04-polling-units-0100.sql
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const generatedDir = path.join(root, "data", "geography", "generated");
const progressPath = path.join(root, "tmp-geo-remote-progress.json");

const ACCOUNT_ID = process.env.CF_ACCOUNT_ID || "47716e9c26df83f7d7669ff79d09608e";
const DATABASE_ID = process.env.CF_D1_PRODUCTION_ID || "436b75dc-2a3e-4c8b-9bee-a7b7e53c7453";

const startAfterArg = process.argv.find((a) => a.startsWith("--start-after="));
const startAfter = startAfterArg ? startAfterArg.slice("--start-after=".length) : null;
const dryRun = process.argv.includes("--dry-run");

const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) {
  console.error("CLOUDFLARE_API_TOKEN is required.");
  process.exit(1);
}

const files = (await readdir(generatedDir))
  .filter((name) => name.endsWith(".sql"))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

let skip = Boolean(startAfter);
const applied = [];
const failed = [];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executeSql(sql, attempt = 1) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql }),
    },
  );
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    if (attempt < 12) {
      const wait = Math.min(180_000, 5_000 * 2 ** (attempt - 1));
      console.warn(`[geo-remote] non-JSON response (HTTP ${response.status}); retry in ${wait}ms`);
      await sleep(wait);
      return executeSql(sql, attempt + 1);
    }
    throw new Error(`Non-JSON response HTTP ${response.status}: ${text.slice(0, 120)}`);
  }
  if (response.status === 429 || body?.errors?.some((e) => /rate|limit/i.test(e.message ?? ""))) {
    if (attempt < 12) {
      const wait = Math.min(180_000, 8_000 * 2 ** (attempt - 1));
      console.warn(`[geo-remote] rate limited; retry in ${wait}ms`);
      await sleep(wait);
      return executeSql(sql, attempt + 1);
    }
  }
  if (!response.ok || !body.success) {
    const message =
      body?.errors?.map((e) => e.message).join("; ") ||
      `HTTP ${response.status}`;
    throw new Error(message);
  }
  return body;
}

for (const name of files) {
  if (skip) {
    if (name === startAfter) skip = false;
    continue;
  }

  console.log(`[geo-remote] applying ${name}...`);
  if (dryRun) {
    applied.push(name);
    continue;
  }

  try {
    const sql = await readFile(path.join(generatedDir, name), "utf8");
    await executeSql(sql);
    applied.push(name);
    await sleep(800);
    await writeFile(
      progressPath,
      JSON.stringify(
        { lastApplied: name, appliedCount: applied.length, at: new Date().toISOString() },
        null,
        2,
      ),
    );
  } catch (error) {
    failed.push({ name, message: error instanceof Error ? error.message : String(error) });
    console.error(`[geo-remote] FAILED on ${name}: ${failed.at(-1)?.message}`);
    break;
  }
}

console.log(
  JSON.stringify(
    {
      applied: applied.length,
      failed,
      lastApplied: applied.at(-1) ?? null,
      remaining:
        files.length -
        (startAfter ? files.indexOf(startAfter) + 1 + applied.length : applied.length),
    },
    null,
    2,
  ),
);

if (failed.length) process.exit(1);
