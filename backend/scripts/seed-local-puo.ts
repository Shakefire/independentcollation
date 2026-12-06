import { hashPassword } from "../src/modules/auth/password.ts";
import { execFileSync } from "node:child_process";

if (process.argv.includes("--remote")) {
  console.error("This script only updates the local development database.");
  process.exit(1);
}

const email = (process.env.PUO_EMAIL ?? "puo.local@example.com").trim().toLowerCase();
const password = process.env.PUO_PASSWORD ?? "Correct-horse-battery1";
const fullName = process.env.PUO_NAME?.trim() || "Local Migrated PUO";

const passwordHash = await hashPassword(password);
const userId = crypto.randomUUID();
const roleId = crypto.randomUUID();
const now = new Date().toISOString();

const statement = `
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ${sql(email)});
DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email = ${sql(email)});
DELETE FROM users WHERE email = ${sql(email)};
INSERT INTO users (id, full_name, email, password_hash, account_status, created_at, updated_at)
VALUES (${sql(userId)}, ${sql(fullName)}, ${sql(email)}, ${sql(passwordHash)}, 'active', ${sql(now)}, ${sql(now)});
INSERT INTO user_roles (id, user_id, role, created_at)
VALUES (${sql(roleId)}, ${sql(userId)}, 'POLLING_UNIT_OFFICER', ${sql(now)});
`;

execFileSync(
  "wrangler",
  ["d1", "execute", "election-results", "--local", "--command", statement],
  { stdio: "inherit", shell: true },
);

console.log(`Seeded local POLLING_UNIT_OFFICER ${email} (${userId})`);

function sql(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}
