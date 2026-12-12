# Public Results production verification

Date: 12 December 2026 (Africa/Lagos).  
Live site: https://erms-public-web.vercel.app  
Production API: https://erms-api-production.hassankabeer8935.workers.dev  
Deployment: `dpl_9NWF42VcW2jTzbAxbCqw3R5nE9fL`  
Git commit: `9b569e403eaca3abad3209778cb65074c7d59e38` on `main`

The genuine published Test Election was only read. It was not corrected, withdrawn, or given new submissions.

## Verdict

- Production build: PASS
- Vercel deployment: PASS
- Production API connectivity: PASS
- Published election retrieval: PASS
- Public result display: PASS
- Geographic drill-down: PASS
- Election figure reconciliation: PASS
- Publication and withdrawal enforcement: PASS
- Overall Public Results production readiness: PASS

## Root cause of the results errors

Three separate defects were showing up as “no results”, a misleading 0% chart, or a broken download.

1. The election results page treated any error whose message contained the words “not” or “published” as “this election is unpublished”. A network failure (“could not be reached”) and a missing API setting (“is not configured”) both contain “not”, so an outage was redirected to “Results not available” / “Published results are not available.” The page now treats only HTTP 404 and the codes `NOT_PUBLISHED` and `NOT_FOUND` as unpublished. Other failures keep their own message: a temporary outage is “The results service is temporarily unavailable. Try again.” A missing election is not described as an empty success.

2. Coverage was rounded to one decimal place. One published polling unit out of 176,846 is about 0.0006%, which displayed as 0% even though the counts beside the chart were 1 and 176,846. When at least one unit is published and the rounded percent is 0, the chart now shows `<0.1%`. Zero published units still show `0%`.

3. The download panel started a download as soon as it opened, by fetching the APK and clicking a generated link. The Download APK button could start a second download. If `NEXT_PUBLIC_API_BASE_URL` was empty, the panel threw “NEXT_PUBLIC_API_BASE_URL is not configured” even though the APK has its own public URL. Opening the panel no longer downloads anything. One click creates one browser download. The APK URL falls back to the production API when that environment variable is absent. Tests still require the variable, so a test cannot silently point at production.

Failed responses are not stored as empty elections. Public reads use `cache: "no-store"`, a 20 second timeout, and one retry after 400 ms for network failures and HTTP 500 or above. A 404 is not retried.

## Production API endpoints inspected

All of these were called against the production worker on 12 December 2026.

| Request | Result |
| --- | --- |
| `GET /api/v1/public/elections` | 200 in 0.67 s, 556 bytes. One item: Test Election. |
| `GET /api/v1/public/elections/68163b2e-1b82-43a6-89d1-1e8b27555656` | 200. Used by the results page. |
| `GET /api/v1/public/elections/68163b2e-1b82-43a6-89d1-1e8b27555656/contests/120b8550-563e-4b49-a645-a6f822ae27b1/results?level=national` | 200 in 1.31 s, 7,429 bytes. |
| Same results path for North East, Gombe (`state:st-15`), Funakaye (`lga:lga-15-05`), Jillahi (`ward:ward-15-05-06`), and `pu:pu-15-05-06-009` | 200. The browser loaded each level from the production host. |
| `GET /api/v1/public/elections/00000000-0000-4000-8000-000000000099` | 404 `NOT_PUBLISHED`: “This election has no active published results.” |
| `GET /api/v1/public/app/android/latest` | 200 in 0.65 s. |
| `HEAD /api/v1/public/app/android/latest/download` | 200, `application/vnd.android.package-archive`, 57,004,728 bytes, `Content-Disposition: attachment; filename="Independent-Collation.apk"`. |

The public body is `{ success, data, meta }`. The site reads `data`. The national body is 7.4 KB. It does not contain the 176,846 polling-unit rows.

Party logos were requested from `/api/v1/public/parties/:id/logo` and completed. In the desktop browser those calls took about 0.6–1.5 s each.

## Contract corrections

The frontend already expected `partyResults`, `voterStatistics`, `coverage`, `children`, and `leadingParty` inside `data`. That matches the live payload. The corrections were about failure classification and the coverage label, not a new invented shape.

Null, zero, and missing stay distinct. Unpublished polling units are omitted from the location list and are not filled in as zero-vote results. Parties that were on the ballot and received no votes stay at 0. The coverage note from the API is shown: unpublished units are not zero-vote results, and coverage uses the election geography.

`leadingParty` is shown as the highest total in the published figures, with the sentence that it is not a declared winner.

## Defects fixed

Frontend, commit `9b569e4`:

- Unpublished detection no longer matches the word “not”.
- Home, results workspace, and the election page use the same failure descriptions.
- Coverage label uses `<0.1%` when a positive count would otherwise round to 0%.
- Download panel no longer auto-starts, no longer fetches the 57 MB file into JavaScript, and no longer depends on `NEXT_PUBLIC_API_BASE_URL` outside tests.
- One Download APK click is ignored while a download is already active. Download directly is a separate button, shown only after the handoff or a failure.

