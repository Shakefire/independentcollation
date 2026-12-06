/**
 * Result-submission benchmark — separate from evidence transfer and fixture seeding.
 * Uses resultsElectionId (no pre-seeded submissions).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPORT_DIR, RESULT_WAVES, loadConfig } from "./lib/config.mjs";
import { loadCheckpoint, markComplete, isComplete, writeRaw } from "./lib/checkpoint.mjs";
import { api, waitForHealth } from "./lib/http.mjs";
import { mapPool, summarizeWave } from "./lib/metrics.mjs";

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function submitResult(baseUrl, token, electionId, contestId, partyIds, idempotencyKey) {
  return api(baseUrl, "POST", "/api/v1/results", {
    token,
    body: {
      electionId,
      contestId,
      idempotencyKey,
      voterStatistics: {
        registeredVoters: 500,
        accreditedVoters: 400,
        ballotPapersIssued: 390,
        unusedBallotPapers: 10,
        spoiltBallotPapers: 5,
        rejectedBallots: 5,
      },
      partyVotes: partyIds.map((partyId, index) => ({
        partyId,
        votes: index === 0 ? 100 : 50,
      })),
    },
  });
}

async function main() {
  const cfg = loadConfig();
  const runId = arg("--run-id") || process.env.PERF_RUN_ID || cfg.runId;
  const officersPath = join(REPORT_DIR, `${runId}-officers.json`);
  const fixturesPath = join(REPORT_DIR, `${runId}-fixtures.json`);
  if (!existsSync(officersPath) || !existsSync(fixturesPath)) {
    console.error(`Missing fixtures for ${runId}`);
    process.exit(1);
  }
  const officers = JSON.parse(readFileSync(officersPath, "utf8"));
  const fixtures = JSON.parse(readFileSync(fixturesPath, "utf8"));
  const state = loadCheckpoint(runId);
  if (isComplete(state, "bench-results") && !process.argv.includes("--force")) {
    console.log(JSON.stringify({ skipped: true, phase: "bench-results" }));
    return;
  }

  await waitForHealth(cfg.baseUrl);

  const { resultsElectionId, resultsContestId, partyIds } = fixtures;
  const waves = RESULT_WAVES.filter((n) => n <= officers.length);
  const waveResults = [];

  let offset = 0;
  for (const vu of waves) {
    const cohort = officers.slice(offset, offset + vu);
    if (cohort.length < vu) break;
    offset += vu; // distinct officers per wave to avoid existing-submission conflicts
    const concurrency = Math.min(cfg.apiConcurrency, vu);

    // Distinct submissions
    const submitStarted = performance.now();
    const submits = await mapPool(
      cohort,
      concurrency,
      async (o) => {
        const key = `perf-res-${runId}-${o.index}`;
        const res = await submitResult(
          cfg.baseUrl,
          o.accessToken,
          resultsElectionId,
          resultsContestId,
          partyIds,
          key,
        );
        return {
          ok: res.ok,
          status: res.status,
          elapsedMs: res.elapsedMs,
          submissionId: res.json?.data?.id,
          token: o.accessToken,
          idempotencyKey: key,
        };
      },
      (done, total) => process.stdout.write(`  results-submit ${vu}: ${done}/${total}\n`),
    );
    const distinct = summarizeWave(submits, performance.now() - submitStarted);

    // Idempotent replay
    const idemStarted = performance.now();
    const idem = await mapPool(
      submits.filter((s) => s.ok),
      concurrency,
      async (s) => {
        const res = await submitResult(
          cfg.baseUrl,
          s.token,
          resultsElectionId,
          resultsContestId,
          partyIds,
          s.idempotencyKey,
        );
        // Idempotent success or conflict-with-same are acceptable
        const ok = res.ok || res.status === 409;
        return { ok, status: res.status, elapsedMs: res.elapsedMs };
      },
    );
    const idempotency = summarizeWave(idem, performance.now() - idemStarted);

    // Concurrent duplicate (same key, parallel)
    const dupOfficer = cohort[0];
    const dupKey = `perf-dup-${runId}-${vu}`;
    const dupStarted = performance.now();
    const dups = await Promise.all(
      Array.from({ length: 8 }, () =>
        submitResult(
          cfg.baseUrl,
          dupOfficer.accessToken,
          resultsElectionId,
          resultsContestId,
          partyIds,
          dupKey,
        ),
      ),
    );
    const dupOk = dups.filter((d) => d.ok).length;
    const dupConflict = dups.filter((d) => d.status === 409).length;

    // Receipt retrieval
    const receiptsStarted = performance.now();
    const receipts = await mapPool(
      submits.filter((s) => s.ok && s.submissionId),
      concurrency,
      async (s) => {
        const res = await api(cfg.baseUrl, "GET", `/api/v1/results/${s.submissionId}`, {
          token: s.token,
        });
        return { ok: res.ok, status: res.status, elapsedMs: res.elapsedMs };
      },
    );
    const receipt = summarizeWave(receipts, performance.now() - receiptsStarted);

    // Existing submission conflict (second distinct key after success)
    const conflictStarted = performance.now();
    const conflicts = await mapPool(
      submits.filter((s) => s.ok).slice(0, Math.min(20, submits.length)),
      concurrency,
      async (s) => {
        const res = await submitResult(
          cfg.baseUrl,
          s.token,
          resultsElectionId,
          resultsContestId,
          partyIds,
          `perf-conflict-${runId}-${Math.random().toString(36).slice(2)}`,
        );
        return {
          ok: res.status === 409,
          status: res.status,
          elapsedMs: res.elapsedMs,
        };
      },
    );
    const conflict = summarizeWave(conflicts, performance.now() - conflictStarted);

    waveResults.push({
      virtualUsers: vu,
      concurrency,
      distinctSubmissions: distinct,
      idempotencyReplay: idempotency,
      concurrentDuplicates: {
        parallel: 8,
        succeeded: dupOk,
        conflicted: dupConflict,
        wallClockMs: performance.now() - dupStarted,
      },
      receiptRetrieval: receipt,
      existingSubmissionConflict: conflict,
    });
  }

  const result = {
    phase: "bench-results",
    runId,
    resultsElectionId,
    resultsContestId,
    waves: waveResults,
    note: "Fixture seeding did not replace this HTTP benchmark. Evidence election submissions are separate.",
  };
  writeRaw(runId, "bench-results", result);
  markComplete(state, "bench-results", result);
  console.log(JSON.stringify({ ok: true, phase: "bench-results", waves: waveResults.length }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
