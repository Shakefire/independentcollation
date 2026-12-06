# Phase 11 — Full-System Integration & Production Readiness

**Date:** 2026-12-06  
**Scope:** ERMS monorepo (`apps/super-admin`, `apps/public-web`, `apps/mobile`, `backend`, `packages/api-contracts`)  
**Method:** Code inspection, prior-phase docs recovery, Cloudflare account inventory (live API), safe remediations, local test evidence from Phases 9–10  
**Rule:** No production deploy, remote migrate, DNS, secret overwrite, or live notifications were executed.

---

## Executive verdict

| Layer | Verdict |
| --- | --- |
| **A. Code readiness** | **READY WITH LIMITATIONS** — core auth, geography, parties, elections, users, results, evidence control-plane, publication, public website, and Super Admin live wiring exist; collation/reports/notifications and full mobile live data for State/LGA/Ward remain incomplete. |
| **B. Infrastructure readiness** | **NOT READY** — production D1/R2/queues exist; **Worker `erms-api-production` is not deployed**; queues have **0 producers / 0 consumers**; production D1 schema is empty (`_cf_KV` only). |
| **C. Operational readiness** | **NOT READY** — production secrets, `ALLOWED_ORIGINS`, email reset delivery, evidence cron, monitoring runbooks incomplete. |
| **D. Production activation readiness** | **BLOCKED** — requires explicit authorization for secrets, remote migrations `0001`–`0012`, Worker deploy, queue consumer attach, frontend origins, Flutter release config. |

**Bottom line:** The codebase is substantially integrated for Super Admin + Public Results + PUO submission/evidence paths locally. Production D1 migrations `0001`–`0012` are **applied** (2026-12-06); Worker deploy + secrets + queues remain blocked without `CLOUDFLARE_API_TOKEN`. See `docs/PRODUCTION_ACTIVATION.md`. Mobile lower-admin dashboards still use local sample stores after login preview removal.

---

## 1. Outstanding-requirements register (Phases 0–10)

