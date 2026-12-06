import { hashPassword } from "../src/modules/auth/password.ts";
import { execFileSync } from "node:child_process";

const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
const password = process.env.SUPER_ADMIN_PASSWORD ?? "";
const fullName = process.env.SUPER_ADMIN_NAME?.trim() || "Super administrator";

if (process.argv.includes("--remote")) {
  console.error("This script only updates the local development database.");
  process.exit(1);
}

if (!email.includes("@") || password.length < 12) {
  console.error(
    "Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (at least 8 characters with upper, lower, and a digit), then run this script again.",
  );
  process.exit(1);
}

const passwordHash = await hashPassword(password);
const userId = crypto.randomUUID();
const roleId = crypto.randomUUID();
const now = new Date().toISOString();

const statement = `
INSERT INTO users (id, full_name, email, password_hash, account_status, created_at, updated_at)
VALUES (${sql(userId)}, ${sql(fullName)}, ${sql(email)}, ${sql(passwordHash)}, 'active', ${sql(now)}, ${sql(now)});
INSERT INTO user_roles (id, user_id, role, created_at)
VALUES (${sql(roleId)}, ${sql(userId)}, 'SUPER_ADMIN', ${sql(now)});
`;

execFileSync(
  "wrangler",
  ["d1", "execute", "election-results", "--local", "--command", statement],
  { stdio: "inherit" },
);

console.log(`Created local super administrator ${email}`);

function sql(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}
