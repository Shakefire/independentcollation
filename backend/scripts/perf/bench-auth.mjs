/**
 * Authentication benchmark — real login / PBKDF2 / refresh / me / logout.
 * Independent of upload benches (does not mint sessions and claim login passed).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AUTH_WAVES, REPORT_DIR, loadConfig } from "./lib/config.mjs";
import { loadCheckpoint, markComplete, isComplete, writeRaw } from "./lib/checkpoint.mjs";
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
    console.error(`Missing ${officersPath}. Run prepare-fixtures first.`);
    process.exit(1);
  }
  const officers = JSON.parse(readFileSync(officersPath, "utf8"));
  const state = loadCheckpoint(runId);
  if (isComplete(state, "bench-auth") && !process.argv.includes("--force")) {
    console.log(JSON.stringify({ skipped: true, phase: "bench-auth", reason: "checkpoint complete" }));
    return;
  }

  await waitForHealth(cfg.baseUrl);

  const waves = AUTH_WAVES.filter((n) => n <= officers.length);
  const waveResults = [];

  for (const vu of waves) {
    const cohort = officers.slice(0, vu);
    const concurrency = Math.min(cfg.apiConcurrency, vu);

    // Login wave
    const loginStarted = performance.now();
    const logins = await mapPool(
      cohort,
      concurrency,
      async (o) => {
        const res = await api(cfg.baseUrl, "POST", "/api/v1/auth/login", {
          body: { email: o.email, password: o.password },
        }, 2);
        return {
          ok: res.ok,
          status: res.status,
          elapsedMs: res.elapsedMs,
          accessToken: res.json?.data?.accessToken,
          refreshToken: res.json?.data?.refreshToken,
          email: o.email,
        };
      },
      (done, total) => process.stdout.write(`  auth-login ${vu}: ${done}/${total}\n`),
    );
    const loginSummary = summarizeWave(logins, performance.now() - loginStarted);

    const loggedIn = logins.filter((r) => r.ok && r.accessToken);

    // /me
    const meStarted = performance.now();
    const mes = await mapPool(loggedIn, concurrency, async (r) => {
      const res = await api(cfg.baseUrl, "GET", "/api/v1/auth/me", { token: r.accessToken });
      return { ok: res.ok, status: res.status, elapsedMs: res.elapsedMs };
    });
    const meSummary = summarizeWave(mes, performance.now() - meStarted);

    // Refresh
    const refreshStarted = performance.now();
    const refreshes = await mapPool(loggedIn, concurrency, async (r) => {
      const res = await api(cfg.baseUrl, "POST", "/api/v1/auth/refresh", {
        body: { refreshToken: r.refreshToken },
      });
      return {
        ok: res.ok,
        status: res.status,
        elapsedMs: res.elapsedMs,
        accessToken: res.json?.data?.accessToken,
      };
    });
    const refreshSummary = summarizeWave(refreshes, performance.now() - refreshStarted);

    // Concurrent refresh storm (same tokens — expect some failures; measure contention)
    const stormCohort = loggedIn.slice(0, Math.min(50, loggedIn.length));
    const stormStarted = performance.now();
    const storm = await mapPool(
      stormCohort.flatMap((r) => [r, r, r]),
      Math.min(concurrency * 2, 32),
      async (r) => {
        const res = await api(cfg.baseUrl, "POST", "/api/v1/auth/refresh", {
          body: { refreshToken: r.refreshToken },
        }, 1);
        return { ok: res.ok, status: res.status, elapsedMs: res.elapsedMs };
      },
    );
    const stormSummary = summarizeWave(storm, performance.now() - stormStarted);

    // Logout with post-refresh tokens where available
    const logoutTokens = refreshes
      .map((r, i) => (r.ok ? r.accessToken : loggedIn[i]?.accessToken))
      .filter(Boolean);
    const logoutStarted = performance.now();
    const logouts = await mapPool(logoutTokens, concurrency, async (token) => {
      const res = await api(cfg.baseUrl, "POST", "/api/v1/auth/logout", { token });
      return { ok: res.ok, status: res.status, elapsedMs: res.elapsedMs };
    });
    const logoutSummary = summarizeWave(logouts, performance.now() - logoutStarted);

    const wave = {
      virtualUsers: vu,
      concurrency,
      login: loginSummary,
      me: meSummary,
      refresh: refreshSummary,
      concurrentRefreshStorm: stormSummary,
      logout: logoutSummary,
      note: "Login latencies include full PBKDF2-SHA256 100k iterations; hashing config unchanged.",
    };
    waveResults.push(wave);
    console.log(JSON.stringify({ wave: "auth", ...wave }, null, 2));
  }

  const result = {
    phase: "bench-auth",
    runId,
    passwordHashAlgorithm: "pbkdf2-sha256",
    passwordHashIterations: 100_000,
    waves: waveResults,
  };
  writeRaw(runId, "bench-auth", result);
  markComplete(state, "bench-auth", result);
  console.log(JSON.stringify({ ok: true, phase: "bench-auth", waves: waveResults.length }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
