/**
 * Print INSERT SQL for the 22 INEC parties for remote D1 apply.
 * Usage: node scripts/seed-inec-parties-sql.mjs > tmp-parties.sql
 */
import { randomUUID } from "node:crypto";

const INEC_PARTIES = [
  { name: "Accord", acronym: "A" },
  { name: "Action Alliance", acronym: "AA" },
  { name: "Action Democratic Party", acronym: "ADP" },
  { name: "Action Peoples Party", acronym: "APP" },
  { name: "African Action Congress", acronym: "AAC" },
  { name: "African Democratic Congress", acronym: "ADC" },
  { name: "All Progressives Congress", acronym: "APC" },
  { name: "All Progressives Grand Alliance", acronym: "APGA" },
  { name: "Allied Peoples Movement", acronym: "APM" },
  { name: "Boot Party", acronym: "BP" },
  { name: "Democratic Leadership Alliance", acronym: "DLA" },
  { name: "Labour Party", acronym: "LP" },
  { name: "National Democratic Party", acronym: "NDP" },
  { name: "National Rescue Movement", acronym: "NRM" },
  { name: "New Nigeria Peoples Party", acronym: "NNPP" },
  { name: "Nigeria Democratic Congress", acronym: "NDC" },
  { name: "Peoples Democratic Party", acronym: "PDP" },
  { name: "Peoples Redemption Party", acronym: "PRP" },
  { name: "Social Democratic Party", acronym: "SDP" },
  { name: "Young Progressives Party", acronym: "YPP" },
  { name: "Youth Party", acronym: "YP" },
  { name: "Zenith Labour Party", acronym: "ZLP" },
];

const actorUserId = process.env.SEED_ACTOR_USER_ID || "a4f76601-13ce-40a6-b405-4860da704574";
const now = new Date().toISOString();

function sql(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function normalizeName(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}
function normalizeAcronym(value) {
  return value.trim().replace(/\s+/g, "").toLowerCase();
}

const values = INEC_PARTIES.map((party) => {
  const id = randomUUID();
  return `(${sql(id)}, ${sql(party.name)}, ${sql(normalizeName(party.name))}, ${sql(party.acronym)}, ${sql(normalizeAcronym(party.acronym))}, NULL, 'ACTIVE', NULL, NULL, NULL, NULL, NULL, ${sql(actorUserId)}, ${sql(actorUserId)}, ${sql(now)}, ${sql(now)})`;
});

console.log(`DELETE FROM political_parties WHERE created_by_user_id = ${sql(actorUserId)};`);
console.log(`INSERT INTO political_parties (
  id, name, name_normalized, acronym, acronym_normalized, description, status,
  logo_object_key, logo_content_type, logo_byte_size, logo_etag, logo_uploaded_at,
  created_by_user_id, updated_by_user_id, created_at, updated_at
) VALUES
${values.join(",\n")};`);
