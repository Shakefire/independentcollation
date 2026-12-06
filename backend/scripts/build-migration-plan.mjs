import fs from "node:fs";
import path from "node:path";

/** Split SQL on semicolons outside strings and outside SQL comments. */
function splitSql(sql) {
  const out = [];
  let cur = "";
  let inSingle = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      cur += ch;
      if (ch === "\n") inLineComment = false;
      continue;
    }

    if (inBlockComment) {
      cur += ch;
      if (ch === "*" && next === "/") {
        cur += "/";
        i += 1;
        inBlockComment = false;
      }
      continue;
    }

    if (!inSingle && ch === "-" && next === "-") {
      inLineComment = true;
      cur += ch;
      continue;
    }

    if (!inSingle && ch === "/" && next === "*") {
      inBlockComment = true;
      cur += ch;
      continue;
    }

    if (ch === "'") {
      inSingle = !inSingle;
      cur += ch;
      continue;
    }

    if (!inSingle && ch === ";") {
      const s = cur.trim();
      if (s) out.push(s);
      cur = "";
      continue;
    }

    cur += ch;
  }

  const tail = cur.trim();
  if (tail) out.push(tail);

  return out.filter((statement) => {
    const withoutComments = statement
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/--.*$/gm, "")
      .trim();
    return withoutComments.length > 0;
  });
}

const dir = path.resolve("migrations");
const files = fs
  .readdirSync(dir)
  .filter((f) => /^\d{4}_.*\.sql$/.test(f))
  .sort();

const payload = files.map((name) => {
  const sql = fs.readFileSync(path.join(dir, name), "utf8");
  return { name, statements: splitSql(sql) };
});

const outPath = path.resolve("tmp-prod-migration-plan.json");
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
console.log(
  payload.map((p) => ({
    name: p.name,
    statements: p.statements.length,
    first: p.statements[0]?.slice(0, 60),
  })),
);
console.log(`Wrote ${outPath}`);
