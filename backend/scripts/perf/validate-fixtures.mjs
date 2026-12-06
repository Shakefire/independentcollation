/**
 * Validate synthetic fixtures before any benchmark wave.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FIXTURE_PREFIX, REPORT_DIR, loadConfig } from "./lib/config.mjs";
import { openD1 } from "./lib/d1.mjs";

function requireArg(name) {
  const idx = process.argv.indexOf(name);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return process.env.PERF_RUN_ID || null;
}

function main() {
  const cfg = loadConfig();
  const runId = requireArg("--run-id") || cfg.runId;
  const manifestPath = join(REPORT_DIR, `${runId}-fixtures.json`);
  const officersPath = join(REPORT_DIR, `${runId}-officers.json`);
  if (!existsSync(manifestPath) || !existsSync(officersPath)) {
    console.error(`Missing fixture files for runId=${runId}`);
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const officers = JSON.parse(readFileSync(officersPath, "utf8"));
  const { db } = openD1(false);

  const errors = [];
  const n = officers.length;
  if (n !== manifest.fixtureCount) {
    errors.push(`officer file count ${n} != manifest.fixtureCount ${manifest.fixtureCount}`);
  }

  const userCount = Number(
    db.prepare(`SELECT COUNT(*) AS c FROM users WHERE email LIKE ?`).get(`perf-puo-${runId}-%@erms.local`)
      ?.c || 0,
  );
  if (userCount < n) errors.push(`users in D1: ${userCount}, expected >= ${n}`);

  const sessionCount = Number(
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE u.email LIKE ? AND s.revoked_at IS NULL`,
      )
      .get(`perf-puo-${runId}-%@erms.local`)?.c || 0,
  );
  if (sessionCount < n) errors.push(`sessions in D1: ${sessionCount}, expected >= ${n}`);

  const submissionCount = Number(
    db
      .prepare(`SELECT COUNT(*) AS c FROM result_submissions WHERE election_id = ?`)
      .get(manifest.electionId)?.c || 0,
  );
  if (submissionCount < n) {
    errors.push(`evidence submissions: ${submissionCount}, expected >= ${n}`);
  }

  const resultsSubs = Number(
    db
      .prepare(`SELECT COUNT(*) AS c FROM result_submissions WHERE election_id = ?`)
      .get(manifest.resultsElectionId)?.c || 0,
  );
  if (resultsSubs !== 0) {
    errors.push(`results election should have 0 submissions, got ${resultsSubs}`);
  }

  const election = db.prepare(`SELECT status FROM elections WHERE id = ?`).get(manifest.electionId);
  if (!election || election.status !== "OPEN") {
    errors.push(`evidence election missing or not OPEN`);
  }
  const resultsElection = db
    .prepare(`SELECT status FROM elections WHERE id = ?`)
    .get(manifest.resultsElectionId);
  if (!resultsElection || resultsElection.status !== "OPEN") {
    errors.push(`results election missing or not OPEN`);
  }

  // Sample FK / ownership consistency
  const sample = officers.slice(0, Math.min(50, officers.length));
  const findUser = db.prepare(`SELECT id, polling_unit_id FROM users WHERE email = ?`);
  const findSub = db.prepare(
    `SELECT id, submitted_by_user_id, polling_unit_id FROM result_submissions WHERE id = ?`,
  );
  const findRole = db.prepare(
    `SELECT 1 AS ok FROM user_roles WHERE user_id = ? AND role = 'POLLING_UNIT_OFFICER'`,
  );
  for (const o of sample) {
    const u = findUser.get(o.email);
    if (!u) {
      errors.push(`missing user ${o.email}`);
      continue;
    }
    if (u.id !== o.userId) errors.push(`userId mismatch ${o.email}`);
    if (u.polling_unit_id !== o.pollingUnitId) errors.push(`PU mismatch ${o.email}`);
    if (!findRole.get(o.userId)) errors.push(`missing PUO role ${o.email}`);
    const s = findSub.get(o.submissionId);
    if (!s) errors.push(`missing submission ${o.submissionId}`);
    else if (s.submitted_by_user_id !== o.userId || s.polling_unit_id !== o.pollingUnitId) {
      errors.push(`submission ownership mismatch ${o.submissionId}`);
    }
    if (!o.accessToken || !o.refreshToken) errors.push(`missing tokens ${o.email}`);
  }

  // Uniqueness of emails / login_ids / submission refs
  const emailDup = db
    .prepare(
      `SELECT email, COUNT(*) AS c FROM users WHERE email LIKE ? GROUP BY email HAVING c > 1 LIMIT 1`,
    )
    .get(`perf-puo-${runId}-%@erms.local`);
  if (emailDup) errors.push(`duplicate email ${emailDup.email}`);

  const puCount = Number(
    db
      .prepare(`SELECT COUNT(*) AS c FROM geo_polling_units WHERE id LIKE ?`)
      .get(`pu-${FIXTURE_PREFIX}-%`)?.c || 0,
  );
  if (puCount < n) errors.push(`polling units: ${puCount}, expected >= ${n}`);

  db.close();

  const report = {
    phase: "validate-fixtures",
    runId,
    ok: errors.length === 0,
    officers: n,
    userCount,
    sessionCount,
    submissionCount,
    resultsSubs,
    errors,
  };
  console.log(JSON.stringify(report, null, 2));
  if (errors.length) process.exit(1);
}

main();
