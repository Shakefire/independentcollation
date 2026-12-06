# Phase 10 — Public Results Website (completion report)

## Summary

The public website (`apps/public-web`) now reads **only officially published** contest results through unauthenticated `/api/v1/public/*` APIs. Publication is a Super Admin-controlled gate; submitting or closing an election does not publish. Fixture/mock operational data was removed from the public app runtime path.

## 1. Screens audited

| Route | Pre-Phase 10 | Post-Phase 10 |
| --- | --- | --- |
| `/` | Fixture landing | Live published elections + contest picker + search |
| `/search` | Client fixture filter | Server-side `/public/search` |
| `/results` | Fixture redirect | Redirects to first published election or unavailable |
| `/results/[electionId]` | Fixture geo workspace | Live `ResultsWorkspace` (desktop two-panel + mobile sheet) |
| `/results/unavailable` | Static | Unchanged |
| `/results/not-found` | Static | Unchanged |

**Completed / corrected:** homepage, search, election overview + geo drill-down through PU, coverage donut, party table, voter stats, public evidence list, publication-aware unavailable state.

**Removed:** unused fixture modules (`data/published.ts`, `data/geography.ts`) and unused fixture-only result components.

## 2. Backend endpoints reused vs introduced

### Reused (existing modules)

- Elections, contests, geography, results submissions, evidence storage/verification, parties, auth/RBAC for admin publication.

### Introduced (required — none existed)

**Admin publication**

| Method | Path | Why |
| --- | --- | --- |
| GET | `/api/v1/publications` | List publications |
| GET | `/api/v1/publications/eligibility` | Preflight before publish |
| GET | `/api/v1/publications/:id` | Detail + events |
| POST | `/api/v1/publications` | Publish contest |
| POST | `/api/v1/publications/:id/update` | Bump version / flags (cache signal) |
| POST | `/api/v1/publications/:id/withdraw` | Withdraw public access |

**Public read (unauthenticated)**

| Method | Path | Why |
| --- | --- | --- |
| GET | `/api/v1/public/elections` | Published elections only |
| GET | `/api/v1/public/elections/:id` | Election + published contests |
| GET | `/api/v1/public/elections/:id/contests/:contestId/results` | Geo aggregate results |
| GET | `/api/v1/public/.../polling-units/:puId/evidence` | Approved public evidence list |
| GET | `/api/v1/public/evidence/:id/download` | Short-lived / private download |
| GET | `/api/v1/public/search` | Published search |
| GET | `/api/v1/public/parties/:id/logo` | Party logo bytes |

Super Admin BFF proxies `publications` via `/api/backend`.

## 3. Database changes

- Migration `backend/migrations/0012_result_publications.sql` (local/Vitest only until authorized remote apply):
  - `result_publications` (`PUBLISHED` / `WITHDRAWN`, versioning, reporting/evidence flags)
  - `result_publication_events` (`PUBLISH` / `UPDATE` / `WITHDRAW`)

**Not applied to production** without explicit authorization.

## 4. Publication security verification

Automated: `backend/tests/publication-public.test.ts` (passed)

Covers:

1. Unpublished election → public detail **404**
2. Super Admin publish → public list/results **200** with live aggregates
3. Withdraw → public detail **404** again

Rules enforced in service layer:

- Public queries require active `PUBLISHED` row for election/contest
- Aggregation uses only `SUBMITTED` / `CORRECTED` (never `DELETED`)
- Unpublished PUs omitted from child lists (not shown as zero votes)
- Leading party labeled as dataset lead, not automatic official winner declaration

## 5. Evidence privacy verification

- Public evidence defaults **off** (`includePublicEvidence`)
- When enabled: only verified `EC8A_IMAGE`
- Declaration videos never auto-public
- Evidence download responses use `private, no-store` (no public CDN caching of private objects)

## 6. Cache and invalidation strategy

- Public JSON: short `Cache-Control` (`max-age=30`, `s-maxage=60`) + ETag derived from publication `updatedAt`
- Publish / update / withdraw bumps publication version/`updatedAt` so ETags change
- Public-web fetches use `cache: "no-store"` for freshness during exploration; CDN can still honor API headers when proxied
- Evidence downloads: not publicly cacheable

## 7. Performance and load testing

| Item | Result |
| --- | --- |
| Indexed publication lookups | Via publication tables + existing geo/result indexes |
| Pagination | Public elections + search paginated |
| Production-scale / CDN load test | **Not run** — requires authorized isolated resources |
| Synthetic stress vs production users | Not performed |

## 8. Browser / mobile responsiveness

- Desktop: sticky geo nav panel + results main column
- Mobile: current-location bar + bottom-sheet geo selector; stacked result sections
- No automated browser matrix in CI; layout implemented with Tailwind breakpoints (`lg:`)

## 9. Automated test results

| Suite | Result |
| --- | --- |
| `backend` `tests/publication-public.test.ts` | **Passed** (1 test) |
| `backend` `tsc --noEmit` | **Passed** |
| `apps/public-web` `vitest run` | **Passed** (5 tests) |
| `apps/public-web` `tsc --noEmit` | **Passed** |

## 10. Known limitations / unresolved dependencies

- Authorized production-scale public load testing / CDN tuning not executed
- Geography write/import and general collation export remain out of scope
- Production migration `0012` and deploy require authorization
- Party logos require browser reachability to API origin (`ALLOWED_ORIGINS` / CORS)
- Collation admin module remains unavailable (separate from public aggregation)

## 11. Production activation steps (authorization required)

1. Apply `0012_result_publications.sql` to the target D1 database.
2. Deploy Worker with publication + public routes.
3. Point public-web `NEXT_PUBLIC_API_BASE_URL` / `API_BASE_URL` at the Worker.
4. Add public-web origin to `ALLOWED_ORIGINS`.
5. Publish a contest from Super Admin.
6. Verify homepage listing → contest → geo drill-down → PU evidence → withdraw privacy.

## Additional engineering (codebase-aware)

- Public module isolation from admin mutation routes
- Coverage scoped to election coverage definition (not all national PUs by default)
- Super Admin publication UI wired (no fixture publish path for operational screens)
- Implementation progress docs updated for Phase 10
