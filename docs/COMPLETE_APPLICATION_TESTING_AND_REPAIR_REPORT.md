# Complete application testing and repair

Date: 12 December 2026 (Africa/Lagos).

This pass ran the automated suites, fixed the failures those suites exposed, built both web apps, and pushed the result so Vercel can rebuild. It did not click every screen on a phone, and it did not create thousands of production submissions.

## Verdict

| Area | Status |
| --- | --- |
| Backend automated suite | FAILED, then the two failing assertions were fixed and re-run PASSED |
| Backend typecheck | PASSED |
| Super Admin tests | PASSED (14) |
| Super Admin production build | PASSED |
| Public Results tests | PASSED (7) |
| Public Results production build | PASSED |
| Flutter tests executed this pass | PASSED (4). The rest of the Flutter suite was NOT TESTED this pass |
| Flutter release APK 1.0.2 | FAILED (Gradle cache). Not uploaded |
| Production API health | PASSED (HTTP 200) |
| Live Super Admin login page | PASSED (HTTP 200) |
| Live Public Results homepage | PASSED (HTTP 200, previous deployment already showing published results) |
| National-scale synthetic load | NOT TESTED |
| Every mobile screen on a device | NOT TESTED |

## Modules

Backend route modules: auth, users, user-exports, parties, elections, geography, results, evidence, collation, publication, public, dashboard, audit, notifications, exports.

Web apps: Super Admin (`apps/super-admin`) and Public Results (`apps/public-web`).

Mobile: Flutter field app (`apps/mobile`) for SUPER_ADMIN is not on the phone; the phone app covers STATE_ADMIN, LGA_ADMIN, WARD_SUPERVISOR, and POLLING_UNIT_OFFICER. Super Admin is the web app.

Shared contracts: `@election/api-contracts`.

Infrastructure checked, not rebuilt: production Worker `https://erms-api-production.hassankabeer8935.workers.dev`, D1 (read earlier for the published Test Election), R2 APK object, Vercel projects `erms-public-web` and `erms-super-admin`. The evidence cleanup cron in `backend/wrangler.toml` is still commented out.

## Tests executed

| Suite | Result |
| --- | --- |
| `pnpm --filter @election/backend test` | 126 passed, 2 failed, 22 files, 315 s. Failures were in `tests/users.test.ts` |
| Re-run `users.test.ts`, `jurisdiction-scope.test.ts`, `evidence-etag.test.ts` | 15 passed |
| `pnpm --filter @election/super-admin test` | 14 passed (login, user-export labels, API client, access) |
| `pnpm --filter @election/public-web test` | 7 passed |
| Flutter `submission_detail_navigation_test.dart` and `account_switch_stores_test.dart` | 4 passed |
| `pnpm exec tsc --noEmit` in `backend` | exit 0 |
| `next build` public web | exit 0 |
| `next build` Super Admin | exit 0, 26 pages |

The backend suite covers auth, users, parties, elections, results, evidence, publication, public results, exports, jurisdiction, password policy, app releases, and a cross-role result lifecycle. Those files passed except the two password-length assertions below.

Live checks this pass:

- `GET /api/v1/health` → 200 in 0.70 s
- `https://erms-super-admin.vercel.app/login` → 200 in 0.75 s
- `https://erms-public-web.vercel.app/` → 200 in 0.59 s

Earlier the same day, the public site was opened in a browser and on Android Chrome. Test Election / President showed NRM 8, valid 8, cast 8, registered 10, accredited 8, 1 of 176,846 published. That reconciliation is in `docs/PUBLIC_RESULTS_PRODUCTION_VERIFICATION_REPORT.md`.

## Defects and fixes

1. User-admin tests still required a temporary password of at least 12 characters, and a reset password longer than 8. The product rule is 4–8 characters, and `generateTemporaryPassword()` returns exactly 8. The tests failed with `expected 8 to be greater than or equal to 12` and `expected 8 to be greater than 8`. The assertions now expect length 8. Re-run of `users.test.ts`: 9 passed. The generator was not weakened.

