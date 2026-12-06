import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");

const email = (process.env.SUPER_ADMIN_EMAIL ?? "admin@example.com").trim().toLowerCase();
const password = process.env.SUPER_ADMIN_PASSWORD ?? "LocalInspect123!";
const fullName = process.env.SUPER_ADMIN_NAME ?? "Local Inspector";

if (!email.includes("@") || password.length < 12) {
  console.error("Invalid seed credentials.");
  process.exit(1);
}

function hashPassword(value) {
  const iterations = 100_000;
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(value, salt, iterations, 32, "sha256");
  return `pbkdf2-sha256$${iterations}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function sql(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function runWrangler(args) {
  execFileSync(process.execPath, [wrangler, ...args], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
}

console.log("Applying local migrations...");
runWrangler(["d1", "migrations", "apply", "election-results", "--local"]);

const passwordHash = hashPassword(password);
const userId = randomUUID();
const roleId = randomUUID();
const now = new Date().toISOString();

const cleanup = `
DELETE FROM sessions;
DELETE FROM user_roles;
DELETE FROM users WHERE email = ${sql(email)};
`;

const insert = `
INSERT INTO users (id, full_name, email, password_hash, account_status, created_at, updated_at)
VALUES (${sql(userId)}, ${sql(fullName)}, ${sql(email)}, ${sql(passwordHash)}, 'active', ${sql(now)}, ${sql(now)});
INSERT INTO user_roles (id, user_id, role, created_at)
VALUES (${sql(roleId)}, ${sql(userId)}, 'SUPER_ADMIN', ${sql(now)});
`;

console.log("Seeding local super admin...");
runWrangler(["d1", "execute", "election-results", "--local", "--command", cleanup]);
runWrangler(["d1", "execute", "election-results", "--local", "--command", insert]);

console.log("");
console.log("Local seed ready.");
console.log(`User ID / email: ${email}`);
console.log(`Password:        ${password}`);
console.log("Role:            SUPER_ADMIN");
