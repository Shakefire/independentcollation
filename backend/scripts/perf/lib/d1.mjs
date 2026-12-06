import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BACKEND_ROOT } from "./config.mjs";

export function resolveLocalD1Path() {
  const dir = join(BACKEND_ROOT, ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
  let best = null;
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sqlite") && !f.includes("metadata"))) {
    const path = join(dir, name);
    try {
      const db = new DatabaseSync(path, { readOnly: true });
      const hasUsers = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
        .get();
      const count = hasUsers
        ? Number(db.prepare("SELECT COUNT(*) AS c FROM users").get()?.c || 0)
        : -1;
      db.close();
      if (!best || count > best.count) best = { path, count };
    } catch {
      // skip
    }
  }
  if (!best) {
    throw new Error(
      `No local D1 sqlite under ${dir}. Run \`pnpm db:migrate:local\` and start wrangler once.`,
    );
  }
  return best.path;
}

export function openD1(write = true) {
  const path = resolveLocalD1Path();
  const db = new DatabaseSync(path, write ? {} : { readOnly: true });
  if (write) db.exec("PRAGMA foreign_keys = ON;");
  return { db, path };
}
