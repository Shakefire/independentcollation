import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const devPath = path.join(root, ".dev.vars");
const outPath = path.join(root, ".prod.secrets");

const map = {};
for (const line of fs.readFileSync(devPath, "utf8").split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq > 0) map[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
}

for (const key of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]) {
  if (!map[key]) {
    console.error(`Missing ${key} in .dev.vars`);
    process.exit(1);
  }
}

const session =
  crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");

const content = [
  "# Generated for production activation. Do not commit.",
  `SESSION_SECRET=${session}`,
  `R2_ACCOUNT_ID=${map.R2_ACCOUNT_ID}`,
  `R2_ACCESS_KEY_ID=${map.R2_ACCESS_KEY_ID}`,
  `R2_SECRET_ACCESS_KEY=${map.R2_SECRET_ACCESS_KEY}`,
  "R2_BUCKET_NAME=erms-production-evidence",
  "",
].join("\n");

fs.writeFileSync(outPath, content, { encoding: "utf8" });
console.log(
  JSON.stringify({
    wrote: ".prod.secrets",
    sessionSecretLength: session.length,
    keys: ["SESSION_SECRET", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"],
  }),
);