2. `tests/jurisdiction-scope.test.ts` used account status `"ACTIVE"`. The shared contract uses `"active" | "inactive" | "suspended" | "deleted"`. Typecheck failed. The fixture now uses `"active"`. 5 tests passed.

3. Generated `Env` omits `RELEASES_BUCKET` even though `wrangler.toml` binds it, so `app-releases/service.ts` failed typecheck. The download lookup now reads that optional binding without pretending the generated type already declares it. The generated file stays gitignored.

4. Backfilling a missing party logo passed `actorUserId`, which can be null, into `putPartyLogoObject`, which requires a string. The call now uses `actorUserId ?? "system"`.

5. `packages/typescript-config/nextjs.json` declared `verbatimModuleSyntax` twice. The duplicate key is removed. Both values were `false`.

Already in the working tree and included because their tests pass:

- Officer “View Details” on a completed submission opens the stored submission, not a blank evidence form.
- Select Election returns the open election id and does not select a closed election.
- Multipart upload ETags are normalized before R2 complete. The helper was already on the production Worker; this commit records the source.
- Public Results failure handling and the single-click APK download were committed and deployed earlier today as `9b569e4`.

## Security notes

The automated auth and jurisdiction tests that ran passed: officers cannot list users, a State Admin cannot manage another state, self-delete is rejected, duplicate emails are rejected, and unpublished election ids return `NOT_PUBLISHED`. No new authentication bypass was found in this pass.

Not tested this pass: a fresh penetration pass for SQL injection, XSS, CSRF, rate-limit exhaustion, or IDOR beyond the existing isolation tests. The cleanup cron was not enabled.

## Performance

From this pass and the public-results verification earlier today:

- Health 0.70 s, Super Admin login document 0.75 s, public homepage 0.59 s
- Published election list 0.67 s / 556 bytes
- National results 1.31 s / 7,429 bytes (not 176,846 polling-unit rows)
- D1 read of the one published submission 0.92 ms

p95/p99 under concurrent visitors was NOT TESTED. No load of 1,000–25,000 new submissions was run against production.

## Builds and deploy

- Public Results `next build`: compiled, TypeScript finished, 7 routes.
- Super Admin `next build`: compiled, TypeScript finished, 26 routes. Next.js warned that the `middleware` file convention is deprecated. The build still succeeded. It was not rewritten in this pass.
- Flutter `assembleRelease` for 1.0.2 failed because Gradle could not read `metadata.bin` under the Kotlin DSL cache. That cache was cleared earlier when the disk was full. The published download remains Independent Collation 1.0.0, 57,004,728 bytes, ZIP header `50 4b 03 04`.

The Worker was not redeployed. No production migration was applied. Genuine election rows were not edited.

Vercel rebuilt commit `b1ae72391c49c78eb4893392752246152b060859` on both production projects:

- Public Results `dpl_FjiuxkrBKfuRvxLdbrdsxsgdphWf` is Ready and aliased to https://erms-public-web.vercel.app. The Vercel build took 17 seconds.
- Super Admin `dpl_E6Eaece8MedmTVEQoZq6aNfkYdRh` is Ready and aliased to https://erms-super-admin.vercel.app.

## Not tested, and why

- Camera, gallery, declaration video, offline kill/restart, and notification taps on the phone. The 1.0.2 APK did not build, and the installed app is still 1.0.1.
- Creating 100 to 25,000 synthetic polling-unit submissions. That would write production users and results. It was not run.
- Withdraw and republish of the live Test Election. That would hide the only published result.
- A full Flutter `flutter test` of every widget file.
- A click-through of all 26 Super Admin screens while signed in. The login page responded and the automated login/access tests passed. An authenticated browser pass of every admin button was not done in this pass.
- Queue drain and the commented cleanup cron.

## Outstanding work

- Rebuild the release APK after the Gradle cache is restored, then install 1.0.2 only after the build is verified. Do not replace the public 1.0.0 object with a failed build.
- Run the full Flutter test suite once that build environment is healthy.
- Authenticated Super Admin walk of elections, users, collation, publication, and exports.
- Optional Next.js middleware-to-proxy migration. The current build still passes.
