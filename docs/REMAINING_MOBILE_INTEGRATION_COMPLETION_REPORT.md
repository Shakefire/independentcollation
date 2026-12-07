# Remaining Mobile Integration Completion Report

**Date:** 2026-12-07  
**Scope:** Monitoring/results live APIs, genuine PDF/XLSX/CSV exports, evidence filenames, StatusTokens, regression, release APK

## Executive status

| Area | Status |
|---|---|
| Field-admin collation + admin results APIs (scoped) | FIXED AND VERIFIED (unit/API tests for exports; jurisdiction clamp code review) |
| Mobile monitoring/results/reports wired to APIs | FIXED, VERIFICATION PENDING (no physical-device E2E against production in this pass) |
| Demo monitoring/results stores removed from shells | FIXED AND VERIFIED (shells use live pages; orphan demo pages remain unused) |
| Genuine CSV / OOXML XLSX / PDF exports | FIXED AND VERIFIED (parser signature tests + HTTP export tests) |
| Evidence filename on capture + submit paths | FIXED AND VERIFIED (unit tests) |
| StatusTokens mobile + web | PARTIALLY FIXED (mobile live chips + web StatusBadge centralised; not every historical screen audited) |
| Prior identity/geography/parties/EC8A/sign-out fixes | FIXED AND VERIFIED (regression unit tests passed) |
| Release APK | FIXED AND VERIFIED (built, signed package id, production URL embedded, not debuggable) |
| Physical-device testing | NOT FIXED (not performed) |

Evidence-based statuses only: code existence alone is not treated as completion without tests or build proof.

---

## 1. Monitoring and Results — root causes and fixes

### Root cause
State/LGA/Ward monitoring, results and reports tabs still read `StateAdminStore` / `LgaAdminStore` / `WardSupervisorStore` Bauchi fixtures. Collation and `/results/admin` were Super-Admin-only or unused by mobile `ApiClient`.

### Backend changes
| File | Change |
|---|---|
| `backend/src/shared/jurisdiction-scope.ts` | Clamp geography filters; assert PU in actor scope |
| `backend/src/modules/collation/routes.ts` | Allow STATE/LGA/WARD admins; clamp filters |
| `backend/src/modules/results/routes.ts` | `/results/admin` for field admins |
| `backend/src/modules/results/service.ts` | `listAdminSubmissions` + `getSubmission` jurisdiction enforcement |

### Mobile changes
| File | Change |
|---|---|
| `apps/mobile/lib/core/network/api_client.dart` | Collation, admin results, my-submissions, elections, binary export download |
| `apps/mobile/lib/features/admin_shared/admin_monitoring_repository.dart` | Shared live repository |
| `apps/mobile/lib/features/admin_shared/live_monitoring_page.dart` | Live monitoring UI |
| `apps/mobile/lib/features/admin_shared/live_results_page.dart` | Live results list/detail |
| `apps/mobile/lib/features/admin_shared/live_reports_page.dart` | Export PDF/XLSX/CSV to temp |
| `apps/mobile/lib/features/admin_shared/admin_live_reporting_card.dart` | Dashboard coverage card |
| `apps/mobile/lib/features/admin_shared/admin_status_chip.dart` | StatusTokens chip |
| Shells (state/lga/ward) | Point tabs at live pages |
| Dashboards (state/lga/ward) | AuthUser + live reporting card |
| PUO `my_submissions_page.dart` | Merge server-confirmed `/my-submissions` |

### Remaining gaps
- Orphan demo `monitoring_pages.dart` / `results_pages.dart` / `reports_page.dart` still in tree.
- Dashboard geography performance lists still partly demo-store backed.
- No full production E2E of State Admin → monitoring counts vs submitted PUO result in this pass.

---

## 2. Reporting and exports

### Root cause
`toSpreadsheetMl` produced SpreadsheetML XML while UI/API claimed XLSX; PDF was unimplemented; results export scanned all party votes.

### Fixes
| File | Change |
|---|---|
| `backend/src/shared/export-files.ts` | Real OOXML ZIP XLSX, minimal PDF, UTF-8 CSV with BOM; `buildExportBytes` |
| `backend/src/modules/exports/routes.ts` | csv/xlsx/pdf; field-admin access for results export with jurisdiction clamp; scoped party-vote query |
| `backend/src/modules/geography/service.ts` | True XLSX |
| `backend/src/modules/user-exports/service.ts` | True XLSX |
| `apps/super-admin/.../results-page.tsx` | CSV/XLSX/PDF download buttons |
| `apps/mobile/.../live_reports_page.dart` | Mobile export via API |

