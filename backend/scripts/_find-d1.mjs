import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = join(
  process.cwd(),
  ".wrangler/state/v3/d1/miniflare-D1DatabaseObject",
);
for (const f of readdirSync(dir).filter((x) => x.endsWith(".sqlite") && !x.includes("metadata"))) {
  const p = join(dir, f);
  try {
    const db = new DatabaseSync(p, { readOnly: true });
    const r = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get();
    const count = r
      ? db.prepare("SELECT COUNT(*) AS c FROM users").get()?.c
      : null;
    console.log(f, r ? `has-users count=${count}` : "no-users");
    db.close();
  } catch (error) {
    console.log(f, error instanceof Error ? error.message : error);
  }
}
