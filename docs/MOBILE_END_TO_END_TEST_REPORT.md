# Mobile End-to-End Test Report

## Automated tests executed

| Suite | Result |
|---|---|
| `flutter test test/auth_user_identity_test.dart` | Passed (2) |
| `flutter test test/contest_party_catalog_test.dart` | Passed (2) |
| `flutter analyze lib` | No errors (info/warnings only) |

## Workflows

| Workflow | Status |
|---|---|
| A — State Admin identity | FIXED, VERIFICATION PENDING (account uses AuthUser; physical login not retested) |
| B — Election configuration → mobile parties | FIXED, VERIFICATION PENDING (API-backed; needs production contest with >4 parties) |
| C — Result entry validation | FIXED, VERIFICATION PENDING |
| D — Offline sync | Existing engine retained; payload IDs fixed — device retest pending |
| E — Reports/exports | NOT FIXED on mobile |
| F — Sign-out | FIXED, VERIFICATION PENDING |

## Physical / release APK

Not rebuilt successfully in this session (host Java DNS / Maven proxy instability earlier). Signing config and production dart-defines remain documented in `apps/mobile/android/RELEASE_SIGNING.md` and `build-release-apk.bat`.

## Final issue matrix

| Reported issue | Root cause | Fix implemented | Verification | Status |
|---|---|---|---|---|
| Wrong account name/details after login | Account UIs used hardcoded stores; `/me` unused after restore | AuthUser everywhere for account/dashboard identity; `/me` refresh | Unit tests + analyze | FIXED, VERIFICATION PENDING |
| Wrong geography | Hardcoded Bauchi hierarchy on PUO screens | Assigned jurisdiction from AuthUser | Code inspection | FIXED, VERIFICATION PENDING |
| Wrong active election | Hardcoded elections list | Eligible elections API | Code inspection | FIXED, VERIFICATION PENDING |
| Only four parties | Hardcoded Party A–D fixture list (not UI take(4); not backend LIMIT) | Parties from contest participation API | Unit test (6 parties) | FIXED, VERIFICATION PENDING |
| Monitoring invents collections | Admin monitoring pages read demo stores | Not fully replaced yet | — | NOT FIXED |
| Results show fake submissions | Demo stores | Not fully replaced yet | — | NOT FIXED |
| Empty user list error | Backend already returns `items:[]`; UI already EmptyView | Confirmed no change required | Code inspection | FIXED AND VERIFIED |
| EC8A congested + soft validation | Layout + warnings ignored | Sections + blocking validation | Code inspection | FIXED, VERIFICATION PENDING |
| Evidence ugly names | Epoch + original filename | `buildEvidenceFileName` helper added; wiring incomplete | — | PARTIALLY FIXED |
| Blank review page | Minimal rows only | Structured review cards + evidence checklist | Code inspection | FIXED, VERIFICATION PENDING |
| Submit/sync fails online | Fixture IDs rejected by backend | Real contest/party/PU IDs | Pending device | FIXED, VERIFICATION PENDING |
| Reports/exports corrupt/unavailable | Mobile stub; backend fake xlsx | Documented; not rewritten | — | NOT FIXED |
| Sign-out slow/inconsistent | UI waited on network path | Immediate local clear + logout | Code inspection | FIXED, VERIFICATION PENDING |
| Inconsistent status colours | Ad-hoc tones | `StatusTokens` introduced; partial adoption | — | PARTIALLY FIXED |
