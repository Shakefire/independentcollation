# Phase 9 — Super Admin Platform Integration

Phase 9 is a completion and integration phase for the existing Next.js Super Admin app. It does **not** rebuild the UI.

## What shipped

- Live authentication: login, logout, refresh, session restore, first-login password change, forgot/reset password pages.
- Live modules: dashboard, users (CRUD lifecycle + reset + exports), parties, elections, results (view/correct/delete/history), evidence viewer, audit history, geography browse.
- Honest unavailable states for collation, publication and settings (no mock operational data).
- BFF `/api/backend/[...path]` proxy with refresh handling, multipart logo upload support, and public auth reset paths.
- Backend endpoints for admin results listing, audit browsing and dashboard overview.

## How to run locally

1. Configure `apps/super-admin/.env.local` with `API_BASE_URL` (leave `NEXT_PUBLIC_UI_ONLY` unset).
2. Run the backend Worker and Super Admin app.
3. Sign in with a Super Admin account created via `pnpm db:create-super-admin`.

## Acceptance notes

- Do not calculate national coverage against all PUs when an election has scoped coverage — dashboard overview derives expected PUs from coverage.
- Do not load all polling units in one request — geography PU list requires `wardId`.
- Publication and collation remain blocked until dedicated APIs exist.
- Deploy, commit, push and production migrations require explicit authorization.
