/**
 * Data-plane capacity — actual bytes to isolated R2 (not through Worker).
 * Reports concurrent transfers, MiB/s, retries, R2 errors separately from control-plane.
 */
import { existsSync, readFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import {
  FILE_PROFILES,
  REPORT_DIR,
  TRANSFER_WAVES,
  estimateDataPlaneBytes,
  loadConfig,
} from "./lib/config.mjs";
import { loadCheckpoint, markComplete, isComplete, writeRaw } from "./lib/checkpoint.mjs";
import { getCachedFile } from "./lib/files.mjs";
import { createR2Client, objectKey, putObject } from "./lib/r2.mjs";
import { mapPool, summarizeWave } from "./lib/metrics.mjs";

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  const cfg = loadConfig();
  const runId = arg("--run-id") || process.env.PERF_RUN_ID || cfg.runId;
  const state = loadCheckpoint(runId);
  if (isComplete(state, "bench-dataplane") && !process.argv.includes("--force")) {
    console.log(JSON.stringify({ skipped: true, phase: "bench-dataplane" }));
    return;
  }

  const r2 = createR2Client(cfg.r2);
  if (!r2) {
    const result = {
      phase: "bench-dataplane",
      runId,
      status: "NOT TESTABLE",
      reason: "R2 credentials missing in .dev.vars — cannot measure direct-to-R2 data plane",
      waves: [],
    };
    writeRaw(runId, "bench-dataplane", result);
    markComplete(state, "bench-dataplane", result);
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (cfg.profile === "full" && !cfg.confirmLarge) {
    console.error("Refusing full data-plane. Set LOAD_CONFIRM=YES after reviewing R2 cost.");
    process.exit(1);
  }

  // Progressive transfer waves capped by profile
  const maxTransfers = cfg.profile === "full" ? 10_000 : Math.min(300, TRANSFER_WAVES[0]);
  const waves = (cfg.profile === "full" ? TRANSFER_WAVES : [100, 300])
    .filter((n) => n <= maxTransfers);

  // File matrix — one profile per size; large videos only on smaller waves
  const matrix = [
    { kind: "EC8A_IMAGE", sizeMiB: 1 },
    { kind: "EC8A_IMAGE", sizeMiB: 4 },
    { kind: "SUPPORTING_DOCUMENT", sizeMiB: 1 },
    { kind: "SUPPORTING_DOCUMENT", sizeMiB: 5 },
    { kind: "DECLARATION_VIDEO", sizeMiB: 10 },
  ];
  if (cfg.profile === "full" || process.argv.includes("--large-files")) {
    matrix.push(
      { kind: "EC8A_IMAGE", sizeMiB: 8 },
      { kind: "SUPPORTING_DOCUMENT", sizeMiB: 10 },
      { kind: "DECLARATION_VIDEO", sizeMiB: 50 },
    );
  }

  const waveResults = [];
  const generatorMeta = {
    cpuCount: cpus().length,
    transferConcurrency: cfg.transferConcurrency,
    note: "Monitor generator CPU/memory/bandwidth; generator may be the bottleneck.",
  };

  for (const transfers of waves) {
    // Use 1 MiB EC8A for concurrency scale; report per-file matrix separately at 100 transfers
    const file = getCachedFile("EC8A_IMAGE", 1);
    const estimate = estimateDataPlaneBytes(transfers, 1);
    console.log(
      JSON.stringify({
        wave: "dataplane-concurrency",
        transfers,
        estimateGiB: estimate.totalGiB,
        concurrency: cfg.transferConcurrency,
      }),
    );

    const jobs = Array.from({ length: transfers }, (_, i) => i);
    const started = performance.now();
    const memBefore = process.memoryUsage();
    const results = await mapPool(
      jobs,
      cfg.transferConcurrency,
      async (i) => {
        const key = objectKey(runId, `t${transfers}-${i}`);
        const put = await putObject(r2, key, file.bytes, FILE_PROFILES.EC8A_IMAGE.mime);
        return { ...put, bytes: file.sizeBytes };
      },
      (done, total) => {
        if (done % 100 === 0 || done === total) {
          process.stdout.write(`  r2-put ${transfers}: ${done}/${total}\n`);
        }
      },
    );
    const wallClockMs = performance.now() - started;
    const summary = summarizeWave(results, wallClockMs);
    const uploadedBytes = results.filter((r) => r.ok).reduce((a, r) => a + (r.bytes || 0), 0);
    const mibPerSec = wallClockMs > 0 ? uploadedBytes / (1024 * 1024) / (wallClockMs / 1000) : 0;
    const memAfter = process.memoryUsage();

    waveResults.push({
      dimension: "concurrent-file-transfers",
      transfers,
      file: { kind: "EC8A_IMAGE", sizeMiB: 1 },
      ...summary,
      uploadedBytes,
      aggregateMiBps: mibPerSec,
      generatorRssDeltaMb: (memAfter.rss - memBefore.rss) / (1024 * 1024),
      estimate,
    });
  }

  // Realistic file-size matrix at bounded concurrency (100 transfers each, or 20 for large)
  const matrixResults = [];
  for (const cell of matrix) {
    const count = cell.sizeMiB >= 50 ? 10 : cell.sizeMiB >= 10 ? 20 : 50;
    const file = getCachedFile(cell.kind, cell.sizeMiB);
    const estimate = estimateDataPlaneBytes(count, cell.sizeMiB);
    if (cfg.profile === "full" && estimate.totalGiB > 20 && !cfg.confirmLarge) {
      matrixResults.push({ ...cell, skipped: true, reason: "cost gate", estimate });
      continue;
    }
    const jobs = Array.from({ length: count }, (_, i) => i);
    const started = performance.now();
    const results = await mapPool(jobs, Math.min(cfg.transferConcurrency, 16), async (i) => {
      const key = objectKey(runId, `${cell.kind}-${cell.sizeMiB}-${i}`);
      return putObject(r2, key, file.bytes, FILE_PROFILES[cell.kind].mime);
    });
    const wallClockMs = performance.now() - started;
    const summary = summarizeWave(results, wallClockMs);
    const uploadedBytes = results.filter((r) => r.ok).reduce((a, r) => a + file.sizeBytes, 0);
    matrixResults.push({
      ...cell,
      transfers: count,
      ...summary,
      uploadedBytes,
      aggregateMiBps:
        wallClockMs > 0 ? uploadedBytes / (1024 * 1024) / (wallClockMs / 1000) : 0,
      estimate,
    });
    console.log(
      JSON.stringify({
        matrix: `${cell.kind}@${cell.sizeMiB}MiB`,
        ok: summary.succeeded,
        mibps: matrixResults[matrixResults.length - 1].aggregateMiBps,
      }),
    );
  }

  // Optional 300 MiB single-object stress (not the only large-file test)
  let maxVideo = { skipped: true };
  if (process.argv.includes("--max-video") || cfg.profile === "full") {
    const file = getCachedFile("DECLARATION_VIDEO", 100);
    // Build exact 300 MiB only when explicitly requested
    if (process.argv.includes("--max-video")) {
      const { buildMp4 } = await import("./lib/files.mjs");
      const bytes = buildMp4(300 * 1024 * 1024);
      const started = performance.now();
      const put = await putObject(r2, objectKey(runId, "max-300mib"), bytes, "video/mp4", 2);
      maxVideo = {
        skipped: false,
        sizeMiB: 300,
        ok: put.ok,
        status: put.status,
        elapsedMs: performance.now() - started,
        mibps: put.ok ? 300 / ((performance.now() - started) / 1000) : null,
      };
    } else {
      const started = performance.now();
      const put = await putObject(r2, objectKey(runId, "video-100mib"), file.bytes, "video/mp4", 2);
      maxVideo = {
        skipped: false,
        sizeMiB: 100,
        ok: put.ok,
        status: put.status,
        elapsedMs: performance.now() - started,
        note: "100 MiB stress; pass --max-video for exact 300 MiB",
      };
    }
  }

  const result = {
    phase: "bench-dataplane",
    runId,
    generatorMeta,
    concurrencyWaves: waveResults,
    fileSizeMatrix: matrixResults,
    largeObjectStress: maxVideo,
    note: "Bytes uploaded directly to R2 S3 API — not routed through the application Worker.",
  };
  writeRaw(runId, "bench-dataplane", result);
  markComplete(state, "bench-dataplane", result);
  console.log(JSON.stringify({ ok: true, phase: "bench-dataplane", waves: waveResults.length }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
