/**
 * Control-plane capacity — Worker authorize / parts / complete / metadata / requirements.
 * Uses pre-minted fixture sessions (not PBKDF2 login).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPORT_DIR, VU_WAVES, loadConfig } from "./lib/config.mjs";
import { loadCheckpoint, markComplete, isComplete, writeRaw } from "./lib/checkpoint.mjs";
import { authorizeUpload, completeUpload, putViaAuth } from "./lib/evidence.mjs";
import { api, waitForHealth } from "./lib/http.mjs";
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
  const officers = JSON.parse(readFileSync(officersPath, "utf8"));
  const state = loadCheckpoint(runId);
  if (isComplete(state, "bench-control") && !process.argv.includes("--force")) {
    console.log(JSON.stringify({ skipped: true, phase: "bench-control" }));
    return;
  }

  await waitForHealth(cfg.baseUrl);

  // Cap waves to available fixtures; smoke uses fixtureCount=100
  const waves = VU_WAVES.filter((n) => n <= officers.length);
  if (waves.length === 0) waves.push(Math.min(100, officers.length));

  const waveResults = [];

  for (const vu of waves) {
    const cohort = officers.slice(0, vu).map((o) => ({
      ...o,
      token: o.accessToken,
    }));
    const concurrency = Math.min(cfg.apiConcurrency, vu);

    // Session validation via /me
    const meStarted = performance.now();
    const mes = await mapPool(cohort, concurrency, async (o) => {
      const res = await api(cfg.baseUrl, "GET", "/api/v1/auth/me", { token: o.token });
      return { ok: res.ok, status: res.status, elapsedMs: res.elapsedMs };
    });
    const sessionValidation = summarizeWave(mes, performance.now() - meStarted);

    // Requirements
    const reqStarted = performance.now();
    const reqs = await mapPool(cohort.slice(0, Math.min(vu, 100)), concurrency, async (o) => {
      const res = await api(cfg.baseUrl, "GET", "/api/v1/evidence/requirements", {
        token: o.token,
      });
      return { ok: res.ok, status: res.status, elapsedMs: res.elapsedMs };
    });
    const requirements = summarizeWave(reqs, performance.now() - reqStarted);

    // Upload-session creation (authorize EC8A 1 MiB)
    const authStarted = performance.now();
    const auths = await mapPool(
      cohort,
      concurrency,
      async (o) => {
        const auth = await authorizeUpload(cfg.baseUrl, o.token, o.submissionId, "EC8A_IMAGE", 1);
        return {
          ok: auth.ok,
          status: auth.status,
          elapsedMs: auth.elapsedMs,
          uploadId: auth.data?.uploadId,
          uploadToken: auth.data?.uploadToken,
          evidenceId: auth.data?.evidenceId,
          authData: auth.data,
          file: auth.file,
          token: o.token,
        };
      },
      (done, total) => process.stdout.write(`  control-authorize ${vu}: ${done}/${total}\n`),
    );
    const authorize = summarizeWave(auths, performance.now() - authStarted);

    // Presign / binding put for successful auths (control-plane complete path; bytes may be simulated)
    const okAuths = auths.filter((a) => a.ok && a.authData);
    const completeStarted = performance.now();
    const completes = await mapPool(
      okAuths.slice(0, Math.min(okAuths.length, vu)),
      concurrency,
      async (a) => {
        const put = await putViaAuth(cfg.baseUrl, a.token, a.authData, a.file);
        if (!put.ok) {
          return { ok: false, status: put.status, elapsedMs: put.elapsedMs };
        }
        const body =
          a.authData.uploadMethod === "MULTIPART"
            ? { parts: [{ partNumber: 1, etag: put.etag || '"etag"' }], checksumSha256: a.file.checksumSha256 }
            : { checksumSha256: a.file.checksumSha256 };
        const done = await completeUpload(
          cfg.baseUrl,
          a.token,
          a.uploadId,
          a.uploadToken,
          body,
        );
        return { ok: done.ok, status: done.status, elapsedMs: done.elapsedMs + put.elapsedMs };
      },
    );
    const complete = summarizeWave(completes, performance.now() - completeStarted);

    // Evidence list / retrieval for officers that completed
    const listStarted = performance.now();
    const lists = await mapPool(cohort.slice(0, Math.min(vu, completes.length || vu)), concurrency, async (o) => {
      const res = await api(cfg.baseUrl, "GET", `/api/v1/evidence/submissions/${o.submissionId}`, {
        token: o.token,
      });
      return { ok: res.ok, status: res.status, elapsedMs: res.elapsedMs };
    });
    const evidenceList = summarizeWave(lists, performance.now() - listStarted);

    // Size gate: 300 MiB + 1 must reject
    const oversize = await api(cfg.baseUrl, "POST", "/api/v1/evidence/uploads", {
      token: cohort[0].token,
      body: {
        submissionId: cohort[0].submissionId,
        evidenceType: "DECLARATION_VIDEO",
        originalFilename: "too-big.mp4",
        declaredMimeType: "video/mp4",
        expectedSizeBytes: 300 * 1024 * 1024 + 1,
        expectedChecksumSha256: "a".repeat(64),
      },
    });

    const wave = {
      virtualUsers: vu,
      concurrentApiRequests: concurrency,
      concurrentUploadSessionsRequested: vu,
      sessionValidation,
      requirements,
      authorize,
      complete,
      evidenceList,
      sizeGateReject: oversize.status === 400,
      note: "Control-plane only. File transfer volume is measured in bench-dataplane.",
    };
    waveResults.push(wave);
    console.log(
      JSON.stringify(
        {
          wave: "control",
          vu,
          authorizeRps: authorize.rps,
          authorizeP95: authorize.latenciesMs.p95,
          errorRate: authorize.errorRate,
          sizeGateReject: wave.sizeGateReject,
        },
        null,
        2,
      ),
    );
  }

  const result = { phase: "bench-control", runId, waves: waveResults };
  writeRaw(runId, "bench-control", result);
  markComplete(state, "bench-control", result);
  console.log(JSON.stringify({ ok: true, phase: "bench-control", waves: waveResults.length }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
