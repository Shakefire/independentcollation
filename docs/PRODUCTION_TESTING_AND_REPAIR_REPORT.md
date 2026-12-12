# Independent Collation — production testing and repair

Date: Saturday 12 December 2026, Africa/Lagos (UTC+1).

This pass used the live production API, the live D1 database, the live Super Admin site, the live Public Results site, and the connected Android phone. It did not change election rows, submissions, users, or published figures. The only production change is a Worker deploy of the code that was already committed, plus a small ETag helper that behaves the same way.

## Production versions

| Piece | What is live |
| --- | --- |
| API | `https://erms-api-production.hassankabeer8935.workers.dev` |
| Worker before this pass | Version `2ad94d87-ff1a-44b0-9cad-ac60115c9767`, deployed 11:24 Africa/Lagos |
| Worker after this pass | Version `ff95ff96-410f-488b-972c-c8db4909dcce`, deployed about 14:09 Africa/Lagos |
| Database | D1 `erms-production-db` (`436b75dc-2a3e-4c8b-9bee-a7b7e53c7453`). No migration was applied. |
| Evidence storage | R2 `erms-production-evidence` |
| Release storage | R2 `erms-production-releases` |
| Queue | `erms-production-evidence-verify` is attached as producer and consumer |
| Cleanup schedule | Not deployed. The deploy output lists the queue only. The cron in `backend/wrangler.toml` is still commented out, and it is not under the production environment. |
| Super Admin | `https://erms-super-admin.vercel.app` |
| Public Results | `https://erms-public-web.vercel.app` |
| Phone | Infinix X6517, Android 12 (`X6517-V6500AACDE-S-GL-241112V1209`), serial `097784033D004799` |
| Installed app | `com.electionresults.field`, versionName `1.0.1`, versionCode `2`, updated 11:51 Africa/Lagos today. Not debuggable. |
| Downloadable APK | Still the older build: versionName `1.0.0`, versionCode `1`, uploaded 7 December 2026. It was not replaced. |

Rollback for the Worker only: `pnpm exec wrangler rollback --env production` from `backend`. That returns the previous Worker version. It does not roll back D1 or R2. Nothing in the database needs rolling back, because this pass did not write election data.

## What was tested, and the result

| Check | Result |
| --- | --- |
| `GET /api/v1/health` | Passed. `status: ok`. About 0.81 seconds after the deploy. |
| `GET /api/v1/ready` | Passed. `status: ready`. About 0.51 seconds. D1 is answering. |
| Super Admin login through the API | Passed. Account is active. The session was logged out afterwards. |
| Super Admin website | Passed. An existing session opened the dashboard, users, and collation. |
| Public Results website | Passed. Test Election is listed. National, North East, and the submitted polling unit all open. |
| Bad public polling-unit id | Passed. The API returned 404. A unit with no submission is not shown as a zero result. |
| National directory size | Passed. D1 count is 176,846 polling units, 8,809 wards, 774 LGAs, 37 states. The count query took 4.7 milliseconds. |
| Collation and public totals | Passed. They match the one stored submission. See the figures below. |
| All five roles exist | Passed as records. Super Admin, two state admins (Gombe and Bauchi), one LGA admin (Funakaye), one ward supervisor (Jillahi), two polling-unit officers. |
| Phone app launch | Passed. The installed app opened to the Independent Collation sign-in screen. |
| Phone sign-in | Passed for the Gombe test accounts: both polling-unit officers, the Jillahi ward supervisor, the Funakaye LGA admin, and the Gombe state admin. Each screen showed the correct person and area. The Bauchi state admin password was not reset. |
| New isolated election on production | Not created. The live election already holds one published result. Adding another open election would appear to real officers. |
| Evidence cleanup job on production | Not run. It has no dry-run switch, and the schedule stays off. |
| Concurrent load test | Not run. Only single requests were measured. |

Local workflow tests from earlier today remain the baseline for the isolated database. They were not re-run against production.

## Election figures

There is one production election, `Test Election`, presidential, status OPEN, one published contest named President. It was not edited.

The only submission is status `SUBMITTED`, evidence `COMPLETE`, polling unit `pu-15-05-06-009` (Kacacciya, Kofar Jauro, Jillahi ward, Funakaye LGA, Gombe, North East).

| Figure | Stored row | Party rows | Admin collation | Public site |
| --- | ---: | ---: | ---: | ---: |
| Registered voters | 10 | — | shown on the public unit page as 10 | 10 |
| Accredited voters | 8 | — | — | 8 |
| Ballot papers issued | 10 | — | — | 10 |
| Unused ballot papers | 2 | — | — | 2 |
| Spoilt ballot papers | 0 | — | — | 0 |
| Rejected ballots | 0 | — | — | 0 |
| Total valid votes | 8 | sum of party rows is 8 | 8 | 8 |
| Total votes cast | 8 | — | — | 8 |
| NRM votes | — | 8, and 21 other parties stored as 0 | 8 | 8 |
| Expected polling units | 176,846 | — | 176,846 | 176,846 |
| Submitted or published units | 1 | — | 1 submitted | 1 published |
| Outstanding or not published | 176,845 | — | 176,845 | 176,845 |

