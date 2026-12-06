/**
 * Verification capacity — complete uploads in bursts, exercise async verification pipeline.
 * Success on R2 PUT ≠ verified evidence.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPORT_DIR, loadConfig } from "./lib/config.mjs";
import { loadCheckpoint, markComplete, isComplete, writeRaw } from "./lib/checkpoint.mjs";
import { openD1 } from "./lib/d1.mjs";
import {
  authorizeUpload,
  completeUpload,
  pollEvidenceStatus,
  putViaAuth,
} from "./lib/evidence.mjs";
import { waitForHealth } from "./lib/http.mjs";
import { mapPool, summarizeLatencies, summarizeWave } from "./lib/metrics.mjs";

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  const cfg = loadConfig();
  const runId = arg("--run-id") || process.env.PERF_RUN_ID || cfg.runId;
  const officersPath = join(REPORT_DIR, `${runId}-officers.json`);
  if (!existsSync(officersPath)) {
    console.error(`Missing officers for ${runId}`);
    process.exit(1);
  }
  const officers = JSON.parse(readFileSync(officersPath, "utf8"));
  const state = loadCheckpoint(runId);
  if (isComplete(state, "bench-verify") && !process.argv.includes("--force")) {
    console.log(JSON.stringify({ skipped: true, phase: "bench-verify" }));
    return;
  }

  await waitForHealth(cfg.baseUrl);

  const bursts = cfg.profile === "full" ? [50, 100, 250] : [20, 50];
  const burstResults = [];

  for (const burst of bursts) {
    const cohort = officers.slice(0, Math.min(burst, officers.length)).map((o) => ({
      ...o,
      token: o.accessToken,
    }));
    const concurrency = Math.min(cfg.apiConcurrency, cohort.length);

    const pipelineStarted = performance.now();
    const rows = await mapPool(
      cohort,
      concurrency,
      async (o) => {
        const auth = await authorizeUpload(cfg.baseUrl, o.token, o.submissionId, "EC8A_IMAGE", 1);
        if (!auth.ok) {
          return { ok: false, stage: "authorize", elapsedMs: auth.elapsedMs, status: auth.status };
        }
        const put = await putViaAuth(cfg.baseUrl, o.token, auth.data, auth.file);
        if (!put.ok) {
          return { ok: false, stage: "put", elapsedMs: put.elapsedMs, status: put.status };
        }
        const done = await completeUpload(cfg.baseUrl, o.token, auth.data.uploadId, auth.data.uploadToken, {
          checksumSha256: auth.file.checksumSha256,
        });
        if (!done.ok) {
          return { ok: false, stage: "complete", elapsedMs: done.elapsedMs, status: done.status };
        }
        const evidenceId = auth.data.evidenceId || done.json?.data?.evidenceId;
        const verified = await pollEvidenceStatus(cfg.baseUrl, o.token, evidenceId, 120_000);
        return {
          ok: verified?.uploadStatus === "VERIFIED",
          stage: verified ? "verified" : "timeout",
          elapsedMs: performance.now() - pipelineStarted,
          verificationStatus: verified?.uploadStatus ?? null,
          evidenceId,
        };
      },
      (done, total) => process.stdout.write(`  verify-burst ${burst}: ${done}/${total}\n`),
    );

    const wallClockMs = performance.now() - pipelineStarted;
    const summary = summarizeWave(rows, wallClockMs);
    const verifyLatencies = summarizeLatencies(
      rows.filter((r) => r.ok).map((r) => r.elapsedMs),
    );

    // Queue backlog snapshot from local D1
    let queueSnapshot = null;
    try {
      const { db } = openD1(false);
      queueSnapshot = {
        pendingJobs: Number(
          db.prepare(`SELECT COUNT(*) AS c FROM evidence_verification_jobs WHERE state = 'PENDING'`).get()
            ?.c || 0,
        ),
        processingJobs: Number(
          db
            .prepare(`SELECT COUNT(*) AS c FROM evidence_verification_jobs WHERE state = 'PROCESSING'`)
            .get()?.c || 0,
        ),
        failedJobs: Number(
          db.prepare(`SELECT COUNT(*) AS c FROM evidence_verification_jobs WHERE state = 'FAILED'`).get()
            ?.c || 0,
        ),
        verifiedEvidence: Number(
          db
            .prepare(`SELECT COUNT(*) AS c FROM submission_evidence WHERE upload_status = 'VERIFIED'`)
            .get()?.c || 0,
        ),
      };
      db.close();
    } catch (error) {
      queueSnapshot = { error: error instanceof Error ? error.message : String(error) };
    }

    const byStage = {};
    for (const r of rows) {
      byStage[r.stage] = (byStage[r.stage] || 0) + 1;
    }

    burstResults.push({
      burstSize: burst,
      concurrency,
      ...summary,
      verificationLatenciesMs: verifyLatencies,
      byStage,
      queueSnapshot,
      note: "ok = uploadStatus VERIFIED, not merely R2 PUT success",
    });
  }

  // Corrupted checksum injection (bounded)
  const corruptCount = Math.min(20, officers.length);
  const corruptCohort = officers.slice(0, corruptCount);
  const corruptStarted = performance.now();
  const corruptRows = await mapPool(corruptCohort, Math.min(cfg.apiConcurrency, 8), async (o) => {
    const auth = await authorizeUpload(cfg.baseUrl, o.accessToken, o.submissionId, "EC8A_IMAGE", 1);
    if (!auth.ok) return { ok: false, acceptedAsVerified: false };
    // Flip last nibble of checksum declaration at complete time while uploading real bytes
    const put = await putViaAuth(cfg.baseUrl, o.accessToken, auth.data, auth.file);
    if (!put.ok) return { ok: false, acceptedAsVerified: false };
    const badChecksum = auth.file.checksumSha256.replace(/.$/, (c) => (c === "0" ? "1" : "0"));
    await completeUpload(cfg.baseUrl, o.accessToken, auth.data.uploadId, auth.data.uploadToken, {
      checksumSha256: badChecksum,
    });
    const verified = await pollEvidenceStatus(
      cfg.baseUrl,
      o.accessToken,
      auth.data.evidenceId,
      90_000,
    );
    return {
      ok: true,
      acceptedAsVerified: verified?.uploadStatus === "VERIFIED",
      finalStatus: verified?.uploadStatus ?? null,
      elapsedMs: performance.now() - corruptStarted,
    };
  });
  const corruptAccepted = corruptRows.filter((r) => r.acceptedAsVerified).length;

  const result = {
    phase: "bench-verify",
    runId,
    bursts: burstResults,
    corruption: {
      injected: corruptCount,
      acceptedAsVerified: corruptAccepted,
      maxAcceptedSla: 2,
      pass: corruptAccepted <= 2,
      wallClockMs: performance.now() - corruptStarted,
    },
  };
  writeRaw(runId, "bench-verify", result);
  markComplete(state, "bench-verify", result);
  console.log(JSON.stringify({ ok: true, phase: "bench-verify", bursts: burstResults.length }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
