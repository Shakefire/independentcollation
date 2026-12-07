# Final All-Role Device E2E and Release Report

**Date:** 2026-12-07  
**Product:** Independent Collation  
**Scope:** Physical Android validation, demo removal, dashboard geography integrity, StatusTokens, export sharing, jurisdiction security, rebuilt release APK

## 1. Executive status

| Area | Evidence class | Result |
|---|---|---|
| Demo pages/stores removed from production paths | Implemented + Flutter tests | **DONE** |
| Dashboard geography live (breakdown API) | Implemented + unit tests | **DONE** (State overview still uses scoped list APIs; N+1 count walk remains a known perf limitation) |
| StatusTokens primary surfaces | Implemented + unit tests | **DONE** for chips/account/live admin/sync; residual ChoiceChip/filter UI is not status coloring |
| Mobile export share (`share_plus`) | Implemented + build-verified | **DONE** in rebuilt APK; **not** exercised on-device for CSV/XLSX/PDF (no admin account on device) |
| Jurisdiction clamp + export content tests | Unit/API-tested | **PASS** |
| Release APK rebuild + install | Build-verified + installed on device | **PASS** |
| Physical device auth (invalid login, sign-out→login) | Completed on device | **PASS** |
| PUO identity/geography on device | Completed on device (prior session + dumps) | **PASS** (read-only) |
| PUO live EC8A submission (workflow D) | Blocked | **BLOCKED** — no active/safe test election |
| Offline sync to production (workflow F write path) | Blocked / intentionally not executed | **BLOCKED** — local `el-gen` pending draft must not be synced to production |
| State/LGA/Ward admin device E2E (A–C, E) | Blocked | **BLOCKED** — no field-admin credentials available on this machine |
| Super Admin web full E2E | Not re-run this pass | **NOT TESTED** this pass (prior production connectivity documented elsewhere) |
| Cross-user login isolation on device | Partial | Sign-out clears to login (**PASS**); second-role login **BLOCKED** (no second account) |

**Bottom line:** Code and release packaging are ready for field roles; physical-device proof covers installation, invalid login, PUO read-only identity/jurisdiction/sync UI distinction, and sign-out. Full A–G write-path acceptance is blocked by missing admin credentials and the absence of a designated safe test election.

---

## 2. Device

| Item | Value |
|---|---|
| Model | Infinix X6517 (Infinix HOT 70 Pro family) |
| Android | 12 (`SP1A.210812.016`) |
| ABI | `arm64-v8a` |
| ADB serial | `097784033D004799` |
| ADB state | `device` |
| Storage note | Internal userdata reported tight free space during earlier inspection (~few GB class); install still succeeded |
| Destructive actions | None (no wipe/uninstall that clears app data) |

---

## 3. APK installation and release verification

| Check | Result |
|---|---|
| Rebuild command | `flutter build apk --release --dart-define=APP_ENV=production --dart-define=API_BASE_URL=https://erms-api-production.hassankabeer8935.workers.dev` |
| Build result | **PASS** — `√ Built build\app\outputs\flutter-apk\app-release.apk (54.4MB)` |
| Copied path | `releases/android/independent-collation-field-1.0.0.apk` |
| Size / time | 57,004,728 bytes · 2026-12-07 4:19:12 PM |
| Install | `adb install -r` → **Success** (upgrade, data preserved) |
| Package ID | `com.electionresults.field` |
| App label | `Independent Collation` |
| versionName / versionCode | `1.0.0` / `1` |
| Embedded API URL | `https://erms-api-production.hassankabeer8935.workers.dev` (confirmed in `libapp.so`) |
| Embedded public portal | `https://erms-public-web.vercel.app` (confirmed in `libapp.so` + `AppConfig`) |
| Debuggable | `pkgFlags` has **no** `DEBUGGABLE` |
| Signed | PackageSignatures present (`6d021b9`); release keystore via `android/key.properties` |
| Launch after install | Login screen renders Independent Collation branding |

Earlier APK (2:40 PM) was superseded; device now runs the post-cleanup rebuild.

---

## 4. All five roles

| Role | Device E2E | Notes |
|---|---|---|
| `POLLING_UNIT_OFFICER` | **Partial PASS** | Live identity `muhammad adamu ishaq`, PU `pu-15-09-07-009`, Gombe / Nafada / Jigawa / Jolle confirmed on device. No active election. |
| `STATE_ADMIN` | **BLOCKED** | No credentials |
| `LGA_ADMIN` | **BLOCKED** | No credentials |
| `WARD_SUPERVISOR` | **BLOCKED** | No credentials |
| `SUPER_ADMIN` | **NOT TESTED** this pass | Web app; not exercised on Android |