Issued papers equal unused + spoilt + valid + rejected for this one row (10 = 2 + 0 + 8 + 0). Accredited voters equal votes cast (8). The 22 party rows are real stored numbers, including the zeros. They are not missing rows being invented at read time for this submission.

Zone expected units on the public page add up to the national total: 27,514 + 24,006 + 41,671 + 21,631 + 27,126 + 34,898 = 176,846. Only North East has the one published unit. The page says the leading party is the highest published total and is not a declared winner.

Coverage is shown as 0% because one decimal place rounds 1 / 176,846 to 0. The counts beside that percentage are the correct 1 and 176,846. The percentage was not changed.

After the Worker deploy, the same national request still returned 176,846 expected, 1 published, 8 valid votes, and NRM 8. It took about 0.94 seconds.

## Identity and access

The production user list in Super Admin shows six managed accounts, all active, plus the signed-in Super Admin, which matches the database count of 7. Jurisdictions on screen match the stored state, LGA, ward, and polling unit for Gombe, Funakaye, Jillahi, Nafada, and Bauchi.

Super Admin API reads of elections, parties, and collation succeeded. A public request for a polling unit that has no result returned 404. Passwords and password hashes were not selected or exported.

This pass did not sign in as the state, LGA, ward, or officer accounts, because those passwords are not stored here. It also did not reset their passwords. Resetting them would lock the people who already use those accounts.

## Uploads, downloads, and the cleanup job

The public polling-unit page shows one verified EC8A image, `erms-ec8a-test.jpg`, verified at 11:21. The page says declaration videos are not shown automatically. The image request for the NRM logo returned HTTP 200 and a PNG.

The downloadable Android package is still the 7 December build (`1.0.0`, 57,004,728 bytes). The phone is running a newer local install (`1.0.1`). A new release APK was not built or uploaded. The disk was full at the start of this pass, so a release build was not started.

The evidence cleanup function only expires unfinished upload sessions and deletes objects whose status is `FAILED`. It does not delete verified evidence. It has no dry-run flag. Calling it on production, or turning on the hourly schedule, was not done. The new Worker deployment did not add a cron trigger.

## Android device

| Item | Evidence |
| --- | --- |
| Model | Infinix X6517 |
| Android | 12 |
| Package | `com.electionresults.field` |
| Installed version | 1.0.1 (code 2), updated 11:51 today |
| Screen | The app opened to “Welcome to Independent Collation” and asked for User ID and password. |
| Sign-in | Passed for five Gombe test accounts. Sign-out returned to the login screen between accounts. |
| Officer home | Passed. Muhammad damu ishaq saw Kacacciya, Kofar Jauro, 1 of 1 submitted. Muhammad adamu ishaq saw Jolle, Kofar Usman Jolle, 0 of 1 submitted. |
| Sync | Passed for the first officer: online, 1 submitted, 0 pending, 0 failed. |
| Ward, LGA, state | Passed. Jillahi 1 of 16 (6.3%). Funakaye 1 of 258 (0.4%). Gombe 1 of 2,988 (shown as 0.0% because one decimal rounds it). All three results lists showed the same confirmed submission and said read-only. |
| Draft, camera, video | The second officer reached New Submission and the Test Election card. The Select Election tap did not open the form, so a draft was not saved and the camera was not opened. No new result was submitted. |

The installed 1.0.1 build is from before the 12:33 and 12:53 mobile commits. Those commits are in git and are not proven to be inside the installed APK. The APK could not be pulled while the disk was full, and it was not pulled again after space was freed. Do not treat the phone as running the newest source.

## Defect found and repaired

The live Worker was behind git. Commits after 11:24 Africa/Lagos included the declaration-video upload fix: R2 returns a quoted ETag, and completion must strip the quotes. That code was committed but not deployed.

Repair:

- The quote-stripping rule now lives in `backend/src/modules/evidence/etag.ts`.
- Regression test `backend/tests/evidence-etag.test.ts` passed at 14:07 (1 test).
- `pnpm run deploy` from `backend` published Worker version `ff95ff96-410f-488b-972c-c8db4909dcce`.
- Health, readiness, and the published national totals were checked again after the deploy. The figures did not change.

No election row was edited to make this pass.

## What is still open

- Signing in on the phone as each of the five roles, then submitting, capturing a photo, recording a video, and recovering a draft. Needs the field passwords, or new isolated accounts that cannot see the published Test Election.
- Building and installing an APK that contains the commits from 12:33 and 12:53, and replacing the public 1.0.0 download.
- A controlled load test. This pass only timed single requests.
- The evidence cleanup schedule. Leave it off until there is a dry run that lists what it would delete.
- Clicking every Super Admin editor (create election, correct a result, withdraw publication). Those actions would change the live Test Election, so they were not used as a playground.

## Production readiness

The published result, the admin collation, the public website, and the database agree: 8 valid votes, all for NRM, 1 of 176,846 polling units, and the other units are outstanding rather than zeros. Health and readiness pass on the new Worker. The video-upload ETag fix is now deployed.

The system is not fully accepted for a field exercise until the connected phone signs in with each role against this Worker and a current APK is installed. That part was not completed in this pass, and no genuine election row was changed.
