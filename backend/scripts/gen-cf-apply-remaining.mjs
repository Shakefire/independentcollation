import fs from "node:fs";
import path from "node:path";

const plan = JSON.parse(
  fs.readFileSync(path.resolve("tmp-prod-migration-plan.json"), "utf8"),
);
const remaining = plan.filter(
  (p) => !["0001_auth.sql", "0002_rename_polling_unit_officer.sql"].includes(p.name),
);

const code = `async () => {
  const dbId = "436b75dc-2a3e-4c8b-9bee-a7b7e53c7453";
  const migrations = ${JSON.stringify(remaining)};
  const q = async (sql) => {
    const res = await cloudflare.request({
      method: "POST",
      path: \`/accounts/\${accountId}/d1/database/\${dbId}/query\`,
      body: { sql },
    });
    if (!res.success) {
      throw new Error(JSON.stringify({ sql: sql.slice(0, 180), errors: res.errors || res }));
    }
    return res;
  };

  const results = [];
  for (const migration of migrations) {
    const existing = await q(
      \`SELECT name FROM d1_migrations WHERE name = '\${migration.name.replace(/'/g, "''")}'\`,
    );
    if ((existing.result?.[0]?.results || []).length) {
      results.push({ skipped: migration.name });
      continue;
    }
    for (let i = 0; i < migration.statements.length; i += 1) {
      try {
        await q(migration.statements[i]);
      } catch (error) {
        throw new Error(
          JSON.stringify({
            migration: migration.name,
            index: i,
            message: String(error.message || error),
          }),
        );
      }
    }
    await q(
      \`INSERT INTO d1_migrations (name) VALUES ('\${migration.name.replace(/'/g, "''")}')\`,
    );
    results.push({ applied: migration.name, statements: migration.statements.length });
  }

  const tables = await q(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
  );
  const applied = await q("SELECT name FROM d1_migrations ORDER BY id");
  return {
    results,
    tables: (tables.result?.[0]?.results || []).map((r) => r.name),
    migrationsLedger: (applied.result?.[0]?.results || []).map((r) => r.name),
  };
}`;

const out = path.resolve("tmp-cf-apply-remaining.js");
fs.writeFileSync(out, code);
console.log(JSON.stringify({ out, bytes: code.length, migrations: remaining.map((m) => m.name) }));
