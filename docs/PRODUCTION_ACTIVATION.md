# Production activation sequence

This is the authorized activation runbook for ERMS production.  
**Do not** treat migration success alone as proof the system is operational.  
**Do not** run optional load tests against production indiscriminately.

## Sequence

1. Pre-deployment verification  
2. Secrets and configuration  
3. Database activation (migrations `0001`–`0012`)  
4. Backend deployment (`erms-api-production`)  
5. Queue activation (producers + consumers)  
6. Frontend activation  
7. End-to-end verification  
8. Production acceptance  

---

## Step 1 — Pre-deployment verification (COMPLETE)

| Check | Result | Evidence |
| --- | --- | --- |
| 12 migration files present and ordered | Pass | `backend/migrations/0001` … `0012` |
| Dependency chain | Pass | auth → roles → geography/users → parties → elections → results → evidence → verification jobs → publications |
| Empty-DB compatible | Pass | Rebuilds/`INSERT…SELECT` safe with zero rows; `0005` clears `0003` fixture seeds |
| Intended production D1 | Pass | `erms-production-db` / `436b75dc-2a3e-4c8b-9bee-a7b7e53c7453` matches `wrangler.toml` |
| Pre-migrate state | Pass | Only `_cf_KV`; `num_tables: 0` (empty application schema) |
| R2 / queues exist | Pass | `erms-production-evidence`; `erms-production-evidence-verify` (0 consumers pre-deploy) |
| Worker pre-state | Missing | `erms-api-production` not yet deployed |

### Migration dependency map

| Migration | Depends on | Creates / changes |
| --- | --- | --- |
| 0001 | — | users, user_roles, sessions |
| 0002 | 0001 | POLLING_UNIT_OFFICER role rename |
| 0003 | 0001–0002 | geography, user jurisdiction columns, audit, user_exports (+ temporary fixture geo) |
| 0004 | 0003 | deleted status, password reset, login attempts |
| 0005 | 0003 | removes fixture geography |
| 0006 | users | political_parties |
| 0007 | parties + geo + users | elections, contests, coverage, contest_parties |
| 0008 | users | login_id_counters + indexes |
| 0009 | elections + parties + geo | result submissions |
| 0010 | 0009 | evidence tables + evidence_status |
| 0011 | 0010 | evidence_verification_jobs |
| 0012 | elections + users | result_publications + events |

---

## Step 2 — Secrets and configuration

### Required secrets (values never committed)

| Secret | Purpose | Notes |
| --- | --- | --- |
| `SESSION_SECRET` | Auth / export encryption (≥32 chars) | Generate unique production value |
| `R2_ACCOUNT_ID` | Presigned R2 URLs | Account-scoped |
| `R2_ACCESS_KEY_ID` | Presigned R2 URLs | Token scoped to evidence bucket |
| `R2_SECRET_ACCESS_KEY` | Presigned R2 URLs | Secret |
| `R2_BUCKET_NAME` | Must be `erms-production-evidence` | Do not use local bucket name |

### Vars / bindings

| Item | Production value |
| --- | --- |
| Worker name | `erms-api-production` |
| `ENVIRONMENT` | `production` |
| `ALLOWED_ORIGINS` | Comma-separated Super Admin + Public Web HTTPS origins (required for cookie CSRF) |
| D1 | `erms-production-db` |
| R2 | `erms-production-evidence` |
| Queue | `erms-production-evidence-verify` (producer + consumer) |

Optional later (separate approval): evidence cleanup cron.

---

## Step 3 — Database activation (COMPLETE)

Applied via Cloudflare D1 API in order; ledger table `d1_migrations` recorded all 12 names.

| Check | Result |
| --- | --- |
| Ledger | 0001 … 0012 present |
| Critical tables | users, sessions, geo_*, political_parties, elections, election_contests, result_submissions, submission_evidence, evidence_verification_jobs, result_publications |
| Row counts after migrate | users=0, geo_states=0, geo_polling_units=0 (expected: `0005` cleared fixtures; national import is a separate ops step) |

**Note:** Migration success ≠ operational readiness. Health, auth, R2, queues, and workflows must still pass.

**Follow-up (ops, not migration):** import national geography + create first Super Admin before field use.

---