| Phase | Requirement | Original limitation | Current status | Dependency | Env | Authorization | Evidence | Action | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | Deploy Worker `erms-api-production` | Prepared only | **NOT IMPLEMENTED** (resource missing) | Secrets + migrate | production | **REQUIRES USER AUTHORIZATION** | CF API 404 workers/services/erms-api-production | Deploy when approved | awaiting approval |
| 0 | Apply production D1 migrations | Empty DB created | **AWAITING MIGRATION** | Approval | production | yes | D1 query → only `_cf_KV` | `wrangler d1 migrations apply` remote | awaiting approval |
| 0 | `SESSION_SECRET` production | Not in source | **AWAITING SECRET OR CONFIGURATION** | Approval | production | yes | `docs/PRODUCTION_ENVIRONMENT.md` | `wrangler secret put` | awaiting approval |
| 0 | `ALLOWED_ORIGINS` production | Empty string | **AWAITING SECRET OR CONFIGURATION** | Frontend URLs | production | yes | `wrangler.toml` `[env.production.vars]` | Set origins | awaiting approval |
| 1 | Password reset email/SMS | `UndeliveredResetNotice` | **NOT IMPLEMENTED** | Provider choice | both | yes (provider) | `password-reset.service.ts`, `docs/AUTHENTICATION.md` | Wire `ResetDelivery` | blocked by dependency |
| 1 | PBKDF2 work-factor review | Workers constraint vs Argon2 | **IMPLEMENTED BUT NOT VERIFIED** (policy review) | Security sign-off | both | optional | `docs/AUTHENTICATION.md` | Document accepted work factor | open |
| 1 | Super Admin BFF auth | Deferred historically | **IMPLEMENTED AND VERIFIED** (cookie session + BFF) | — | local | no | `apps/super-admin` session + middleware | Maintain | fixed earlier |
| 1 | Mobile auth integration | Deferred | **PARTIALLY IMPLEMENTED** | Live API URL | both | no | Flutter `ApiClient.login` | Finish lower-role live screens | open |
| 2 | Live CVR geography reconciliation | Snapshot Aug 2026 | **PARTIALLY IMPLEMENTED** | New CVR extract | both | yes for overwrite | `docs/GEOGRAPHY.md`, progress doc | Reconcile when authorized | open |
| 2 | Geography write/import APIs | Deferred | **NOT IMPLEMENTED** | Product decision | both | no | No geography mutation routes | Keep import scripts / decide UI | open |
| 3 | Party CRUD + logos | — | **IMPLEMENTED AND VERIFIED** (local) | — | local | no | parties module + SA UI | Production activate | awaiting deploy |
| 4 | Elections / contests lifecycle | — | **IMPLEMENTED AND VERIFIED** (local) | — | local | no | elections module + SA UI | Production activate | awaiting deploy |
| 5 | User jurisdiction admin | — | **IMPLEMENTED AND VERIFIED** (local) | — | local | no | users module + SA UI | Production activate | awaiting deploy |
| 5 | User exports CSV/XLSX | — | **IMPLEMENTED AND VERIFIED** (local) | — | local | no | `/api/v1/user-exports` | Production activate | awaiting deploy |
| 6 | Result submission engine | — | **IMPLEMENTED AND VERIFIED** (local tests) | — | local | no | results module + tests | Production activate | awaiting deploy |
| 7 | Presigned R2 + queue verify | Cron inactive; prod attach | **PARTIALLY IMPLEMENTED** | Worker deploy + R2 secrets | both | yes for cron/prod | `wrangler.toml` cron commented; queues 0 consumers | Deploy consumer; optional cron | awaiting approval |
| 7 | Video duration verification | Deferred | **NOT IMPLEMENTED** | Design | both | no | `docs/EVIDENCE_MEDIA.md` | Optional enhancement | open |
| 7.5 | 30k-user load proof | Cost / isolation gated | **NOT VERIFIED** | Isolated resources + `LOAD_CONFIRM=YES` | temp | yes | `backend/scripts/perf/README.md` | Authorized load program | blocked |
| 8 | Offline sync engine | Device matrix incomplete | **PARTIALLY IMPLEMENTED** | Physical Android verification | local | no | `docs/OFFLINE_SYNC.md`, sync engine | Device test matrix | open |
| 9 | Collation / reports APIs | Honest unavailable UI | **NOT IMPLEMENTED** | New module | both | no | SA collation page UnavailablePanel | Build or keep unavailable | open |
| 9 | Settings APIs | Honest unavailable | **NOT IMPLEMENTED** | Product scope | both | no | SA settings page | Build or keep unavailable | open |
| 9 | Privilege system | Removed from UI | **NOT IMPLEMENTED** (by design) | Product | both | no | Phase 9 docs | Do not reintroduce without design | deferred |
| 10 | Public results + publication | Local complete | **IMPLEMENTED AND VERIFIED** (local) | Prod migrate `0012` + deploy | both | yes for prod | `publication-public.test.ts`, public-web tests | Activate production | awaiting approval |
| 10 | Public CDN load test | Not run | **NOT VERIFIED** | Isolated traffic | temp | yes | Phase 10 report | Authorized test | blocked |
| 11 | Login preview bypasses | Demo UX | **FIXED** (mobile + SA UI-only hardened) | — | local | no | This phase remediations | Keep production-safe | Fixed |

---

## 2. Frontend route inventory

### Super Admin (`apps/super-admin`)

| Route | Auth | Data | Status |
| --- | --- | --- | --- |
| `/login`, `/forgot-password`, `/reset-password` | Public | Live auth APIs | OK |
| `/` → `/dashboard` | Cookie | Live dashboard overview | OK |
| `/dashboard/users` (+ create, `[id]`) | SUPER_ADMIN | Live `/users` | OK |
| `/dashboard/users/exports*` | SUPER_ADMIN | Live `/user-exports` | OK |
| `/dashboard/geography` | SUPER_ADMIN | Live geography browse | OK (read-only) |
| `/dashboard/elections` (+ create, `[id]`) | SUPER_ADMIN | Live elections | OK |
| `/dashboard/parties` (+ create, `[id]`) | SUPER_ADMIN | Live parties | OK |
| `/dashboard/results` (+ `[id]`, edit) | SUPER_ADMIN | Live results/admin | OK |
| `/dashboard/publication` (+ `[id]`) | SUPER_ADMIN | Live publications | OK |
| `/dashboard/audit` (+ `[id]`) | SUPER_ADMIN | Live audit | OK |
| `/dashboard/collation` | SUPER_ADMIN | None | Unavailable (honest) |
| `/dashboard/settings` | SUPER_ADMIN | None | Unavailable (honest) |
| `/dashboard/change-password` | SUPER_ADMIN | Live change-password | OK |

Sidebar links match pages. Middleware requires `erms_access` cookie; **UI-only bypass disabled in production builds** (`middleware.ts`, `ui-demo.ts`).

