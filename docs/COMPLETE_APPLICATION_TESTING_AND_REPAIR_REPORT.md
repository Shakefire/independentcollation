# Complete application testing and repair

Date: 12 December 2026 (Africa/Lagos).

## Final pass

This pass deployed the Super Admin coverage label, recovered the Gradle cache far enough to start a release compile, measured concurrent public reads, and redeployed the API. It did not install a new APK, and it did not change Test Election.

### Super Admin coverage — PASSED

Commit `459c39b` is on `main`. Super Admin tests: 15 passed, including `tests/coverage.test.ts`. `next build` exited 0.

Vercel production deployment `dpl_3s1EPwrcEdmAr4Z3A3iZbzboG1RU` is Ready. After signing in, the live dashboard showed:

- 1 / 176,846
- `<0.1% reported`
- Coverage: `<0.1%`
- Counts unchanged: 7 users, 1 open election, 1 submission, 176,845 outstanding, 176,846 polling units

Live collation for Test Election / President showed expected 176,846, submitted 1, outstanding 176,845, coverage `<0.1%`, NRM 8 (100%). The vote totals were not recalculated.

### Android release — FAILED

The missing Kotlin DSL accessor cache was the stale Gradle 8.11.1 workspace, not the downloaded dependency cache. That workspace was removed and the daemon was stopped. The dependency cache in `modules-2` was left in place. Free space after that was about 5.5 GB.

`flutter build apk --release` then got past the `metadata.bin` error, printed the Gradle/AGP/Kotlin support warnings, and tree-shook the icon font. The disk then fell to about 0.6 GB while the compile was still running. The build was stopped so the Gradle cache would not be corrupted by a full disk again. The unfinished `apps/mobile/build` output was deleted. Free space afterward was about 2.0 GB.

There is no 1.0.2 APK to verify. Package, signing, version, and the embedded API URL were not checked on a new file. The public download is still Independent Collation 1.0.0. The Infinix `097784033D004799` is connected. The installed app was not replaced.

### Physical device — BLOCKED

Camera, gallery, EC8A upload, declaration video, upload failure, evidence display, draft kill/restart, offline entry, sync, account switching, and notification taps were not run. They need the verified 1.0.2 package. The phone is attached, and the current install is still the older sideload.

### Election lifecycle

`tests/publication-public.test.ts` was re-run after the API change: 1 passed. That test creates an election, opens it, publishes, reads the public result, withdraws, and then gets 404. It runs on the local test database, not production.

A second production election was not created. Test Election was not submitted to, corrected, withdrawn, or republished. Its public figures are still NRM 8, valid 8, cast 8, registered 10, accredited 8, one published polling unit.

### Performance — measured, not a pass

100 concurrent national public-result reads, before the API redeploy:

- 20 returned 200, 80 returned 500 `INTERNAL` / "Something went wrong."
- Wall time 8.65 s, about 11.6 requests/s
- Successful calls: average about 6.4 s, p50 7,443 ms, p95 7,805 ms, p99 7,817 ms
- Body size of a success: 7,429 bytes

A single request immediately afterward returned 200. Thirty concurrent reads after the API redeploy: 22 returned 200 and 8 returned 500. p50 6,618 ms, p95 6,665 ms, p99 7,238 ms.

Loads of 1,000, 5,000, and 10,000 were not run. One hundred already failed most of the time. The local `backend/scripts/perf` suite writes to a local SQLite file and was not used as production evidence.

The public results route no longer generates missing party logos on every read. Logo generation remains on the party admin path and on a logo download. That change is deployed as Worker version `30ab80c8-6924-42a6-9f3d-1b5a195df9d0`. It did not remove the 500s. The national result still runs geography counts across the polling-unit directory in D1, and that is what fails when many of those queries run together. The calculations for a successful response were not changed.

### Queue and cleanup

The production deploy lists a producer and a consumer for `erms-production-evidence-verify`. No cron trigger was printed. The cleanup schedule in `backend/wrangler.toml` is still commented out and was not enabled.

