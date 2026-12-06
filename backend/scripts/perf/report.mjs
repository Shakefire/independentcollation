/**
 * Consolidated evidence-based capacity report.
 * Status: PASS | CONDITIONAL PASS | FAIL | NOT TESTABLE
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { REPORT_DIR, loadConfig } from "./lib/config.mjs";
import { loadCheckpoint } from "./lib/checkpoint.mjs";

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function loadRaw(runId, name) {
  const path = join(REPORT_DIR, `${runId}-${name}.json`);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf8"));
}

function decideStatus(parts) {
  const missing = [];
  for (const key of ["fixtures", "bench-auth", "bench-control", "bench-dataplane", "bench-verify"]) {
    if (!parts[key]) missing.push(key);
  }

  if (missing.includes("fixtures") || missing.includes("bench-control")) {
    return {
      status: "NOT TESTABLE",
      reason: `Missing required phases: ${missing.join(", ")}`,
    };
  }

  const dataplane = parts["bench-dataplane"];
  if (dataplane?.status === "NOT TESTABLE") {
    return {
      status: "NOT TESTABLE",
      reason: dataplane.reason || "Data-plane not testable",
    };
  }

  const failures = [];
  const auth = parts["bench-auth"];
  if (auth?.waves?.length) {
    const last = auth.waves[auth.waves.length - 1];
    if (last.login?.errorRate > 0.05) failures.push(`auth login errorRate=${last.login.errorRate}`);
  }

  const control = parts["bench-control"];
  if (control?.waves?.length) {
    const last = control.waves[control.waves.length - 1];
    if (last.authorize?.errorRate > 0.05) {
      failures.push(`control authorize errorRate=${last.authorize.errorRate}`);
    }
    if (last.sizeGateReject === false) failures.push("size gate did not reject 300MiB+1");
  }

  const verify = parts["bench-verify"];
  if (verify?.corruption && !verify.corruption.pass) {
    failures.push(`corruption accepted=${verify.corruption.acceptedAsVerified}`);
  }

  const fixtures = parts.fixtures;
  const targetUsers = fixtures?.fixtureCount ?? 0;
  const achievedControlVu = control?.waves?.at(-1)?.virtualUsers ?? 0;
  const achievedTransfers =
    dataplane?.concurrencyWaves?.at(-1)?.transfers ??
    dataplane?.concurrencyWaves?.at(-1)?.requested ??
    0;

  const targets = {
    users30k: targetUsers >= 30_000 && achievedControlVu >= 30_000,
    transfers10k: achievedTransfers >= 10_000,
    transfers3k: achievedTransfers >= 3_000,
  };

  if (failures.length) {
    return { status: "FAIL", reason: failures.join("; "), targets };
  }

  if (targetUsers >= 30_000 && (!targets.users30k || !targets.transfers3k)) {
    return {
      status: "CONDITIONAL PASS",
      reason:
        "Measured waves completed without SLA breach, but 30k-user and/or 10k-transfer targets not fully evidenced",
      targets,
      achieved: { controlVu: achievedControlVu, transfers: achievedTransfers, fixtures: targetUsers },
    };
  }

  if (targetUsers < 30_000) {
    return {
      status: "CONDITIONAL PASS",
      reason: `Smoke/partial fixture scale (${targetUsers}); not evidence of 30,000-user capacity`,
      targets,
      achieved: { controlVu: achievedControlVu, transfers: achievedTransfers, fixtures: targetUsers },
    };
  }

  return {
    status: "PASS",
    reason: "All required phases measured; targets evidenced",
    targets,
    achieved: { controlVu: achievedControlVu, transfers: achievedTransfers, fixtures: targetUsers },
  };
}

function main() {
  const cfg = loadConfig();
  const runId = arg("--run-id") || process.env.PERF_RUN_ID || cfg.runId;
  const checkpoint = loadCheckpoint(runId);

  const parts = {
    fixtures: loadRaw(runId, "fixtures"),
    "bench-auth": loadRaw(runId, "bench-auth"),
    "bench-control": loadRaw(runId, "bench-control"),
    "bench-dataplane": loadRaw(runId, "bench-dataplane"),
    "bench-verify": loadRaw(runId, "bench-verify"),
    "bench-results": loadRaw(runId, "bench-results"),
    "bench-mixed": loadRaw(runId, "bench-mixed"),
  };

  const decision = decideStatus(parts);
  const controlLast = parts["bench-control"]?.waves?.at(-1);
  const authLast = parts["bench-auth"]?.waves?.at(-1);
  const dpLast = parts["bench-dataplane"]?.concurrencyWaves?.at(-1);
  const verifyLast = parts["bench-verify"]?.bursts?.at(-1);
  const resultsLast = parts["bench-results"]?.waves?.at(-1);

  const report = {
    title: "ERMS Evidence Platform — Capacity Report",
    runId,
    generatedAt: new Date().toISOString(),
    finalStatus: decision.status,
    statusReason: decision.reason,
    targets: decision.targets || null,
    achieved: decision.achieved || null,
    environment: {
      profile: cfg.profile,
      baseUrl: cfg.baseUrl,
      note: "Local Miniflare/Wrangler ≠ remote D1/Worker production performance. Local SQLite fixture prep is not D1 evidence.",
    },
    syntheticAccountsPrepared: parts.fixtures?.fixtureCount ?? null,
    fixturePrepDurationMs: parts.fixtures?.prepDurationMs ?? null,
    authenticatedSessionsProvisioned: parts.fixtures?.fixtureCount ?? null,
    dimensions: {
      concurrentVirtualUsers: controlLast?.virtualUsers ?? null,
      concurrentApiRequests: controlLast?.concurrentApiRequests ?? null,
      concurrentUploadSessions: controlLast?.concurrentUploadSessionsRequested ?? null,
      concurrentFileTransfers: dpLast?.transfers ?? null,
      actualUploadedBytes: dpLast?.uploadedBytes ?? null,
      aggregateUploadMiBps: dpLast?.aggregateMiBps ?? null,
      authenticationThroughputRps: authLast?.login?.rps ?? null,
      resultSubmissionThroughputRps: resultsLast?.distinctSubmissions?.rps ?? null,
      verificationThroughputRps: verifyLast?.rps ?? null,
      queueBacklog: verifyLast?.queueSnapshot ?? null,
      latencies: {
        authLogin: authLast?.login?.latenciesMs ?? null,
        controlAuthorize: controlLast?.authorize?.latenciesMs ?? null,
        dataPlanePut: dpLast?.latenciesMs ?? null,
        verification: verifyLast?.verificationLatenciesMs ?? null,
        resultSubmit: resultsLast?.distinctSubmissions?.latenciesMs ?? null,
      },
      failureRates: {
        auth: authLast?.login?.errorRate ?? null,
        controlAuthorize: controlLast?.authorize?.errorRate ?? null,
        dataPlane: dpLast?.errorRate ?? null,
        verification: verifyLast?.errorRate ?? null,
        results: resultsLast?.distinctSubmissions?.errorRate ?? null,
      },
      r2: {
        dataplaneStatus: parts["bench-dataplane"]?.status || "measured",
        largeObjectStress: parts["bench-dataplane"]?.largeObjectStress ?? null,
        fileSizeMatrix: parts["bench-dataplane"]?.fileSizeMatrix ?? null,
      },
      loadGenerator: parts["bench-dataplane"]?.generatorMeta ?? null,
      corruption: parts["bench-verify"]?.corruption ?? null,
      mixed: parts["bench-mixed"]?.dimensions ?? null,
    },
    checkpoints: checkpoint.completed,
    phasesPresent: Object.fromEntries(
      Object.entries(parts).map(([k, v]) => [k, Boolean(v)]),
    ),
    claimsNotMade: [
      "Local SQLite fixture-seeding speed is not D1 performance.",
      "Minted sessions are not evidence that login/PBKDF2 passed (see bench-auth).",
      "Upload-session creation count is not simultaneous file-transfer capacity.",
      "Successful R2 PUT is not verified evidence.",
    ],
  };

  mkdirSync(REPORT_DIR, { recursive: true });
  const outPath = join(REPORT_DIR, `${runId}-CAPACITY-REPORT.json`);
  writeFileSync(outPath, JSON.stringify(report, null, 2));

  const md = [
    `# Capacity Report — ${runId}`,
    "",
    `**Final status: ${decision.status}**`,
    "",
    decision.reason,
    "",
    "## Headline numbers",
    "",
    `| Metric | Value |`,
    `|---|---|`,
    `| Synthetic accounts prepared | ${report.syntheticAccountsPrepared ?? "n/a"} |`,
    `| Fixture prep duration (ms) | ${report.fixturePrepDurationMs ?? "n/a"} |`,
    `| Concurrent VUs (control) | ${report.dimensions.concurrentVirtualUsers ?? "n/a"} |`,
    `| Concurrent file transfers | ${report.dimensions.concurrentFileTransfers ?? "n/a"} |`,
    `| Auth login RPS | ${report.dimensions.authenticationThroughputRps ?? "n/a"} |`,
    `| Control authorize p95 (ms) | ${report.dimensions.latencies.controlAuthorize?.p95 ?? "n/a"} |`,
    `| Data-plane MiB/s | ${report.dimensions.aggregateUploadMiBps ?? "n/a"} |`,
    `| Corruption accepted | ${report.dimensions.corruption?.acceptedAsVerified ?? "n/a"} |`,
    "",
    "## Claims not made",
    "",
    ...report.claimsNotMade.map((c) => `- ${c}`),
    "",
    `Raw JSON: \`${outPath}\``,
  ].join("\n");

  const mdPath = join(REPORT_DIR, `${runId}-CAPACITY-REPORT.md`);
  writeFileSync(mdPath, md);
  console.log(JSON.stringify({ ok: true, status: decision.status, outPath, mdPath }, null, 2));
  console.log(md);
}

main();
