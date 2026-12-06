# Performance and capacity report

**Status:** Not proven at target scale.  
**Date:** 2026-12-06

## Scope completed

- Direct-to-R2 upload architecture remains the data plane (Worker does not buffer large files).
- Evidence verification queue consumers are attached on production (`erms-production-evidence-verify`).
- Auth uses PBKDF2-SHA256 at 100,000 iterations (existing accounts preserved).

## Not completed

- Full progressive load suite (100 → 1,000 → 5,000 → 10,000 → 30,000 virtual users) was **not** re-run in this master pass.
- Production R2 multipart throughput under sustained concurrent transfers was **not** newly measured end-to-end.
- Cost figures for peak election day traffic are **not** available from a controlled benchmark.

## How to run (local/perf scripts)

From `backend/`:

```bash
pnpm perf:suite
```

Use temporary isolated fixtures only; do not contaminate live election data. Pre-minted sessions may be used for isolated upload-capacity tests if the report labels authentication as excluded.

## Verdict

Capacity claims from earlier phases remain **unproven**. Do not treat the system as load-certified for 30,000 concurrent users until the suite completes against production-class R2 and D1 with measured p50/p95/p99, error rates, and queue lag.
