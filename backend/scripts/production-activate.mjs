/**
 * Production activation helper (steps 2 + 4 + 5).
 *
 * Requires:
 *   CLOUDFLARE_API_TOKEN  — API token with Workers Scripts Write + D1 + Queues + R2
 *   backend/.prod.secrets — KEY=value lines (gitignored); never printed
 *
 * Usage:
 *   node scripts/production-activate.mjs put-secrets
 *   node scripts/production-activate.mjs deploy
 *
 * Does not run load tests. Does not modify DNS.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const secretsFile = path.join(root, ".prod.secrets");
const requiredSecrets = [
  "SESSION_SECRET",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
];

function requireToken() {
  if (!process.env.CLOUDFLARE_API_TOKEN) {
    console.error(
      "CLOUDFLARE_API_TOKEN is required for non-interactive wrangler production commands.",
    );
    process.exit(1);
  }
}

function readSecrets() {
  if (!fs.existsSync(secretsFile)) {
    console.error(`Missing ${secretsFile}`);
    console.error(
      "Create it with KEY=value lines for SESSION_SECRET and R2_* (R2_BUCKET_NAME=erms-production-evidence).",
    );
    process.exit(1);
  }
  const map = {};
  for (const line of fs.readFileSync(secretsFile, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    map[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  for (const key of requiredSecrets) {
    if (!map[key] || !String(map[key]).trim()) {
      console.error(`Missing required secret: ${key}`);
      process.exit(1);
    }
  }
  if (String(map.SESSION_SECRET).length < 32) {
    console.error("SESSION_SECRET must be at least 32 characters.");
    process.exit(1);
  }
  if (map.R2_BUCKET_NAME !== "erms-production-evidence") {
    console.error("R2_BUCKET_NAME must be erms-production-evidence for production.");
    process.exit(1);
  }
  return map;
}

function wrangler(args, input) {
  const result = spawnSync("npx", ["wrangler", ...args], {
    cwd: root,
    env: process.env,
    input,
    encoding: "utf8",
    shell: true,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const command = process.argv[2];

if (command === "put-secrets") {
  requireToken();
  const secrets = readSecrets();
  for (const key of requiredSecrets) {
    console.log(`Putting secret ${key} (value not shown)...`);
    wrangler(["secret", "put", key, "--env", "production"], `${secrets[key]}\n`);
  }
  console.log("Secrets put complete.");
} else if (command === "deploy") {
  requireToken();
  console.log("Deploying erms-api-production...");
  wrangler(["deploy", "--env", "production"]);
  console.log("Deploy complete. Verify /api/v1/health and /api/v1/ready next.");
  console.log("Then confirm queue consumers_total_count > 0 for erms-production-evidence-verify.");
} else {
  console.log(`Usage:
  node scripts/production-activate.mjs put-secrets
  node scripts/production-activate.mjs deploy`);
  process.exit(1);
}
