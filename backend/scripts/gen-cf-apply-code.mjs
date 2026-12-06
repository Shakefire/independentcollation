/**
 * Generates a Cloudflare MCP execute() arrow function that applies one migration.
 * Usage: node scripts/gen-cf-apply-code.mjs 0002_rename_polling_unit_officer.sql
 */
import fs from "node:fs";
import path from "node:path";

const name = process.argv[2];
if (!name) {
  console.error("Usage: node scripts/gen-cf-apply-code.mjs <migration.sql>");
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

const statementsLiteral = JSON.stringify(entry.statements);
const code = `async () => {
  const dbId = "436b75dc-2a3e-4c8b-9bee-a7b7e53c7453";
  const migrationName = ${JSON.stringify(name)};
  const statements = ${statementsLiteral};
  const q = async (sql) => {
    const res = await cloudflare.request({
      method: "POST",
      path: \`/accounts/\${accountId}/d1/database/\${dbId}/query\`,
      body: { sql },
    });
    if (!res.success) {
      throw new Error(JSON.stringify({ migrationName, sql: sql.slice(0, 180), errors: res.errors || res }));
    }
    return res;
  };

  const existing = await q(\`SELECT name FROM d1_migrations WHERE name = '\${migrationName.replace(/'/g, "''")}'\`);
  if ((existing.result?.[0]?.results || []).length) {
    return { skipped: migrationName };
  }

  for (let i = 0; i < statements.length; i += 1) {
    try {
      await q(statements[i]);
    } catch (error) {
      throw new Error(JSON.stringify({ migrationName, index: i, message: String(error.message || error) }));
    }
  }

  await q(\`INSERT INTO d1_migrations (name) VALUES ('\${migrationName.replace(/'/g, "''")}')\`);
  return { applied: migrationName, statements: statements.length };
}`;

const out = path.resolve("tmp-cf-apply-code.js");
fs.writeFileSync(out, code);
console.log(out);
console.log(JSON.stringify({ name, statements: entry.statements.length }));