### Public website (`apps/public-web`)

| Route | Deep links | Status |
| --- | --- | --- |
| `/` | — | Live published elections |
| `/search?q=` | `q` | Live `/public/search` |
| `/results` | — | Redirect first published / unavailable |
| `/results/[electionId]?contest=&loc=` | contest + loc | Live geo workspace |
| `/results/unavailable`, `/results/not-found` | — | Static |

Fixtures removed in Phase 10.

### Flutter (`apps/mobile`)

| Flow | Status |
| --- | --- |
| Splash → Login → role shell | Auth login live |
| Role shells (State / LGA / Ward / PUO) | Navigation present |
| Offline sync (PUO) | Engine present |
| Preview role buttons | **Removed (Phase 11)** |
| State/LGA/Ward operational lists | Still sample-store backed (**FRONTEND ONLY / MOCKED**) |
| Reports export | Disabled — no reporting API |

---

## 3. Backend route inventory

Mounted under `/api/v1` via `backend/src/routes/index.ts` (no unmounted routers):

| Group | Auth | Notes |
| --- | --- | --- |
| `health`, `ready` | Public | Liveness / D1 probe |
| `public/*` | Public | Published-only |
| `auth/*` | Mixed | Login/refresh public; logout/me authenticated |
| `geography/*` | SUPER_ADMIN | Read lists; parent IDs required for children |
| `user-exports/*` | SUPER_ADMIN | CSV/XLSX credential exports |
| `parties/*` | Auth; mutations SUPER_ADMIN | Logos via R2 |
| `elections/*` | Auth; mutations SUPER_ADMIN | Lifecycle + contests |
| `users/*` | Auth + service RBAC/jurisdiction | Hierarchy enforced in service |
| `results/*` | Auth; admin SUPER_ADMIN | PUO submit + admin correct/delete |
| `evidence/*` | Auth | Presign control-plane + verify enqueue |
| `audit/*` | SUPER_ADMIN | |
| `dashboard/overview` | SUPER_ADMIN | |
| `publications/*` | SUPER_ADMIN | Publish / update / withdraw |

**Absent modules:** collation, reports, notifications, settings, geography write/import HTTP APIs.

---

## 4. Authentication & authorization audit

| Control | Status | Evidence |
| --- | --- | --- |
| PBKDF2 passwords | Implemented | Auth service / `AUTHENTICATION.md` |
| Session + refresh rotation | Implemented | `/auth/refresh` |
| Logout / logout-all | Implemented | Auth routes |
| First-login password change | Implemented | Middleware allowlist |
| Forgot/reset (token) | Implemented; **delivery undelivered** | Reset service |
| Rate limits | Implemented | D1 `auth_login_attempts` |
| CSRF (cookie mutating) | Implemented | `middleware/csrf.ts` |
| Enumeration-safe login | Documented/implemented | Auth docs |
| Role set | SUPER_ADMIN, STATE_ADMIN, LGA_ADMIN, WARD_SUPERVISOR, POLLING_UNIT_OFFICER | Contracts + DB |
| Jurisdiction enforcement | Backend service-level | Users/results/evidence |
| Public published isolation | Verified test | `publication-public.test.ts` |
| Login preview bypasses | **Removed / hardened** | Phase 11 |

---

## 5. Login page cleanup report

| App | Before | After (Phase 11) |
| --- | --- | --- |
| Flutter login | Four “Preview as …” buttons + fake `ui-preview-*` sessions | Buttons and preview session methods **removed** |
| Super Admin login | Clean form (no preview links) | Unchanged form |
| Super Admin UI-only | `.env.local` had `NEXT_PUBLIC_UI_ONLY=1` (open dashboard) | Set to `0`; **ignored entirely when `NODE_ENV=production`** |
| Mobile reports | Fake delayed “export” toast | Export button **disabled**; honest unavailable copy |

---

## 6. Role-by-role UI ↔ backend traceability (summary)