Shell/unit tests still cover navigation chrome for State/LGA/Ward/PUO with injected `AuthUser` (not live device proof).

---

## 5. Workflows A–G

| Workflow | Status | Evidence |
|---|---|---|
| **A** State Admin | **BLOCKED** | No State Admin account available |
| **B** LGA Admin | **BLOCKED** | No LGA Admin account available |
| **C** Ward Supervisor | **BLOCKED** | No Ward Supervisor account available |
| **D** PUO submission | **BLOCKED** | Device showed **NO ACTIVE ELECTION**; no authorized test election/write path used. Did **not** invent production figures. |
| **E** Admin visibility of D | **BLOCKED** | Depends on D + admin accounts |
| **F** Offline sync idempotency | **PARTIAL / BLOCKED write** | Sync UI distinguishes Drafts / Pending Sync / Submitted (**PASS** UI). One local pending `el-gen` draft observed — **Sync Now was not run** against production. Unit tests cover idempotency keys. |
| **G** Sign-out / isolation | **PARTIAL PASS** | Sign-out returns to login; protected UI not retained. Second account switch **BLOCKED** (no other account). Invalid credentials on rebuilt APK show “Unable to sign in…” |

### Device authentication checks

| Check | Status |
|---|---|
| Invalid credentials | **PASS** (dialog: Unable to sign in…) |
| Valid PUO login | **PASS** (earlier in session; identity/geography dumps retained) |
| Session after sign-out | **PASS** — cold start shows login |
| Session restore while logged in | **PASS** earlier (force-stop/reopen while session active) |
| Background/resume | Not separately instrumented beyond force-stop relaunch |
| `/auth/me` refresh | Code path present; not separately logged on device this pass |
| Session expiration | **NOT TESTED** |
| Public Results link target | Configured to `https://erms-public-web.vercel.app` (embedded); on-device browser open not fully captured this pass |

Supporting dumps/screenshots (redact as needed):  
`docs/device-ui.xml`, `device-ui-account.xml`, `device-ui-pu.xml`, `device-ui-sync.xml`, `device-ui-badlogin.xml`, `device-ui-rebuilt.xml`, `device-badlogin.png`, `device-e2e-*.png`

---

## 6. Demo pages and stores removed

Deleted from production tree (shells already pointed at live admin pages):

- `state_admin` / `lga_admin` / `ward_supervisor` `monitoring_pages.dart`, `results_pages.dart`, `reports_page.dart`
- Demo stores: `state_admin_store.dart`, `lga_admin_store.dart`, `ward_supervisor_store.dart`

Live replacements under `apps/mobile/lib/features/admin_shared/`:

- `live_monitoring_page.dart`, `live_results_page.dart`, `live_reports_page.dart`
- `admin_monitoring_repository.dart`, `admin_breakdown_list.dart`, `admin_live_reporting_card.dart`, `admin_status_chip.dart`

---

## 7. Remaining fixture references (intentional)

| Location | Why retained |
|---|---|
| `apps/mobile/test/*` (`Bauchi State`, etc.) | Isolated widget tests injecting `AuthUser` / evidence filename fixtures |
| Docs historical reports | Narrative only |

No production `lib/` demo stores remain. Grep for `Bauchi` under `lib/` after cleanup should be empty or non-fixture incidental text only.

---

## 8. Dashboard geography APIs

| Surface | Data source |
|---|---|
| State/LGA/Ward reporting coverage card | Live collation summary via `AdminMonitoringRepository` |
| Geography performance lists | `collationBreakdown` API (`admin_breakdown_list.dart`) |
| Overview LGA/ward/PU counts | Scoped geography list APIs (client aggregation; **N+1** walk for State Admin overview counts — known limitation, not demo data) |
| PUO dashboard | Auth session + eligible elections API; empty/active election states honest |
| Super Admin web | Existing national DB-backed dashboard (not re-verified on device) |

Failures surface as error/retry — no silent zero fabrication on API failure in the live admin cards/lists.

---

## 9. StatusTokens audit

| Platform | Mapping |
|---|---|
| Mobile | `apps/mobile/lib/core/theme/status_tokens.dart` + `AdminStatusChip` |
| Super Admin / Public web | `src/lib/status-tokens.ts` + `StatusBadge` |

