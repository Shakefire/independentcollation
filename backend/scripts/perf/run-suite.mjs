/**
 * Orchestrator — execution order per corrective directive §12.
 * Separates fixture prep, workload execution, and result collection.
 * Resumable via checkpoints.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REPORT_DIR, loadConfig } from "./lib/config.mjs";
import { loadCheckpoint, isComplete } from "./lib/checkpoint.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

const PHASES = [
  { id: "prepare-fixtures", script: "prepare-fixtures.mjs", checkpoint: false },
  { id: "validate-fixtures", script: "validate-fixtures.mjs", checkpoint: false },
  { id: "bench-auth", script: "bench-auth.mjs", checkpoint: true },
  { id: "bench-control", script: "bench-control.mjs", checkpoint: true },
  { id: "bench-dataplane", script: "bench-dataplane.mjs", checkpoint: true },
  { id: "bench-verify", script: "bench-verify.mjs", checkpoint: true },
  { id: "bench-results", script: "bench-results.mjs", checkpoint: true },
  // Phase 8 (mixed) only after upload architecture report exists (control+dataplane)
  { id: "bench-mixed", script: "bench-mixed.mjs", checkpoint: true },
  { id: "report", script: "report.mjs", checkpoint: false },
];

function runNode(script, env) {
  const result = spawnSync(process.execPath, [join(__dirname, script)], {
    cwd: join(__dirname, "../.."),
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  return result.status ?? 1;
}

function main() {
  const cfg = loadConfig();
  if (cfg.profile === "full" && !cfg.confirmLarge) {
    console.error("Full profile requires LOAD_CONFIRM=YES");
    process.exit(1);
  }

  let runId = process.env.PERF_RUN_ID || null;
  const only = process.argv.includes("--only")
    ? process.argv[process.argv.indexOf("--only") + 1]
    : null;
  const force = process.argv.includes("--force");

  // Reuse runId from latest fixtures if resuming without PERF_RUN_ID
  if (!runId && existsSync(REPORT_DIR)) {
    // Prefer explicit; otherwise generate new for fresh suite
    runId = cfg.runId;
  }
  if (!runId) runId = cfg.runId;

  console.log(
    JSON.stringify(
      {
        suite: "perf",
        profile: cfg.profile,
        runId,
        fixtureCount: cfg.fixtureCount,
        only,
        force,
        order: PHASES.map((p) => p.id),
      },
      null,
      2,
    ),
  );

  const env = {
    PERF_RUN_ID: runId,
    PERF_PROFILE: cfg.profile,
    PERF_FIXTURE_COUNT: String(cfg.fixtureCount),
    LOAD_CONFIRM: process.env.LOAD_CONFIRM || "",
  };

  const state = loadCheckpoint(runId);
  const failed = [];

  for (const phase of PHASES) {
    if (only && phase.id !== only) continue;

    if (phase.checkpoint && isComplete(state, phase.id) && !force) {
      console.log(`SKIP ${phase.id} (checkpoint complete)`);
      continue;
    }

    // Gate mixed on control+dataplane
    if (phase.id === "bench-mixed") {
      const cp = loadCheckpoint(runId);
      if (!isComplete(cp, "bench-control") || !isComplete(cp, "bench-dataplane")) {
        console.error("BLOCKED bench-mixed — need control + dataplane reports first");
        failed.push({ phase: phase.id, reason: "prerequisite missing" });
        continue;
      }
    }

    console.log(`\n=== ${phase.id} ===`);
    const code = runNode(phase.script, env);
    if (code !== 0) {
      failed.push({ phase: phase.id, exitCode: code });
      console.error(`FAILED ${phase.id} exit=${code}`);
      // Continue to report so incomplete waves are visible; do not convert to pass
      if (phase.id === "prepare-fixtures" || phase.id === "validate-fixtures") {
        break;
      }
    }
  }

  // Always attempt report
  if (!only || only === "report") {
    runNode("report.mjs", env);
  }

  // Surface fixture runId for operators
  const fixturesPath = join(REPORT_DIR, `${runId}-fixtures.json`);
  if (existsSync(fixturesPath)) {
    const fx = JSON.parse(readFileSync(fixturesPath, "utf8"));
    console.log(
      JSON.stringify(
        {
          suiteComplete: failed.length === 0,
          runId,
          fixturePrepDurationMs: fx.prepDurationMs,
          failedPhases: failed,
        },
        null,
        2,
      ),
    );
  }

  process.exit(failed.length ? 1 : 0);
}

main();
