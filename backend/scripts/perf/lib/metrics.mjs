export function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx];
}

export function summarizeLatencies(samplesMs) {
  const sorted = [...samplesMs].filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1] ?? null,
    min: sorted[0] ?? null,
  };
}

export function summarizeWave(results, wallClockMs) {
  const ok = results.filter((r) => r.ok);
  const failed = results.length - ok.length;
  const latencies = summarizeLatencies(results.map((r) => r.elapsedMs));
  const rps = wallClockMs > 0 ? (ok.length / wallClockMs) * 1000 : null;
  return {
    requested: results.length,
    succeeded: ok.length,
    failed,
    errorRate: results.length === 0 ? 1 : failed / results.length,
    wallClockMs,
    rps,
    latenciesMs: latencies,
  };
}

export async function mapPool(items, concurrency, worker, onProgress) {
  const results = new Array(items.length);
  let next = 0;
  let done = 0;
  const started = performance.now();
  async function run() {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      try {
        results[index] = await worker(items[index], index);
        if (!results[index] || typeof results[index].ok !== "boolean") {
          results[index] = { ok: true, ...(results[index] || {}), elapsedMs: results[index]?.elapsedMs ?? 0 };
        }
      } catch (error) {
        results[index] = {
          ok: false,
          elapsedMs: 0,
          error: error instanceof Error ? error.message : String(error),
        };
      }
      done += 1;
      if (onProgress && (done % 100 === 0 || done === items.length)) {
        onProgress(done, items.length, performance.now() - started);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(items.length, 1)) }, () => run()),
  );
  return results;
}
