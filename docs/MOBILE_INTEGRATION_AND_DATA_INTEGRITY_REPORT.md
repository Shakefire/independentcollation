# Mobile Integration and Data Integrity Report

## Data-flow matrix (from code inspection)

| Screen/workflow | Expected backend endpoint | Actual data source (before → after) | Authorization | Result |
|---|---|---|---|---|
| Login | `POST /api/v1/auth/login` | API | Public | FIXED AND VERIFIED (existing) |
| Current user | `GET /api/v1/auth/me` | Cache only → refresh `/me` on restore/resume | Bearer | FIXED, VERIFICATION PENDING |
| Account details | `/auth/me` fields | Hardcoded Fatima/Hassan fixtures → `AuthUser` | Authenticated | FIXED, VERIFICATION PENDING |
| Geography (PUO assignment) | Auth assignment + geography APIs | Hardcoded Bauchi → `AuthUser` assignment fields | Role-scoped | FIXED, VERIFICATION PENDING |
| Geography (admin pickers) | `/api/v1/geography/*` | Already API-backed for create-user | Clamped | FIXED AND VERIFIED (existing) |
| Active elections | `/results/eligible-elections` | Hardcoded el-gen/el-gov → eligible API | PUO | FIXED, VERIFICATION PENDING |
| Political parties | Contest `contest_parties` via eligible contests/context | Hardcoded 4 Party A–D → API party list for contest | Contest-scoped | FIXED, VERIFICATION PENDING |
| Monitoring (admin) | Collation/dashboard APIs | Still demo stores | SUPER_ADMIN APIs only today | PARTIALLY FIXED / remaining |
| Results browse (admin) | Results list APIs | Still demo stores | Missing field-admin APIs | NOT FIXED |
| User management | `GET /api/v1/users` | Live API; empty → EmptyView | Jurisdiction clamp | FIXED AND VERIFIED (existing empty-state) |
| Reports/exports (mobile) | Export APIs | Stub “Export unavailable” | N/A | NOT FIXED |
| Notifications | `/api/v1/notifications` | Live API | Authenticated | FIXED AND VERIFIED (existing) |
| Result submission | `POST /api/v1/results` + evidence | Fixture contest/party/PU IDs → real IDs from catalog | PUO | FIXED, VERIFICATION PENDING |
| Evidence upload | Evidence upload/complete | Real sync engine | PUO | FIXED AND VERIFIED (existing pipeline) |
| Synchronization | SyncEngine | Real offline queue | PUO | FIXED AND VERIFIED (existing) |
| Sign-out | `POST /auth/logout` + local clear | Immediate UI clear + logout | Authenticated | FIXED, VERIFICATION PENDING |

Production API configured in release bat:
`https://erms-api-production.hassankabeer8935.workers.dev`

## Four-party root cause

Not a UI `.take(4)` limit. Root cause was **hardcoded `partiesByContest` with exactly four Party A–D entries** in `polling_unit_officer_store.dart`, plus fixture contest UUIDs that never matched Super Admin contest configuration.

Fix: load contests and parties from `/api/v1/results/elections/:id/contests` (backend already returns all `contest_parties` with no LIMIT 4). Flutter now renders whatever the contest configuration returns.

## Mock / fixture classification

| Occurrence | Class | Action |
|---|---|---|
| PUO Fatima Bello / Bauchi fixtures | Production UI mock | Removed from identity/jurisdiction/election/party paths |
| State/LGA/Ward admin stores for dashboard/monitoring/results | Production UI mock | Account pages fixed to AuthUser; monitoring/results still mock — remaining work |
| Admin create-user geography | Legitimate API | Kept |
| Mobile test fakes | Test fixture | Kept |
| Backend seed migrations | Dev/test | Kept |

## Files changed (primary)

- `apps/mobile/lib/shared/models/auth_session.dart`
- `apps/mobile/lib/app.dart`
- `apps/mobile/lib/core/network/api_client.dart`
- `apps/mobile/lib/features/polling_unit_officer/data/polling_unit_officer_store.dart`
- `apps/mobile/lib/features/polling_unit_officer/models/polling_unit_officer_models.dart`
- Election/contest/account/results/review pages under PUO
- State/LGA/Ward account pages
- `apps/mobile/lib/core/theme/status_tokens.dart`
- Tests under `apps/mobile/test/`

## Remaining defects

1. Admin monitoring/results/reports still use demo stores (need field-admin scoped APIs or reuse collation with role expansion).
2. Mobile export generation still stubbed; backend “xlsx” is SpreadsheetML not OOXML; no PDF reports.
3. Physical release APK rebuild blocked earlier by host DNS/Java network issues — not re-verified in this pass.
4. Evidence human filenames helper added; not yet wired through every capture path.
