/**
 * Phase 1 — fixture preparation (NOT a performance result).
 * Direct local SQLite only. Records prepDurationMs separately.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FIXTURE_PREFIX, GEO, REPORT_DIR, loadConfig } from "./lib/config.mjs";
import { hashPassword, hashTokenSync, officerCode, officerEmail, randomToken } from "./lib/crypto.mjs";
import { openD1 } from "./lib/d1.mjs";

function main() {
  const cfg = loadConfig();
  if (!cfg.sessionSecret || cfg.sessionSecret.length < 32) {
    console.error("SESSION_SECRET missing/too short in .dev.vars");
    process.exit(1);
  }

  const prepStarted = performance.now();
  const { db, path: d1Path } = openD1(true);
  const now = new Date().toISOString();
  const n = cfg.fixtureCount;
  const runId = cfg.runId;

  console.log(
    JSON.stringify(
      {
        phase: "prepare-fixtures",
        note: "Local SQLite fixture prep — not D1 performance evidence",
        fixtureCount: n,
        runId,
        d1Path,
      },
      null,
      2,
    ),
  );

  const adminHash = hashPassword(cfg.adminPassword);
  const officerHash = hashPassword(cfg.officerPassword); // one hash reused — auth bench still verifies real PBKDF2
  const adminId = crypto.randomUUID();
  const electionId = crypto.randomUUID();
  const contestId = crypto.randomUUID();
  const resultsElectionId = crypto.randomUUID();
  const resultsContestId = crypto.randomUUID();
  const partyA = crypto.randomUUID();
  const partyB = crypto.randomUUID();

  const officers = [];

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT OR IGNORE INTO geo_states (id, name, code, region_id, created_at)
       VALUES (?, 'Perf State', 'PF', 'perf-region', ?)`,
    ).run(GEO.stateId, now);
    db.prepare(
      `INSERT OR IGNORE INTO geo_lgas (id, state_id, name, code, created_at)
       VALUES (?, ?, 'Perf LGA', 'P01', ?)`,
    ).run(GEO.lgaId, GEO.stateId, now);
    db.prepare(
      `INSERT OR IGNORE INTO geo_wards (id, lga_id, name, code, created_at)
       VALUES (?, ?, 'Perf Ward', 'P01', ?)`,
    ).run(GEO.wardId, GEO.lgaId, now);

    const insertPu = db.prepare(
      `INSERT OR IGNORE INTO geo_polling_units (id, ward_id, name, code, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (let i = 0; i < n; i += 1) {
      const code = officerCode(i);
      insertPu.run(`pu-${FIXTURE_PREFIX}-${code}`, GEO.wardId, `Perf PU ${code}`, code, now);
    }

    db.prepare(
      `INSERT OR IGNORE INTO users (
         id, full_name, email, password_hash, account_status, login_id, phone,
         must_change_password, temporary_password_expires_at, last_login_at,
         state_id, lga_id, ward_id, polling_unit_id, created_at, updated_at
       ) VALUES (?, 'Perf Admin', ?, ?, 'active', 'PERF-ADMIN', NULL, 0, NULL, NULL,
         NULL, NULL, NULL, NULL, ?, ?)`,
    ).run(adminId, cfg.adminEmail, adminHash, now, now);
    db.prepare(
      `UPDATE users SET password_hash = ?, must_change_password = 0, account_status = 'active', updated_at = ?
       WHERE email = ?`,
    ).run(adminHash, now, cfg.adminEmail);
    db.prepare(
      `INSERT OR IGNORE INTO user_roles (id, user_id, role, created_at)
       SELECT ?, id, 'SUPER_ADMIN', ? FROM users WHERE email = ?
         AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = users.id AND ur.role = 'SUPER_ADMIN')`,
    ).run(crypto.randomUUID(), now, cfg.adminEmail);

    const adminRow = db.prepare(`SELECT id FROM users WHERE email = ?`).get(cfg.adminEmail);
    const resolvedAdminId = adminRow?.id || adminId;

    // Parties + open election (national coverage omitted — submissions inserted directly for fixtures)
    db.prepare(
      `INSERT OR IGNORE INTO political_parties (
         id, name, name_normalized, acronym, acronym_normalized, status,
         created_by_user_id, updated_by_user_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)`,
    ).run(
      partyA,
      `Perf Party A ${runId}`,
      `perf party a ${runId}`,
      `PFA${runId.slice(-4)}`.slice(0, 12),
      `pfa${runId.slice(-4)}`.slice(0, 12),
      resolvedAdminId,
      resolvedAdminId,
      now,
      now,
    );
    db.prepare(
      `INSERT OR IGNORE INTO political_parties (
         id, name, name_normalized, acronym, acronym_normalized, status,
         created_by_user_id, updated_by_user_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)`,
    ).run(
      partyB,
      `Perf Party B ${runId}`,
      `perf party b ${runId}`,
      `PFB${runId.slice(-4)}`.slice(0, 12),
      `pfb${runId.slice(-4)}`.slice(0, 12),
      resolvedAdminId,
      resolvedAdminId,
      now,
      now,
    );

    // Evidence election (pre-seeded submissions). Results-bench election stays submission-empty.
    db.prepare(
      `INSERT INTO elections (
         id, name, election_type, election_date, year, status, coverage_level,
         created_by_user_id, updated_by_user_id, created_at, updated_at
       ) VALUES (?, ?, 'Presidential Election', '2027-02-25', 2027, 'OPEN', 'national', ?, ?, ?, ?)`,
    ).run(electionId, `Perf Evidence Election ${runId}`, resolvedAdminId, resolvedAdminId, now, now);
    db.prepare(
      `INSERT INTO elections (
         id, name, election_type, election_date, year, status, coverage_level,
         created_by_user_id, updated_by_user_id, created_at, updated_at
       ) VALUES (?, ?, 'Presidential Election', '2027-02-25', 2027, 'OPEN', 'national', ?, ?, ?, ?)`,
    ).run(resultsElectionId, `Perf Results Election ${runId}`, resolvedAdminId, resolvedAdminId, now, now);

    db.prepare(
      `INSERT INTO election_contests (
         id, election_id, name, name_normalized, position, constituency, scope_level, sort_order,
         created_by_user_id, updated_by_user_id, created_at, updated_at
       ) VALUES (?, ?, 'President', 'president', 'President', NULL, 'national', 0, ?, ?, ?, ?)`,
    ).run(contestId, electionId, resolvedAdminId, resolvedAdminId, now, now);
    db.prepare(
      `INSERT INTO election_contests (
         id, election_id, name, name_normalized, position, constituency, scope_level, sort_order,
         created_by_user_id, updated_by_user_id, created_at, updated_at
       ) VALUES (?, ?, 'President', 'president', 'President', NULL, 'national', 0, ?, ?, ?, ?)`,
    ).run(resultsContestId, resultsElectionId, resolvedAdminId, resolvedAdminId, now, now);

    for (const cid of [contestId, resultsContestId]) {
      db.prepare(
        `INSERT INTO contest_parties (id, contest_id, party_id, created_at) VALUES (?, ?, ?, ?)`,
      ).run(crypto.randomUUID(), cid, partyA, now);
      db.prepare(
        `INSERT INTO contest_parties (id, contest_id, party_id, created_at) VALUES (?, ?, ?, ?)`,
      ).run(crypto.randomUUID(), cid, partyB, now);
    }

    const insertUser = db.prepare(
      `INSERT INTO users (
         id, full_name, email, password_hash, account_status, login_id, phone,
         must_change_password, temporary_password_expires_at, last_login_at,
         state_id, lga_id, ward_id, polling_unit_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'active', ?, NULL, 0, NULL, NULL, ?, ?, ?, ?, ?, ?)`,
    );
    const insertRole = db.prepare(
      `INSERT INTO user_roles (id, user_id, role, created_at) VALUES (?, ?, 'POLLING_UNIT_OFFICER', ?)`,
    );
    const insertSession = db.prepare(
      `INSERT INTO sessions (
         id, user_id, access_token_hash, refresh_token_hash,
         access_expires_at, refresh_expires_at, revoked_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
    );
    const insertSubmission = db.prepare(
      `INSERT INTO result_submissions (
         id, election_id, contest_id, polling_unit_id, submitted_by_user_id, submission_reference,
         status, registered_voters, accredited_voters, ballot_papers_issued, unused_ballot_papers,
         spoilt_ballot_papers, rejected_ballots, total_valid_votes, total_votes_cast, version,
         submitted_at, created_at, updated_at, evidence_status, evidence_completed_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', 500, 400, 390, 10, 5, 5, 150, 155, 1, ?, ?, ?, 'PENDING', NULL)`,
    );
    const insertVote = db.prepare(
      `INSERT INTO result_party_votes (id, submission_id, party_id, votes, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );

    const accessExpiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    const refreshExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    for (let i = 0; i < n; i += 1) {
      const code = officerCode(i);
      const userId = crypto.randomUUID();
      const email = officerEmail(runId, i);
      const puId = `pu-${FIXTURE_PREFIX}-${code}`;
      const accessToken = randomToken();
      const refreshToken = randomToken();
      const submissionId = crypto.randomUUID();

      insertUser.run(
        userId,
        `Perf PUO ${code}`,
        email,
        officerHash,
        `PUO-PERF-${runId.slice(-6)}-${code}`,
        GEO.stateId,
        GEO.lgaId,
        GEO.wardId,
        puId,
        now,
        now,
      );
      insertRole.run(crypto.randomUUID(), userId, now);
      insertSession.run(
        crypto.randomUUID(),
        userId,
        hashTokenSync(accessToken, cfg.sessionSecret),
        hashTokenSync(refreshToken, cfg.sessionSecret),
        accessExpiresAt,
        refreshExpiresAt,
        now,
      );
      insertSubmission.run(
        submissionId,
        electionId,
        contestId,
        puId,
        userId,
        `PERF-SUB-${runId}-${code}`,
        now,
        now,
        now,
      );
      insertVote.run(crypto.randomUUID(), submissionId, partyA, 100, now);
      insertVote.run(crypto.randomUUID(), submissionId, partyB, 50, now);

      officers.push({
        index: i,
        userId,
        email,
        password: cfg.officerPassword,
        pollingUnitId: puId,
        submissionId,
        accessToken,
        refreshToken,
      });

      if ((i + 1) % 2000 === 0) console.log(`  prepared ${i + 1}/${n}`);
    }

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    db.close();
    throw error;
  }
  db.close();

  const prepDurationMs = performance.now() - prepStarted;
  mkdirSync(REPORT_DIR, { recursive: true });
  const manifest = {
    phase: "prepare-fixtures",
    runId,
    fixtureCount: n,
    prepDurationMs,
    d1Path,
    electionId,
    contestId,
    resultsElectionId,
    resultsContestId,
    partyIds: [partyA, partyB],
    adminEmail: cfg.adminEmail,
    officersFile: `${runId}-officers.json`,
    note: "prepDurationMs is fixture generation time, not platform capacity",
  };
  writeFileSync(join(REPORT_DIR, `${runId}-fixtures.json`), JSON.stringify(manifest, null, 2));
  // Store tokens separately; large file
  writeFileSync(join(REPORT_DIR, `${runId}-officers.json`), JSON.stringify(officers));
  console.log(JSON.stringify({ ok: true, ...manifest }, null, 2));
}

main();