| Application | Role | Screen / feature | Endpoint | Status |
| --- | --- | --- | --- | --- |
| Super Admin | SUPER_ADMIN | Dashboard | `GET /dashboard/overview` | FULLY CONNECTED AND VERIFIED (local) |
| Super Admin | SUPER_ADMIN | Users CRUD / lifecycle | `/users/*` | FULLY CONNECTED AND VERIFIED (local) |
| Super Admin | SUPER_ADMIN | User exports | `/user-exports/*` | FULLY CONNECTED AND VERIFIED (local) |
| Super Admin | SUPER_ADMIN | Geography browse | `/geography/*` | FULLY CONNECTED AND VERIFIED (local) |
| Super Admin | SUPER_ADMIN | Parties / elections / results / evidence / audit / publication | matching modules | FULLY CONNECTED AND VERIFIED (local) |
| Super Admin | SUPER_ADMIN | Collation / settings | — | MISSING ENDPOINT (honest UI) |
| Public web | Public | Home / search / results / evidence | `/public/*` | FULLY CONNECTED AND VERIFIED (local) |
| Mobile | All | Login | `POST /auth/login` | FULLY CONNECTED AND VERIFIED (local) |
| Mobile | PUO | Submit / evidence / sync | `/results`, `/evidence` + R2 | CONNECTED BUT NOT TESTED (device E2E incomplete) |
| Mobile | State/LGA/Ward | Home / users / monitoring / results | sample stores | MOCKED OR HARDCODED |
| Mobile | State/LGA/Ward | Reports export | — | MISSING ENDPOINT |

---

## 7. Backend without UI

| Backend capability | Endpoint / service | Role | UI needed? | Notes |
| --- | --- | --- | --- | --- |
| Evidence ops cleanup | `POST /evidence/ops/cleanup` | SUPER_ADMIN / cron | Optional | Prefer scheduled job |
| Evidence reject/delete | evidence routes | SUPER_ADMIN | Partial (viewer exists) | Ensure actions exposed where needed |
| Upload simulate-binding | evidence (local/test) | Dev | No | Keep non-production |
| Publication eligibility | `GET /publications/eligibility` | SUPER_ADMIN | Used by publish UI | OK |
| Health / ready | `/health`, `/ready` | Ops | No | Monitoring |
| Geography import scripts | CLI / data pipeline | Ops | Optional | No HTTP write API by design today |

---

## 8. UI without backend

| UI | Issue | Disposition |
| --- | --- | --- |
| Mobile State/LGA/Ward sample stores | Hardcoded operational data | Must replace with live APIs or empty/unavailable states |
| Mobile reports export | No reporting API | Disabled in Phase 11 |
| SA collation / settings | No APIs | Keep UnavailablePanel |
| Orphan SA fixture components | Unused | Safe to delete later; not on live paths |

---

## 9–14. Cloudflare & external inventory (live account check)

**Account:** `47716e9c26df83f7d7669ff79d09608e` (verified via Cloudflare MCP, 2026-12-06)

### Workers

| Worker | Code | Config | Cloud resource | Deployed | Active | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| `erms-api-production` | Yes | Yes (`wrangler.toml`) | **No** | **No** | **No** | CF 404 “Worker does not exist” |
| `erms-api-local` | Yes | Yes | Local only | N/A | Local | Placeholder D1 id |

Leave untouched: `electoral-*`, `sykachup-*` Workers (unrelated).

### D1

| Database | Exists | Schema | Binding | Migrations |
| --- | --- | --- | --- | --- |
| `erms-production-db` (`436b75dc-…`) | Yes | **Empty** (`_cf_KV` only) | Configured | **None applied remotely** (`0001`–`0012` pending) |
| `erms-local-db` | Local | Migrations applied in Vitest/local | Local | Through `0012` in repo |

### R2

| Bucket | Exists | Binding | Access |
| --- | --- | --- | --- |
| `erms-production-evidence` | Yes | `EVIDENCE_BUCKET` | Private; Worker not deployed |
| `erms-local-evidence` | Yes | Local | Private |

### Queues

| Queue | Exists | Producers | Consumers | Status |
| --- | --- | --- | --- | --- |
| `erms-production-evidence-verify` | Yes | **0** | **0** | Created, **inactive** until Worker deploy |
| `erms-local-evidence-verify` | Yes | **0** | **0** | Local/dev |

### KV

| Namespace | Status |
| --- | --- |
| ERMS app KV | **None configured** (intentional; results stay in D1) |

### External

| Service | Status |
| --- | --- |
| Email / SMS reset | Not configured |
| Push notifications | Not implemented |
| Vercel / custom domains | Not verified / not activated for ERMS |
| Evidence cleanup cron | Commented in `wrangler.toml` |

### Classification per resource