Covered: live monitoring/results, reporting card election status, account Active/status, PUO submissions/sync chips.  
Tests: `apps/mobile/test/status_tokens_test.dart` (known + unknown → neutral).  
Residual: filter `ChoiceChip`s and section labels are not domain status colors.

---

## 10. Mobile export sharing

`live_reports_page.dart`:

1. Downloads binary via API  
2. Rejects empty bytes  
3. Writes temp file with safe name  
4. Opens Android share sheet via `SharePlus.instance.share(ShareParams(...))`

**Build-verified** in rebuilt APK (`share_plus` present in native/lib strings).  
**Device share of CSV/XLSX/PDF:** **NOT TESTED** — requires field-admin login.

Backend export builders + HTTP format tests remain **PASS** (see §13).

---

## 11. Backend jurisdiction security

| Artifact | Result |
|---|---|
| `backend/src/shared/jurisdiction-scope.ts` | Clamp + fail-closed |
| Collation / results admin / exports routes | Field-admin roles allowed with clamp |
| `backend/tests/jurisdiction-scope.test.ts` | **5/5 PASS** (cross-state/LGA/ward + missing assignment) |

Adversarial HTTP matrix against production with real admin tokens: **NOT RUN** (no tokens).

---

## 12. Export content / parser verification

Commands:

```text
cd backend
pnpm exec vitest run tests/export-files.test.ts tests/exports-formats.test.ts tests/jurisdiction-scope.test.ts
```

| Suite | Result |
|---|---|
| `export-files.test.ts` | **5 PASS** (CSV BOM/escaping, OOXML parts, PDF structure, empty tables, **cross-format equivalent content**) |
| `exports-formats.test.ts` | **1 PASS** (HTTP CSV/XLSX/PDF) |
| `jurisdiction-scope.test.ts` | **5 PASS** |

---

## 13. Test commands and results

| Command | Result |
|---|---|
| `cd apps/mobile && flutter test` | **53 PASS** |
| `cd apps/mobile && flutter analyze` | **0 errors** (info-level deprecations only) |
| Backend export + jurisdiction tests above | **PASS** |
| Full backend suite / Next.js production builds | **NOT re-run** in this final packaging pass |

---

## 14. APK summary

| Field | Value |
|---|---|
| Path | `releases/android/independent-collation-field-1.0.0.apk` |
| Package | `com.electionresults.field` |
| Label | Independent Collation |
| API | `https://erms-api-production.hassankabeer8935.workers.dev` |
| Public portal | `https://erms-public-web.vercel.app` |
| Signing | Release upload keystore (not debug) |
| Debuggable | No |

Gradle notes: local Maven proxy (`127.0.0.1:8765`) used for DNS-broken hosts; `lint { checkReleaseBuilds = false }` to avoid `lintVitalRelease` stall.

---

## 15. Remaining blockers

1. **Field-admin credentials** for State / LGA / Ward device workflows A–C, E, and on-device export share.  
2. **Designated safe test election / authorized test record** for PUO workflow D and downstream E.  
3. **Do not sync** existing local `el-gen` pending draft to production without explicit authorization.  
4. State Admin overview geography **N+1** count walk — replace with a single aggregated backend endpoint when authorized.  
5. Session expiration + full Public Portal browser round-trip on device not fully captured.  
6. Full monorepo backend + Next.js CI not re-executed in this packaging window.

---

## 16. Additional improvements this pass

- Removed orphan demo monitoring/results/reports pages and demo stores.  
- Wired dashboard breakdown lists to collation breakdown API.  
- Added `share_plus` Android share flow for exports.  
- Strengthened export-file content equivalence tests.  
- Routed Android Gradle repos through local Maven proxy; disabled release lintVital stall.  
- Rebuilt and **installed** signed release APK on the connected Infinix device; verified embedded production API URL and non-debuggable flags.

---

## Evidence legend (how to read this report)

| Label | Meaning |
|---|---|
| Implemented | Code present in tree |
| Unit-tested | Local automated tests executed |
| API-tested | Worker/Vitest HTTP or pure API tests executed |
| Build-verified | Release APK built successfully |
| Installed on physical device | `adb install -r` succeeded on Infinix X6517 |
| Completed end-to-end on physical device | Workflow actually walked on device |
| Blocked / not tested | External credential, election, or time-scope limitation — **not** claimed complete |
