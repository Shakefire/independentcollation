# Critical System-Wide Audit and Repair Report

**Date:** 2026-12-07  
**Scope:** Independent Collation — all five roles; Flutter field app; Worker/D1 API; Super Admin / Public Results reviewed for related ownership paths  
**Production actions:** none (no deploy, push, D1 mutation, or migration apply)

## 1. Root causes of reported defects

| Defect | Root cause | Fix |
|---|---|---|
| Cross-account local data mixing | Drafts stored under a single SharedPreferences key with no `ownerUserId`; SQLite sync queue not filtered by authenticated user | Partition prefs by immutable user id; stamp `ownerUserId` on drafts; SQLite schema v3 `owner_user_id`; sync tick/ops scoped to bound owner |
| Password / login UX | Auth failures navigated to a separate `ErrorView` / `OfflineView` page; password not cleared after success | Keep errors inline on the login form; clear password after successful login; loading/retry on the same screen |
| EC8A too strict during entry | `_saveDraft` always required complete fields + ballot reconciliation | Soft partial save for drafts; full validation only on Continue / submit path |
| Save and Exit stuck | Incomplete forms failed validation before persist; exit lived behind a dialog that never appeared when validation failed | Soft save + dedicated **Save and Exit** that persists then pops only after success |
| Parties not loading / empty | Controllers built once in `initState` before catalog refresh; API errors swallowed as empty contest lists | Reload parties on page open with loading/error/retry; eligible contest listing no longer swallows unexpected backend errors |
| Result submission blockers (identity path) | Offline confirm/sync could process another account’s queued ops after account switch | Ownership checks on `confirmForSync`, submit handler, and owner-scoped due ops |

## 2. Additional data-sharing vulnerabilities discovered

1. **Global draft prefs key** — any later login on the same device could see prior officers’ drafts.
2. **In-memory store not rebound on account switch** — `_loaded` prevented reload; previous drafts stayed visible until restart.
3. **Offline sync queue shared** — `dueOperations()` returned all users’ ops; a later session could upload another user’s pending result with the new token (backend would usually reject wrong PU, but ownership was wrong and dangerous).
4. **Admin monitoring** — server-side jurisdiction clamp already present for collation/exports/admin submission browse; no name-based ownership keys found for results. PUO detail access correctly requires `submittedByUserId` + assigned PU.

## 3. Roles and features audited

| Role | Backend jurisdiction | Private drafts | Admin visibility of subordinates | Notes |
|---|---|---|---|---|
| SUPER_ADMIN | Unscoped admin | N/A (web) | System-wide | Soft-delete / correct remain Super Admin only |
| STATE_ADMIN | Forced to assigned state | N/A | Within state | `clampGeoFilterToActor` + `assertPuInActorScope` |
| LGA_ADMIN | Forced to assigned LGA | N/A | Within LGA | Same |
| WARD_SUPERVISOR | Forced to assigned ward | N/A | Within ward | Same |
| POLLING_UNIT_OFFICER | Assigned PU only; submit derives PU from actor | Owner-partitioned local drafts | Own submissions via `listMySubmissions` | Fixed local isolation + soft EC8A |

Also audited: evidence upload ownership, result get/list, eligible contests/parties, login session storage (tokens only — no password persistence found in secure storage keys).

## 4. Files and modules changed

### Flutter
- `apps/mobile/lib/features/polling_unit_officer/models/polling_unit_officer_models.dart`
- `apps/mobile/lib/features/polling_unit_officer/data/polling_unit_officer_store.dart`
- `apps/mobile/lib/features/polling_unit_officer/presentation/results_entry_page.dart`
- `apps/mobile/lib/features/polling_unit_officer/presentation/my_submissions_page.dart`
- `apps/mobile/lib/features/polling_unit_officer/presentation/contest_selection_page.dart`
- `apps/mobile/lib/features/polling_unit_officer/polling_unit_officer_shell.dart`
- `apps/mobile/lib/features/auth/presentation/login_screen.dart`
- `apps/mobile/lib/app.dart`
- `apps/mobile/lib/core/storage/local_database.dart` (schema v3)
- `apps/mobile/lib/core/sync/sync_models.dart`
- `apps/mobile/lib/core/sync/offline_repository.dart`
- `apps/mobile/lib/core/sync/sync_engine.dart`
- `apps/mobile/lib/core/sync/sync_service.dart`

### Backend
- `backend/src/modules/results/service.ts` (eligible election/contest error handling)