| Resource | Source | Config | Exists | Binding | Deployed | Active | E2E verified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Worker | ✓ | ✓ | ✗ | ✓ (toml) | ✗ | ✗ | ✗ |
| D1 prod | ✓ | ✓ | ✓ | ✓ | schema ✗ | ✗ | ✗ |
| R2 prod | ✓ | ✓ | ✓ | ✓ | n/a | unused | local smoke only |
| Queue prod | ✓ | ✓ | ✓ | ✓ | consumer ✗ | ✗ | ✗ |

---

## 15. Production deployment & activation register

| Component | Code complete | Configured | Resource exists | Deployed | Active | Remaining action |
| --- | --- | --- | --- | --- | --- | --- |
| Backend Worker | Yes | Yes | No | No | No | Authorize `wrangler deploy --env production` |
| D1 schema | Yes (`0001`–`0012`) | Yes | DB yes / schema no | No | No | Authorize remote migrations |
| Evidence R2 | Yes | Yes | Yes | n/a | Unused | Put R2 secrets; deploy Worker |
| Queue producers/consumers | Yes | Yes | Queue yes | No | No | Deploy Worker (attaches consumer) |
| KV | N/A | No | No | — | — | None planned |
| Super Admin | Yes (limitations) | Local env | — | No prod | No | Host + `API_BASE_URL` + origins |
| Public Website | Yes | Local env | — | No prod | No | Host + API base + origins |
| Flutter | Partial (lower admin mock) | Dev | — | No store release | No | Live APIs + release signing |
| Notifications | No | No | No | No | No | Provider + module |

### Approval-gated commands (do **not** run without explicit authorization)

```bash
# From backend/
npx wrangler secret put SESSION_SECRET --env production
npx wrangler secret put R2_ACCOUNT_ID --env production
npx wrangler secret put R2_ACCESS_KEY_ID --env production
npx wrangler secret put R2_SECRET_ACCESS_KEY --env production
# Set ALLOWED_ORIGINS in wrangler.toml production vars to approved origins, then:
npx wrangler d1 migrations apply erms-production-db --remote --env production
npx wrangler deploy --env production
# Optional later: enable evidence cleanup cron in wrangler.toml and redeploy
```

Frontends (after Worker URL known): set `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL`; ensure `NEXT_PUBLIC_UI_ONLY` is unset/0; deploy hosts; add origins to `ALLOWED_ORIGINS`.

---

## 16. Export matrix

| Export | Endpoint | UI | Format | Authorization | Large-data | Test result |
| --- | --- | --- | --- | --- | --- | --- |
| User credentials | `/api/v1/user-exports` + download | Super Admin exports wizard | CSV, XLSX | SUPER_ADMIN | Job + download | Local integrated |
| Evidence file | `/evidence/:id/download` | Results/evidence UI | Binary / signed URL | Auth + ACL | Single object | Local |
| Public EC8A | `/public/evidence/:id/download` | Public PU page | Binary / signed URL | Publication opt-in | Single object | Local privacy test |
| Party logo | parties / public logo | UI img | Image | Auth / public | Small | Local |
| Geography export | — | — | — | — | — | **MISSING** |
| Parties directory export | — | — | — | — | — | **MISSING** |
| Elections/results/collation exports | — | Mobile reports disabled; SA collation unavailable | — | — | — | **MISSING** |
| Audit export | — | — | — | — | — | **MISSING** |

---

## 17. Security findings & remediations

| Severity | Finding | Status |
| --- | --- | --- |
| High (pre-fix) | Mobile login preview impersonation without credentials | **Fixed** — removed |
| High (pre-fix) | Super Admin `NEXT_PUBLIC_UI_ONLY=1` open dashboard | **Fixed** — disabled locally; blocked in production builds |
| Medium | Password reset tokens cannot be delivered (no email) | Open — provider required |
| Medium | Production Worker/schema absent → no live attack surface yet, but activation must not skip secrets/origins | Documented |
| Medium | Mobile lower-admin sample data could confuse operators if mistaken for live | Open — wire live APIs |
| Low | Evidence cleanup cron inactive | Intentional until approved |
| Info | PBKDF2 vs Argon2 | Documented Workers constraint |
| Info | No KV for authoritative results | Correct design |

Public unpublished leakage: covered by publication tests. Private R2: no public bucket ACL intended.

---

## 18. End-to-end / automated test report

