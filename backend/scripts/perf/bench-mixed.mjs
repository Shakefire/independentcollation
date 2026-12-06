/**
 * Mixed 30k-user workload (or smoke-scaled). Requires prior benches for architecture report.
 * Does not claim 30k simultaneous uploads from session creation alone.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPORT_DIR, loadConfig } from "./lib/config.mjs";
import { loadCheckpoint, markComplete, isComplete, writeRaw } from "./lib/checkpoint.mjs";
import { authorizeUpload } from "./lib/evidence.mjs";
import { api, waitForHealth } from "./lib/http.mjs";
import { createR2Client, objectKey, putObject } from "./lib/r2.mjs";
import { getCachedFile } from "./lib/files.mjs";
import { FILE_PROFILES } from "./lib/config.mjs";
import { mapPool, summarizeWave } from "./lib/metrics.mjs";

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

  const state = loadCheckpoint(runId);
  // Gate: do not start mixed until control + dataplane have a defensible report
  if (!isComplete(state, "bench-control") || !isComplete(state, "bench-dataplane")) {
    console.error(
      "Refusing mixed workload until bench-control and bench-dataplane checkpoints exist (directive §12).",
    );
    process.exit(1);
  }
  if (isComplete(state, "bench-mixed") && !process.argv.includes("--force")) {
    console.log(JSON.stringify({ skipped: true, phase: "bench-mixed" }));
    return;
  }

  const officers = JSON.parse(readFileSync(officersPath, "utf8"));
  await waitForHealth(cfg.baseUrl);

  const vu = Math.min(cfg.profile === "full" ? 30_000 : 100, officers.length);
  const cohort = officers.slice(0, vu);
  const apiConc = cfg.apiConcurrency;
  const transferConc = cfg.transferConcurrency;

  // A: concurrent virtual users hitting control plane (authorize only)
  const controlStarted = performance.now();
  const control = await mapPool(
    cohort,
    apiConc,
    async (o) => {
      const auth = await authorizeUpload(cfg.baseUrl, o.accessToken, o.submissionId, "EC8A_IMAGE", 1);
      return { ok: auth.ok, status: auth.status, elapsedMs: auth.elapsedMs };
    },
    (done, total) => {
      if (done % 500 === 0 || done === total) {
        process.stdout.write(`  mixed-control ${vu}: ${done}/${total}\n`);
      }
    },
  );
  const controlSummary = summarizeWave(control, performance.now() - controlStarted);

  // B: simultaneous file transfers (separate dimension; not equal to VU count)
  const transferCount = Math.min(
    cfg.profile === "full" ? 3_000 : 100,
    cohort.length,
  );
  const r2 = createR2Client(cfg.r2);
  let transferSummary = {
    status: "NOT TESTABLE",
    reason: "R2 credentials missing",
    concurrentFileTransfers: 0,
  };
  if (r2) {
    const file = getCachedFile("EC8A_IMAGE", 1);
    const tStarted = performance.now();
    const transfers = await mapPool(
      Array.from({ length: transferCount }, (_, i) => i),
      transferConc,
      async (i) => {
        const put = await putObject(
          r2,
          objectKey(runId, `mixed-${i}`),
          file.bytes,
          FILE_PROFILES.EC8A_IMAGE.mime,
        );
        return { ...put, bytes: file.sizeBytes };
      },
      (done, total) => {
        if (done % 200 === 0 || done === total) {
          process.stdout.write(`  mixed-transfers ${transferCount}: ${done}/${total}\n`);
        }
      },
    );
    const wall = performance.now() - tStarted;
    const uploadedBytes = transfers.filter((t) => t.ok).reduce((a, t) => a + t.bytes, 0);
    transferSummary = {
      ...summarizeWave(transfers, wall),
      concurrentFileTransfers: transferCount,
      uploadedBytes,
      aggregateMiBps: wall > 0 ? uploadedBytes / (1024 * 1024) / (wall / 1000) : 0,
    };
  }

  // C: session validation sample
  const meStarted = performance.now();
  const mes = await mapPool(cohort.slice(0, Math.min(500, vu)), apiConc, async (o) => {
    const res = await api(cfg.baseUrl, "GET", "/api/v1/auth/me", { token: o.accessToken });
    return { ok: res.ok, status: res.status, elapsedMs: res.elapsedMs };
  });
  const meSummary = summarizeWave(mes, performance.now() - meStarted);

  const result = {
    phase: "bench-mixed",
    runId,
    dimensions: {
      concurrentVirtualUsers: vu,
      concurrentUploadSessionsCreated: controlSummary.succeeded,
      concurrentApiAuthorize: controlSummary,
      concurrentFileTransfers: transferSummary,
      sessionValidationSample: meSummary,
    },
    disclaimer:
      "Upload-session creation count is NOT simultaneous file-transfer capacity. Dimensions reported separately.",
  };
  writeRaw(runId, "bench-mixed", result);
  markComplete(state, "bench-mixed", result);
  console.log(JSON.stringify({ ok: true, phase: "bench-mixed", vu, transfers: transferCount }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