No Worker deploy was required. Publication rules were already enforced in the API.

## Publication and withdrawal

- The only public election list item is Test Election, publication status `PUBLISHED`, contest President, published at 2026-12-12 10:24:47 UTC.
- An unknown election id returns 404 `NOT_PUBLISHED` from the API. The live site redirects that URL to `/results/unavailable` and shows “Results not available” / “Published results are not available for this election or contest.” It does not show the Test Election totals on that page.
- The genuine Test Election was not withdrawn and was not given new results. A withdraw-and-republish cycle was not repeated in this pass, because that would take the only published election offline. The API, not the page, is what returns `NOT_PUBLISHED`.

## Election and contest coverage

One published election and one published contest were available:

- Election `68163b2e-1b82-43a6-89d1-1e8b27555656`, Test Election, Presidential Election, 6 December 2026.
- Contest `120b8550-563e-4b49-a645-a6f822ae27b1`, President.
- 22 parties. NRM has 8 votes. The other 21 parties have 0.

## Geographic drill-down

Clicked on the live site, in order. Each step kept the election and contest in the URL.

| Level | Location | Published / expected | NRM votes | Coverage label |
| --- | --- | --- | --- | --- |
| National | Nigeria | 1 / 176,846 | 8 | `<0.1%` |
| Zone | North East | 1 / 24,006 | 8 | `<0.1%` |
| State | Gombe (`st-15`) | 1 / 2,988 | 8 | `<0.1%` |
| LGA | Funakaye (`lga-15-05`) | 1 / 258 | 8 | `0.4%` |
| Ward | Jillahi (`ward-15-05-06`) | 1 / 16 | 8 | `6.3%` |
| Polling unit | Kacacciya, Kofar Jauro, code 009 (`pu-15-05-06-009`) | 1 / 1 | 8 | `100%` |

Sibling areas with no published result showed 0 published units, not a copy of the Gombe votes. North Central, North West, South East, South South, and South West were 0. In the North East, only Gombe was 1. In Gombe, only Funakaye was 1. In Funakaye, only Jillahi was 1. The ward list showed the one published polling unit.

The same polling-unit URL was opened directly. Android Chrome, after the homepage loaded Test Election, showed the same voter statistics: registered 10, accredited 8, issued 10, unused 2, spoilt 0, rejected 0, valid 8, cast 8, and the not-a-declared-winner sentence for NRM.

Zone names are classifications in the results response (`north-east` and the other five). They are not edited as stored geography records by this portal.

## Figure reconciliation

The same figures appear in three places.

Production D1, read-only, `rows_written: 0`, query time 0.92 ms, 23 rows read. One active submission, status `SUBMITTED`, polling unit `pu-15-05-06-009`:

- registered 10, accredited 8, issued 10, unused 2, spoilt 0, rejected 0
- total valid votes 8, total votes cast 8
- 22 party rows: NRM party `0dddfc65-b827-4af2-bd83-6519042a3b0a` has 8; every other party row has 0

Production API national `data.voterStatistics` and `data.partyResults` match those numbers. Valid 8 plus rejected 0 equals votes cast 8. Issued 10 minus unused 2 equals 8.

The live website, on desktop through every geographic level and on Android Chrome, showed those same numbers. Party vote sum is 8. The site did not turn the 176,845 unpublished units into zero-vote results.

`1 / 258 = 0.387%`, shown as 0.4%. `1 / 16 = 6.25%`, shown as 6.3%. `1 / 176846` no longer shows as a bare 0% when one unit is published.

A new multi-thousand synthetic election was not created. The only published production election is this one-unit result, and adding submissions to it would change the public totals.

## Cache and retry

Public fetches do not use the HTTP cache (`no-store`). Timeout is 20 seconds. One retry, after 400 ms, runs only for status 0 or 500 and above. A 404 is returned immediately. The national API cache header is `public, max-age=30, s-maxage=60, stale-while-revalidate=120`, so a public response can be reused for a short time and is not kept indefinitely. The homepage is a prerendered Next.js page; the election list is loaded in the browser after that.

## APK download

The published object was left as it is. It was not replaced.

- Package `com.electionresults.field`
- Version name 1.0.0, version code 1
- File name `Independent-Collation.apk`
- 57,004,728 bytes (shown as 54.4 MB in the panel; Chrome’s prompt said 57.00 MB)
- SHA-256 `EA3981B2E0CCB79B7C1BC76F03423A5FBE91DF897AAF729D238A2804A301CF8C`
- Uploaded 2026-12-07 15:56:17 UTC
- Channel `production`
- Manifest `apiBaseUrl` is the production worker

Desktop, on the deployed site:

