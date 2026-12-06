# Performance suite (corrective methodology)

Separates **fixture preparation** from **benchmark execution**. Local SQLite seeding speed is **not** D1 performance evidence.

## Order

1. `prepare-fixtures` — direct SQLite (stop wrangler first if DB is locked)
2. `validate-fixtures`
3. Start `wrangler dev` (local Worker)
4. `bench-auth` — real PBKDF2 login / refresh / logout
5. `bench-control` — authorize / complete / metadata (minted sessions)
6. `bench-dataplane` — direct R2 PUTs (not through Worker)
7. `bench-verify` — verification pipeline + corruption SLA
8. `bench-results` — HTTP result submissions (separate election)
9. `bench-mixed` — gated until control + dataplane reports exist
10. `report` — PASS / CONDITIONAL PASS / FAIL / NOT TESTABLE

## Commands

```bash
# Smoke (100 fixtures)
PERF_PROFILE=smoke node scripts/perf/run-suite.mjs

# Full (30k) — cost gate
LOAD_CONFIRM=YES PERF_PROFILE=full node scripts/perf/run-suite.mjs

# Resume / single phase
PERF_RUN_ID=perf-xxx node scripts/perf/run-suite.mjs --only bench-dataplane
PERF_RUN_ID=perf-xxx node scripts/perf/run-suite.mjs --force
```

Reports land in `backend/.load-reports/`.