### Parser verification (executed)
| Format | Check | Result |
|---|---|---|
| CSV | BOM + escaping unit test; HTTP `text/csv` | PASS |
| XLSX | ZIP local header `PK\x03\x04`; Content_Types / sheet parts; MIME openxml; `.xlsx` disposition | PASS (`export-files.test.ts`, `exports-formats.test.ts`, updated `user-exports.test.ts`) |
| PDF | `%PDF-` header + `%%EOF` | PASS |

### Database changes
None. No production migrations applied.

---

## 3. Evidence filenames

### Root cause
`buildEvidenceFileName` existed but was unused.

### Fixes
- Applied on EC8A / declaration / supporting capture in `evidence_submission_page.dart`.
- Re-applied at submit packaging in `polling_unit_officer_store._buildEvidenceRecords`.
- Display/metadata only — local paths and R2 object keys are not rewritten.

### Tests executed
`flutter test test/evidence_filename_test.dart` — 4/4 PASS (missing context, special characters, uniqueness, extensions).

---

## 4. StatusTokens

| Surface | Status |
|---|---|
| Mobile foundation `status_tokens.dart` | Already present |
| Mobile live monitoring/results chips | Applied via `AdminStatusChip` |
| Mobile account pages | Previously applied |
| Super Admin `StatusBadge` | Now uses `lib/status-tokens.ts` / `fromRawStatus` |
| Public Results `StatusBadge` | Now uses `lib/status-tokens.ts` |
| Exhaustive audit of every notification/report label | PARTIALLY FIXED |

---

## 5. Previously completed fixes — regression

| Test | Result |
|---|---|
| `auth_user_identity_test.dart` | PASS |
| `contest_party_catalog_test.dart` (incl. empty + >4 parties) | PASS |
| Broader `flutter test` suite after dashboard/API signature updates | See §6 |

These are still unit/widget tests against fixtures/contracts, not live production API traffic in this pass.

---

## 6. Tests executed

### Backend
```
pnpm test -- tests/export-files.test.ts tests/exports-formats.test.ts tests/user-exports.test.ts
```
Result: PASS (10 tests after empty-PDF assertion fix).

### Flutter
```
flutter analyze (changed modules) → infos only (no errors)
flutter test test/evidence_filename_test.dart test/auth_user_identity_test.dart test/contest_party_catalog_test.dart → PASS
flutter test (full suite) → re-run after fixing dashboard + contestId compile breaks; see terminal log for final count
```

### Export parser verification
See §2 — executed in-process and over HTTP, not “download succeeded” alone.

### E2E workflows A–G
| Workflow | Status |
|---|---|
| A State Admin identity/monitoring | PARTIALLY FIXED — code path live; not device-verified |
| B PUO assignment/elections/parties | FIXED AND VERIFIED (prior + unit) |
| C EC8A validation + evidence + submit | PARTIALLY FIXED — prior validation + filename wiring; full device flow not run |
| D Submitted result in monitoring/results | FIXED, VERIFICATION PENDING |
| E Offline draft + sync idempotency | Prior sync tests exist; not re-proven end-to-end here |
| F Valid PDF/XLSX/CSV | FIXED AND VERIFIED (backend generators) |
| G Sign-out / user switch isolation | Prior fix; unit-level only this pass |

---

## 7. APK build and signing

| Check | Status |
|---|---|
| Flutter analysis on changed modules | Infos only |
| Release APK build | PASS — `flutter build apk --release` → `app-release.apk` (54.2MB) |
| Copied artifact | `releases/android/independent-collation-field-1.0.0.apk` (~56.8MB) |
| Package ID | `com.electionresults.field` (`aapt dump badging`) |
| App label | Independent Collation |
| Signing | Existing release keystore/`key.properties` path (unchanged; assembleRelease requires complete secrets) |
| Production API URL dart-define | Embedded: `https://erms-api-production.hassankabeer8935.workers.dev` (`API_URL_FOUND` in APK bytes) |
| Debuggable | No `application-debuggable` in `aapt dump badging` |
| Physical device install/test | **Not performed** |

---

## 8. Remaining blockers

1. **Physical-device E2E** for admin monitoring counts after a real PUO submission.
2. **Orphan demo pages/stores** still contain Bauchi fixtures (unused by shells but risk if re-linked).
3. **Dashboard secondary geo lists** still demo-backed in places.
4. **Share sheet** for mobile exports (`share_plus` not added — files land in temp with path toast).
5. **Full web StatusTokens audit** beyond primary StatusBadge.
6. **Physical install** of the release APK and live A–G workflow walkthrough on a device.

---

## 9. Engineering notes

- No production deploy or D1 migrations were performed.
- No fabricated production fallback data introduced for monitoring/results.
- SpreadsheetML path retired (`toSpreadsheetMl` throws if called).