- Opening Download App fetched only `/api/v1/public/app/android/latest`. It did not request `/download`.
- The button read “Download APK”. There was no configuration error.
- One click created one anchor: `https://erms-api-production.hassankabeer8935.workers.dev/api/v1/public/app/android/latest/download` with download name `Independent-Collation.apk`.
- The button became “Download started” and was disabled. A second click on it did not run.
- Download directly is a separate control. One click on it created a second, deliberate anchor click. The count went from 1 to 2 only because that second control was used on purpose.
- Closing and opening the panel returned to “Download APK” and did not add another click.

Android Chrome on the connected phone:

- The homepage showed Test Election and President.
- Download App opened the short panel, version 1.0.0 · 54.4 MB, button still “Download APK”. Nothing downloaded on open.
- One tap on Download APK made Chrome ask “Download file again? Independent-Collation.apk (57.00 MB)”. That is Chrome seeing the copy already in Downloads from 12:01, which is 57,004,728 bytes. The prompt was cancelled, so a second file was not written.
- The panel behind the prompt had already moved to the started state and showed Download directly.

The panel does not say the file finished downloading or that the app was installed. The steps say to open the file and tap Install.

## Vercel build and deployment

Local production build, with `NEXT_PUBLIC_API_BASE_URL` and `API_BASE_URL` set to the production worker:

- Next.js 16.5.0, compiled successfully, TypeScript finished, 7 pages generated.
- Routes: `/` static, `/results` dynamic, `/results/[electionId]` dynamic, `/results/unavailable` static, `/search` dynamic.
- `tsc --noEmit` exited 0.
- `pnpm test` in `apps/public-web`: 7 tests passed (4 API, 3 page).
- The built client chunks contain the production worker host. They do not contain `localhost:8787`.
- `ignoreBuildErrors` was not used.

Vercel project `erms-public-web` (`prj_C74bBWdunclSNjbhe4IIPuEfUk7x`), root directory `apps/public-web`, production branch `main`, GitHub `Shakefire/independentcollation`.

Push of `9b569e4` produced deployment `dpl_9NWF42VcW2jTzbAxbCqw3R5nE9fL`, readyState `READY`, target production. The production domain `erms-public-web.vercel.app` is verified on that project. The live JavaScript contains “Download started” and `<0.1%`, which were not in the previous bundle.

Rollback, if needed: promote the previous production deployment `erms-public-nduge901q` (Ready, before this push), or revert commit `9b569e4`. No database migration and no Worker release are part of this change.

## Live retrieval evidence

Desktop browser, after the new deployment:

1. Homepage left “Loading published elections...” and showed Test Election / President.
2. View results opened the national page. NRM 8, valid 8, cast 8, registered 10, accredited 8, issued 10, unused 2, spoilt 0, rejected 0, published 1, not published 176,845, chart `<0.1%`.
3. North East, Gombe, Funakaye, Jillahi, and polling unit 009 were opened by clicking. Figures stayed on the same submission.
4. Refresh/deep link of the polling-unit URL kept the election, contest, and unit.
5. The unknown election URL became `/results/unavailable` without Test Election numbers.
6. Resource timing for the results calls used the production worker. No “service unavailable” banner appeared on the successful pages. The page text did not contain `NEXT_PUBLIC_API_BASE_URL is not configured`.

Android Chrome showed the homepage election card and, later, the same voter statistics.

A full Chrome console-message export was not saved. What was checked is the visible page text, the resource timing of the API calls, and the download click count.

## Performance

| Measurement | Result |
| --- | --- |
| Election list, curl | 0.67 s, 556 bytes |
| Election detail, browser | 228 ms |
| National results, curl | 1.31 s, 7,429 bytes |
| National results, browser | 576 ms |
| Gombe state results, curl | 0.94 s, 8,038 bytes |
| D1 read of the published submission | 0.92 ms, 23 rows, 0 rows written |
| APK metadata | 0.65 s, 763 bytes |

The national page does not download 176,846 polling-unit records. A concurrent visitor load test was not run.

## Regression tests

In `apps/public-web/tests/api.test.ts`:

- A network error is not classified as unpublished.
- HTTP 404 `NOT_PUBLISHED` is unpublished.
- `formatCoveragePercent(0, 1)` is `<0.1%`, `(0, 0)` is `0%`, `(6.3, 1)` is `6.3%`.

In `apps/public-web/tests/pages.test.tsx`:

- Opening the download panel does not call the download URL.
- One Download APK click changes the button to “Download started”.
- A second click does not create another anchor click.

## Remaining gaps

- Withdraw and republish were not run again against a live election. The unpublished block was tested. The genuine Test Election was left published.
- No new synthetic election with thousands of polling units was loaded. Reconciliation is for the one published production submission.
- Concurrent public load was not measured.
- The first bytes of the APK were not saved in this pass. The HEAD response, the manifest SHA-256, the size, and the file already on the phone (57,004,728 bytes) identify the same object. Chrome asked to download that 57.00 MB file and the prompt was cancelled.
- The “Downloading Independent Collation...” label is set at the start of the click, then replaced by “Download started” in the same turn, because the browser is handed the file immediately. The painted confirmation is “Download started”, and the button is disabled. The panel does not claim the download or the install has finished.
