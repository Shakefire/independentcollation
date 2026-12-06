/**
 * Builds an MCP execute() script that puts Worker secrets from .prod.secrets.
 * Does not print secret values.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const map = {};
for (const line of fs.readFileSync(path.join(root, ".prod.secrets"), "utf8").split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq > 0) map[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
}

const secrets = [
  "SESSION_SECRET",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
].map((name) => {
  if (!map[name]) throw new Error(`Missing ${name}`);
  return { name, text: map[name], type: "secret_text" };
});

const code = `async () => {
  const script = "erms-api-production";
  const secrets = ${JSON.stringify(secrets)};
  const results = [];
  for (const secret of secrets) {
    const res = await cloudflare.request({
      method: "PUT",
      path: \`/accounts/\${accountId}/workers/scripts/\${script}/secrets\`,
      body: secret,
    });
    results.push({ name: secret.name, success: res.success === true });
  }
  return { results };
}`;

fs.writeFileSync(path.join(root, "tmp-cf-put-secrets.js"), code);
console.log(JSON.stringify({ wrote: "tmp-cf-put-secrets.js", count: secrets.length }));