`runEvidenceCleanup` expires upload sessions in `AUTHORIZED` or `IN_PROGRESS` whose expiry has passed, aborts an unfinished multipart upload, deletes that session's object, and marks the evidence row failed only when its status is `PENDING_UPLOAD`, `UPLOADED`, `VERIFYING`, or `FAILED`. It does not delete a `VERIFIED` object. It deletes an object only when the matching row is already `FAILED`, and it only notes orphans. It also requeues up to 25 pending verification jobs. The admin route `POST /api/v1/evidence/ops/cleanup` can run that function. It was not called.

A new evidence job was not enqueued in this pass. The existing Test Election photo and video were already verified on the previous pass.

### What remains

| Item | Status |
| --- | --- |
| Live Super Admin `<0.1%` label | PASSED |
| Flutter suite from the previous pass | PASSED, 65, not re-run because this pass did not change Dart application code |
| Public 1.0.0 APK download | Unchanged |
| 1.0.2 APK build and install | FAILED, stopped on low disk |
| Phone camera, offline, and sync | BLOCKED |
| Production lifecycle on a second election | NOT TESTED |
| Concurrent national reads | FAILED, 500s under load |
| 1,000 to 10,000 operations | NOT TESTED |
| Evidence cleanup cron | Not enabled |
| Test Election figures | Unchanged |

## Continuation pass (this session)

The earlier pass below is kept as history. It is not final acceptance. This continuation ran the full Flutter suite, signed into the live Super Admin site and opened each main screen, checked the published Test Election against collation and the public site, probed auth and injection, and fixed the defects those checks found. It did not replace the public APK, and it did not add a submission to Test Election.

### Newly executed

| Check | Result |
| --- | --- |
| Full Flutter suite, first run | 59 passed, 3 failed |
| Full Flutter suite after the test repairs | 65 passed, exit 0, about 115 s |
| Live Super Admin, already signed in | Dashboard, Users, User Exports, Geography, Elections, Parties, Results, result detail, Collation, Publication, Audit, Notifications, Settings |
| Public search `Test` | Test Election and President returned |
| Public search of a script tag | Shown as text. No alert ran |
| Public results at a 390px-wide viewport | NRM 8, coverage `<0.1%`, no horizontal overflow |
| Super Admin submit attempt with a valid body and a fake election id | HTTP 403 `FORBIDDEN`: only a Polling Unit Officer can submit. Test Election was not written |
| Super Admin coverage label unit test | 1 passed |

### Passed on the live Super Admin site

- Dashboard: 7 users, 1 open election, 1 submission, 176,845 outstanding polling units, 176,846 polling units, 37 states, 774 LGAs. The coverage meter still said `0%` for 1 of 176,846. The counts were right.
- Users: 6 operational accounts, one page, roles State Admin, LGA Admin, Ward Supervisor, and Polling Unit Officer. Super Admin is not in that list. Pagination said 1–6 of 6.
- Elections: Test Election, Presidential, 2026, national, 1 contest, Open. Showing 1–1 of 1. Type and status filters are on the page.
- Parties: Accord through Zenith Labour Party, 22 active parties, including NRM.
- Results: `RS-20261212-6FF4A90251`, Test Election, President, Kacacciya / Jillahi / Funakaye, Submitted, 12 Dec 2026 11:20. Election and state filters loaded. Showing 1–1 of 1.
- Result detail: registered 10, accredited 8, issued 10, unused 2, spoilt 0, rejected 0, valid 8, cast 8, NRM 8, every other party 0. Evidence COMPLETE. EC8A `erms-ec8a-test.jpg` 39.3 KB VERIFIED. Declaration video `erms-declaration-test.mp4` 50.2 KB VERIFIED. Correct and Delete were visible and were not used.
- Collation for Test Election / President: expected 176,846, submitted 1, outstanding 176,845, NRM 8 (100%), total valid 8. The coverage label on the live page was still `0%`.
- Publication: Test Election / President, Published, 1 / 176,846, 12 Dec 2026 11:24. Publish was not clicked. Withdraw was not clicked.
- Audit: login success, one failed login, and the draft election created then deleted at 02:39 PM. Read-only.
- Notifications: “Results published” unread, “Election opened” already read. Showing 1–2 of 2. Mark read was not clicked.
- Settings: own-password form, 4–8 characters. It was not submitted.
- User exports: one completed export from 7 Dec 2026.