### Tests
- `apps/mobile/test/polling_unit_officer_draft_migration_test.dart` (rewritten)
- `apps/mobile/test/login_inline_errors_test.dart` (new)
- `apps/mobile/test/ec8a_save_and_exit_test.dart` (new)
- `apps/mobile/test/offline_sync_test.dart`
- `apps/mobile/test/polling_unit_officer_test.dart`
- `backend/tests/results.test.ts` (same-name PUO isolation case)

## 5. Database changes and migration requirements

### Local SQLite (device)
- Schema version **2 → 3**
- Adds `local_submissions.owner_user_id` (NOT NULL DEFAULT `''`) + index
- Applied automatically on app open via `LocalDatabase.open` — **no production Worker/D1 migration**

### SharedPreferences
- New key pattern: `polling_unit_officer_result_drafts_v2_<userId>`
- Legacy keys migrated by claiming drafts that match the signed-in user’s assigned polling unit / owner id

### Production D1
- **No schema change required** for this repair. Result ownership already uses `submitted_by_user_id`.

## 6. Tests added

- Same-name dual-officer local draft isolation
- Legacy draft migration into owner partitions
- Inline login errors + password clear
- Incomplete EC8A Save Draft / Save and Exit
- Backend same-name PUO submission isolation (403 on foreign detail; absent from `my-submissions`)

## 7. Exact test results

### Flutter (focused)
```
flutter test test/polling_unit_officer_draft_migration_test.dart \
  test/login_inline_errors_test.dart \
  test/ec8a_save_and_exit_test.dart \
  test/offline_sync_test.dart \
  test/polling_unit_officer_test.dart
→ 22 passed
```

### Backend
```
npm test -- --run tests/results.test.ts tests/jurisdiction-scope.test.ts
→ 13 passed (8 results + 5 jurisdiction)
```

### Analyzer
```
flutter analyze (changed packages)
→ 0 errors; info-only lints
```

## 8. Build results

- Production APK / Worker deploy **not run** in this repair (per production safety).
- Local schema upgrade path covered by offline sync tests (schema_version `3`).

## 9. Remaining issues and blockers

1. **Physical submission E2E** still needs a safe open election + PUO credentials on device (earlier device E2E left write paths blocked without authorized test election/creds).
2. **Historical local drafts** without `ownerUserId` are claimed only when polling unit matches the signing-in officer; drafts for other PUs remain in legacy keys until that officer logs in.
3. **Admin offline caches** are API-driven and session-bound; no separate multi-account offline draft store for admin roles (not required for current product).
4. Contests with **zero participating parties** are omitted from eligible lists (by design); Super Admin must configure parties for submission to be possible.
5. Mid-session conflicting multi-role accounts still rely primarily on login-time `resolveOperationalRole` (not re-checked every request) — remaining defense-in-depth item.

### Follow-up from audit agents (applied)

- Submission progress UI now treats `resultAcceptedPendingEvidence` / `complete` (and receipt ids) as success; pending sync is not shown as hard failure.
- `SessionGuard.resumeSync()` is latched via `SyncService.bindOwnerUserId` on login; upload tokens cleared on logout.
- DRAFT elections hidden from non–Super Admin list/detail readers.
- Notification prefs partitioned per user id.

## 10. Physical-device verification still required

- Login failure stays on form; password cleared after success
- Two PUOs (same display name) on one device: drafts/queues do not mix after logout/login
- Incomplete EC8A Save and Exit returns to dashboard/submissions and reopens
- Parties load for a real open contest; retry after network failure
- Full submit with EC8A image + declaration video → server receipt only after Worker 201

## 11. Production actions requiring explicit authorization

1. Ship Flutter build containing schema v3 + prefs partitioning (APK upload / store release)
2. Deploy Worker with eligible-contest error-handling change (non-destructive)
3. Optional: authorize a controlled device E2E against production or staging with a disposable open election

## Definition of done checklist

- [x] Identity isolation for local drafts and sync queue by immutable user id  
- [x] Backend jurisdiction clamp verified + same-name PUO isolation test  
- [x] Passwords not persisted; login errors inline  
- [x] EC8A drafts save incomplete; Save and Exit exits after successful persist  
- [x] Parties load from backend with honest loading/error/retry  
- [x] Submission ownership enforced end-to-end in offline sync path  
- [ ] Physical-device confirmation of full submit (blocked pending authorized test election/credentials)
