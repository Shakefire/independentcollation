# Phase 10 — Public Results Website audit

## Existing public-web screens (post-Phase 10)

| Route | Status | Notes |
| --- | --- | --- |
| `/` | Complete (live) | Landing + published election list from public API |
| `/search` | Complete (live) | Server-side published search |
| `/results` | Complete | Redirects to first published election or unavailable |
| `/results/[electionId]` | Complete (live) | Two-panel desktop + mobile sheet; geo drill-down |
| `/results/unavailable` | Static | OK |
| `/results/not-found` | Static | OK |

Fixture modules and unused fixture-only result components were removed after live wiring.

## Backend readiness (post-Phase 10)

| Area | Status |
| --- | --- |
| Elections / contests / geography / results | READY (private/admin) |
| Evidence private storage | READY |
| Publication tables / APIs | READY (local migration `0012`; remote apply needs auth) |
| Public read APIs | READY (`/api/v1/public/*`) |
| Collation admin module | Still absent; public aggregation implemented in public service |

## Approach taken

1. Added publication schema + Super Admin publish/update/withdraw APIs.
2. Added unauthenticated `/api/v1/public/*` read APIs that require an active `PUBLISHED` publication.
3. Aggregate from live non-deleted submissions only while publication is active.
4. Public evidence only when publication opts in and only for verified EC8A images.
5. Replaced public-web fixtures with live public API calls; preserved layouts in `ResultsWorkspace`.
6. Wired Super Admin publication screens to the new admin APIs.

See `docs/PUBLIC_RESULTS_PHASE10.md` for the full completion report.