These figures match the published public page and the earlier read-only D1 check: NRM 8, valid 8, cast 8, registered 10, accredited 8, one published polling unit.

### Public Results, beyond HTTP 200

Search for “Test” listed Test Election and the President contest. A search containing `<script>alert(1)</script>` rendered the tag as words in “No results found”. It did not run. At 390px width the national results page showed NRM 8, `<0.1%` coverage, 1 published and 176,845 not published, and the page did not scroll sideways. The geographic drill-down from earlier today was not repeated.

### Security

- A signed-in Super Admin cannot submit a result. A schema-valid POST to `/api/v1/results` with an election id that does not exist returned 403 before any write.
- Requests without a token to users, elections, results, and evidence returned 401.
- One wrong password returned 401 and was written to the audit log as a failed login. The account was not locked, and the rate limit was not driven to exhaustion.
- Election and user searches that looked like SQL were treated as search text. The responses were smaller than a real list and did not return extra rows.
- The public search page did not execute a script tag placed in the query.
- The Super Admin session cookie is `httpOnly` and `SameSite=lax` in `apps/super-admin/src/lib/session.ts`. A forged cross-site POST was not sent.
- The election CSV export from the earlier probe in this continuation was 155 bytes and contained no password hash.

### Performance

Twelve sequential national public-result calls, all HTTP 200: median 467 ms, p95 603 ms, max 603 ms. Concurrent users, upload storms, and a large write load were not run. Free disk is about 2.8 GB, which is too small for a throwaway write database plus a Gradle rebuild.

### Fixes in this continuation

1. Flutter `evidence_filename_test.dart` did not pass `ownerUserId`, which `ResultDraft` now requires. The test draft now includes it. The model was not changed.
2. `local_database_test.dart` still expected schema version `2`. The database is version 3. The test now expects `3`. The schema was not downgraded.
3. The officer dashboard shows `RESULTS UNAVAILABLE` when the election catalog fails, and `NO ACTIVE ELECTION` only when the catalog succeeds and is empty. The shell test was still expecting the empty-catalog label after a failed localhost call. It now expects `RESULTS UNAVAILABLE`.
4. Super Admin coverage used a whole-number percent, so 1 of 176,846 displayed as `0%` on the dashboard meter and the collation page. `formatCoverageLabel` now shows `<0.1%` when at least one unit is submitted and the rounded percent is 0. `tests/coverage.test.ts` passed. This change is in the working tree. The live Super Admin site still shows `0%` until the next deploy. The public site already shows `<0.1%`.

### Still failed, blocked, or untested

- Flutter release APK 1.0.2 was not rebuilt. The Gradle Kotlin accessor cache is gone (`metadata.bin` missing), and the disk has about 2.8 GB free. Starting that download could fill the disk again. The public download remains Independent Collation 1.0.0, 57,004,728 bytes. The phone still has sideload 1.0.1. Package, signing, and the embedded API URL of a 1.0.2 APK were therefore not verified, and 1.0.0 was not replaced.
- Camera, gallery, a real declaration-video capture, killing the app, and restarting it on the phone were not done. The installed build is not the source under test, and a new APK was not installed.
- A second election was not opened, submitted, published, and withdrawn in this continuation. A draft named for verification was created earlier in this continuation, publish was rejected with `ELECTION_NOT_READY`, and the draft was deleted (audit `election.created` then `election.deleted`, then 404). Test Election was not withdrawn and was not given another submission.
- Concurrent load, queue drain, and the commented evidence-cleanup cron were not run. The cron stays off.
- Rate-limit lockout and a live CSRF post were not executed.

## Previous pass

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

The live Super Admin coverage label is deployed and checked. The Flutter suite from the previous pass passed 65 tests.

Still outstanding:

- Free several gigabytes, finish the 1.0.2 release APK, verify package, signing, version, and the production API URL, then install it. Do not replace the public 1.0.0 object until that file is verified.
- Phone camera, gallery, declaration video, and kill/restart after that install.
- A separate production election that is opened, submitted, published, and withdrawn, leaving Test Election as it is.
- The national public-result 500s under concurrent load. Removing logo generation from that read did not fix them.
- Optional Next.js middleware-to-proxy migration. The current build still passes.
