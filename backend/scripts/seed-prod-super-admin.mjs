/**
 * Generates a production Super Admin insert payload (hash only printed to a local file).
 * Does not call Cloudflare — pair with MCP/Wrangler apply.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const iterations = 100_000;
const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || "superadmin@erms.local";
const password =
  process.env.SUPER_ADMIN_PASSWORD ||
  `Erms-Prod-${crypto.randomBytes(9).toString("base64url")}`;

const salt = crypto.randomBytes(16);
const derived = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
const passwordHash = `pbkdf2-sha256$${iterations}$${salt.toString("base64")}$${derived.toString("base64")}`;
const userId = crypto.randomUUID();
const roleId = crypto.randomUUID();
const now = new Date().toISOString();

function sql(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

const statements = [
  `INSERT INTO users (id, full_name, email, password_hash, account_status, must_change_password, created_at, updated_at)
VALUES (${sql(userId)}, ${sql("Super Administrator")}, ${sql(email)}, ${sql(passwordHash)}, 'active', 0, ${sql(now)}, ${sql(now)})`,
  `INSERT INTO user_roles (id, user_id, role, created_at)
VALUES (${sql(roleId)}, ${sql(userId)}, 'SUPER_ADMIN', ${sql(now)})`,
];

const out = {
  email,
  password,
  userId,
  statements,
};

fs.writeFileSync(path.resolve("tmp-prod-sa-seed.json"), JSON.stringify(out, null, 2));
console.log(
  JSON.stringify({
    email,
    password,
    userId,
    wrote: "tmp-prod-sa-seed.json",
    note: "Save the password now — shown once in this output.",
  }),
);