## Step 4 — Backend deployment

Status: **BLOCKED on `CLOUDFLARE_API_TOKEN` in this agent shell** (MCP can mutate D1; Wrangler deploy needs a token).

Production bundle dry-run succeeded locally (`Total Upload: 821.07 KiB`) with bindings:

- D1 `erms-production-db`
- R2 `erms-production-evidence`
- Queue `erms-production-evidence-verify`
- vars `ENVIRONMENT=production`, `ALLOWED_ORIGINS=""`

### Prepare secrets file

```bash
cd backend
cp .prod.secrets.example .prod.secrets
# edit .prod.secrets — SESSION_SECRET (>=32) and R2_* ; R2_BUCKET_NAME=erms-production-evidence
```

### Put secrets + deploy (requires token)

```bash
cd backend
$env:CLOUDFLARE_API_TOKEN="..."   # PowerShell; do not commit
# optional: set ALLOWED_ORIGINS in wrangler.toml [env.production.vars] to frontend HTTPS origins
node scripts/production-activate.mjs put-secrets
node scripts/production-activate.mjs deploy
```

Post-deploy verify (migration success alone is not enough):

```bash
curl -sS https://erms-api-production.<account>.workers.dev/api/v1/health
curl -sS https://erms-api-production.<account>.workers.dev/api/v1/ready
# auth should reject empty body with validation error, not 500
curl -sS -X POST https://erms-api-production.<account>.workers.dev/api/v1/auth/login -H "content-type: application/json" -d "{}"
```

---

## Step 5 — Queue activation

Deploying the Worker with queue producer/consumer bindings attaches consumers.  
Until consumers_total_count > 0, async evidence verification is **not** operational.

Verify via Cloudflare Queues inventory after deploy.

---

## Step 6 — Frontend activation

1. Set Super Admin + Public Web `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL` to the Worker URL.  
2. Ensure `NEXT_PUBLIC_UI_ONLY` is unset/`0`.  
3. Add frontend origins to Worker `ALLOWED_ORIGINS`.  
4. Deploy hosts.  
5. Confirm CORS + cookie session login for Super Admin.

---

## Step 7 — End-to-end verification (required)

1. Super Admin login (real credentials)  
2. User create + jurisdiction  
3. Election/contest configuration  
4. Result submission (PUO)  
5. R2 evidence upload + verification job completion  
6. Publication + public website visibility  
7. Withdrawal privacy  
8. User export download  

Do **not** skip endpoint checks after migrate/deploy.

---

## Step 8 — Production acceptance

- Worker logs / errors reviewed  
- Ready endpoint stable  
- Queue consumer processing  
- No unpublished leakage on public routes  
- Recovery notes documented  
- Optional load tests only on **isolated** resources with budget controls — not against live election traffic  

---

## Progress log

| Step | Status | When |
| --- | --- | --- |
| 1 Pre-verify | COMPLETE | 2026-12-06 |
| 2 Secrets/config | COMPLETE (SESSION_SECRET + reused R2 keys; bucket `erms-production-evidence`) | 2026-12-06 |
| 3 Migrations | COMPLETE (12/12 on `erms-production-db`; schema verified) | 2026-12-06 |
| 4 Worker deploy | COMPLETE — `https://erms-api-production.hassankabeer8935.workers.dev` | 2026-12-06 |
| 5 Queues | COMPLETE — producers=1, consumers=1 on `erms-production-evidence-verify` | 2026-12-06 |
| 6 Frontends | PENDING (origins + API base URL) | — |
| 7 E2E | PENDING — needs Super Admin user + geography import | — |
| 8 Acceptance | PENDING | — |

### Post-deploy endpoint checks (2026-12-06)

| Endpoint | Result |
| --- | --- |
| `GET /api/v1/health` | `{"status":"ok"}` |
| `GET /api/v1/ready` | `{"status":"ready"}` |
| `POST /api/v1/auth/login` `{}` | `VALIDATION_ERROR` (expected; not 500) |

**Still required before full E2E:** create first Super Admin, import national geography, set `ALLOWED_ORIGINS` + frontend `API_BASE_URL`. Do not run production load tests as part of activation.  

**Security:** rotate the API token that was pasted into chat after activation is finished.
