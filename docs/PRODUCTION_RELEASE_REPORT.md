# Production Release Report

**Date:** 2026-12-07 (Android quality gate). Earlier deploy notes below are from 2026-12-06.  
**Repo:** https://github.com/Shakefire/independentcollation  
**Commit (frontends):** `df7ec16` (CORS + Vercel config on `main`)

## Deployed surfaces

| Surface | URL | Status |
| --- | --- | --- |
| API (Cloudflare Worker) | https://erms-api-production.hassankabeer8935.workers.dev | Live — `GET /api/v1/health` → 200 |
| Super Admin (Vercel) | https://erms-super-admin.vercel.app | Live — title `Election Management System` |
| Public Results (Vercel) | https://erms-public-web.vercel.app | Live — title `Election Results Portal` |
| Android release APK | `releases/android/independent-collation-release.apk` | Signed release, 56,488,073 bytes. Not installed on a physical device in this pass. |

## Vercel projects

- `erms-super-admin` — Root Directory `apps/super-admin`, filter `@election/super-admin`
- `erms-public-web` — Root Directory `apps/public-web`, filter `@election/public-web`
- Team aliases under `*-shakefires-projects.vercel.app` may show Vercel Deployment Protection login; use the `*.vercel.app` production aliases above.

## API CORS

Production `ALLOWED_ORIGINS` includes:

- `https://erms-super-admin.vercel.app`
- `https://erms-public-web.vercel.app`
- matching team aliases
- local dev origins

Verified: health response reflects `Access-Control-Allow-Origin: https://erms-super-admin.vercel.app`.

## Connectivity checks (2026-12-06)

- Worker root `/` now returns a service map (not a bare 404). Health: `GET /api/v1/health` → 200.
- CORS + `Cross-Origin-Resource-Policy: cross-origin` allow Vercel origins to call the API.
- Super Admin production login → dashboard with live geography (37 / 774 / 176,846).
- Public Results loads published elections list from the Worker (empty until publications exist).

## Notes

- Opening only `https://erms-api-production.hassankabeer8935.workers.dev/` used to show `NOT_FOUND`; use `/api/v1/health` or the updated root map.
- Direct `vercel --prod` from app folders failed for this monorepo (Root Directory / upload layout). Production deploys use GitHub-linked Vercel builds after CLI project link + env setup.
- Worker version after connectivity fix: `579bd4e8-fc76-4125-bc99-ef992abe76d8`

## Android quality gate (2026-12-07)

### Artifact

| Item | Result |
| --- | --- |
| Path | `releases/android/independent-collation-release.apk` |
| Size | 56,488,073 bytes (53.9 MB) |
| Package | `com.electionresults.field` |
| Version | 1.0.0, version code 1 |
| Label | Independent Collation |
| ABIs | `arm64-v8a`, `armeabi-v7a`, `x86_64` |
| Debuggable | No. `application-debuggable` is absent from `aapt dump badging`. |
| API URL in the APK | `https://erms-api-production.hassankabeer8935.workers.dev` |
| Absent from the APK | `hassankabeerkabeer8935`, `http://10.0.2.2:8787`, `http://localhost`, `Android Debug` |

`https://erms-api-production.hassankabeerkabeer8935.workers.dev` is not a configured or live host. The Worker URL in `backend/wrangler.toml` and in this APK is `https://erms-api-production.hassankabeer8935.workers.dev`.

### Signing

The same upload keystore was used. Credentials were not regenerated. The package id was not changed.

| Check | Result |
| --- | --- |
| Scheme | APK Signature Scheme v2 verified (`apksigner verify --verbose --print-certs`) |
| Signer | `CN=Independent Collation, OU=Release, O=Independent Collation, C=NG` |
| SHA-256 | `8D:87:7F:AE:DD:F2:F3:A4:90:9E:CB:89:60:61:93:BC:AE:0E:E6:21:0D:AB:C8:65:3D:9F:78:C2:AC:BA:74:0E` |
| Match | Same digest as the existing upload certificate in `docs/ANDROID_RELEASE_SIGNING.md` |

### Golden tests

The three failures were outdated references, not layout defects. Commit `41c9c6e` changed the copy after the goldens were saved and did not update the images.

| Screen | What differed | Resolution |
| --- | --- | --- |
| Splash | Title changed from two lines, "Election Management" / "System", to centered "Independent Collation". "Loading" became "Loading...". Spacers moved the logo and indicator with the shorter title. Diff was 6.35% (188,221 px), in those bands. | Reference updated. Widget test still requires the product name and "Loading...". |
| Empty | Title changed from "Nothing here yet" to "Nothing to display yet.", which widened the title and shifted the message and centered icon. Diff was 7.23% (214,326 px), confined to that block. | Reference updated. |
| Login | "Welcome back" / "Sign in to continue" became "Welcome to Independent Collation" at 26px and "Sign in with your assigned User ID and password." Help text and field hints lengthened, so the sign-in button and public-portal link moved down. Diff was 29.52% (874,478 px) across those text and control bands. No overflow. | Reference updated. |

`error.png` and `success.png` already matched and were not rewritten. After the update, `flutter test` passed all 45 tests, including the three goldens.

### Analysis

`flutter analyze` reports 61 informational issues and no warnings or errors. The previous `dead_code` warning in `test/offline_sync_test.dart` was an unreachable `return` after `fail()` in the offline mock client. That return was removed.

Remaining infos, left as style suggestions:

| Code | Count |
| --- | --- |
| `deprecated_member_use` (`DropdownButtonFormField.value` → `initialValue`) | 31 |
| `use_null_aware_elements` | 11 |
| `use_super_parameters` | 6 |
| `prefer_const_constructors_in_immutables` | 4 |
| `curly_braces_in_flow_control_structures` | 4 |
| `prefer_initializing_formals` | 3 |
| `use_build_context_synchronously` | 1 |
| `dangling_library_doc_comments` | 1 |

The context lint is in `results_entry_page.dart`, where a pop callback checks `mounted` before `Navigator.of(context)`. That guard is already the safe pattern, so it was not rewritten.

The analyzer still exits non-zero because infos are treated as issues. There are no errors.

### Physical device

`adb devices` listed no connected phone or tablet. These flows were not run on hardware, and no backend result was invented:

- Install and launch
- Name and splash on a device
- Login and session
- Role navigation
- Change password
- Offline mode
- Draft persistence
- Evidence capture and file selection
- Upload retry and sync
- Server-confirmed submission
- Notifications
- Session expiry and recovery

Automated coverage that did run: splash and login widget tests, change-password error color, offline sync (including the queue-while-offline case), local database schema, and role shell tests for polling-unit officer, ward supervisor, LGA admin, and state admin.

### Remaining blockers

- No physical-device pass. Release readiness for field use still needs the checklist above on a real Android phone.
- Play upload and enrollment in Play App Signing have not been done.
- Sideload updates must keep using the existing upload key recorded in `docs/ANDROID_RELEASE_SIGNING.md`.