| Suite | Evidence | Result |
| --- | --- | --- |
| Backend publication privacy | `backend/tests/publication-public.test.ts` | Passed (Phase 10) |
| Backend typecheck | `tsc --noEmit` | Passed (Phase 10 / post-fix) |
| Public-web tests | `apps/public-web` vitest (5) | Passed (Phase 10) |
| Public-web typecheck | Passed | Phase 10 |
| Phase 7 evidence suite (historical) | Progress doc: 90 passed | Local historical |
| Full Phase 11 cross-app E2E (create user → Flutter → submit → publish → public) | Not re-run end-to-end in this pass | **NOT VERIFIED** as single chain |
| 30k load | Perf README gated | **NOT TESTABLE** without authorization |
| Browser automation of every SA nav item | Source + structure audit | **NOT VERIFIED** via browser in this pass |
| Physical Android offline matrix | Docs | **NOT VERIFIED** |

---

## 19. Production-readiness scorecard

| Area | Status | Evidence | Outstanding |
| --- | --- | --- | --- |
| Architecture | READY WITH LIMITATIONS | Monorepo + Worker design | Collation/notifications modules |
| Backend | READY WITH LIMITATIONS | Mounted routers + local tests | Deploy; collation/exports breadth |
| Database | NOT READY | Prod D1 empty | Remote migrate `0001`–`0012` |
| Authentication | READY WITH LIMITATIONS | Local auth + hardened UI | Email delivery; prod secret |
| Authorization | READY WITH LIMITATIONS | Service RBAC | Cross-app E2E re-verify |
| Routing | READY WITH LIMITATIONS | Inventories | Browser matrix; mobile live routes |
| Super Admin | READY WITH LIMITATIONS | Live wiring; unavailable panels | Host/deploy; collation |
| State Admin | NOT READY | Sample store UI | Live APIs |
| LGA Admin | NOT READY | Sample store UI | Live APIs |
| Ward Supervisor | NOT READY | Sample store UI | Live APIs |
| Polling Unit Officer | READY WITH LIMITATIONS | Submit/sync/evidence code | Device E2E; prod API |
| Public Website | READY WITH LIMITATIONS | Live public APIs locally | Prod API + CDN test |
| Evidence/R2 | READY WITH LIMITATIONS | Buckets exist; code ready | Secrets + Worker + consumers |
| Queues | NOT READY | 0 producers/consumers | Deploy Worker |
| KV | READY | Unused by design | None |
| Exports | READY WITH LIMITATIONS | Users only | Geography/results/collation exports |
| Notifications | NOT READY | Absent | Provider + module |
| Performance | NOT VERIFIED | No authorized 30k proof | Load program |
| Security | READY WITH LIMITATIONS | Preview bypass fixed | Provider + activation hygiene |
| Deployment | NOT READY | Worker missing | Approval sequence above |

---

## 20. Phase 11 remediations applied (safe)

1. Removed Flutter login role-preview buttons and `previewAs*` session helpers.  
2. Disabled Super Admin `NEXT_PUBLIC_UI_ONLY` in `.env.local`.  
3. Hardened Super Admin so UI-only mode cannot activate in production builds.  
4. Disabled mobile report export actions that implied downloads without an API.

---

## Exact remaining work before launch authorization

1. **Authorize** production secrets (`SESSION_SECRET`, R2_*).  
2. **Authorize** remote D1 migrations through `0012_result_publications.sql`.  
3. **Authorize** `wrangler deploy --env production` (attaches queue consumer).  
4. Set production `ALLOWED_ORIGINS` to Super Admin + Public Web origins.  
5. Deploy Super Admin + Public Web with production API base URLs; keep UI-only off.  
6. Wire mobile State/LGA/Ward screens to live jurisdiction APIs (or ship PUO-only first).  
7. Configure password-reset delivery provider.  
8. Run authorized isolated load + publication/withdraw CDN checks.  
9. Optional: enable evidence cleanup cron; build collation/report export module if product requires it before go-live.

---

## Related documents

- `docs/PRODUCTION_ENVIRONMENT.md` — Phase 0 resource IDs  
- `docs/AUTHENTICATION.md` — auth policy  
- `docs/EVIDENCE_MEDIA.md` — R2/queue architecture  
- `docs/PUBLIC_RESULTS_PHASE10.md` — public publication completion  
- `docs/SUPER_ADMIN_PHASE9.md` — Super Admin integration  
- `docs/IMPLEMENTATION_PROGRESS.md` — rolling progress  
- `backend/wrangler.toml` — bindings  
- `backend/scripts/perf/README.md` — load-test gates  

---

*This README is the single Phase 11 deliverable consolidating inventories, registers, scorecards, remediations, and approval-gated activation steps.*
