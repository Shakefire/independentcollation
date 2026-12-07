# Android APK distribution (Independent Collation)

## Public website

The Public Results site header shows **Independent Collation** and a primary **Download App** action only. Clicking Download App opens the download panel, starts the APK fetch, and shows:

- Preparing / started / downloading (with % only when `Content-Length` is available) / completed / failed
- Installation steps (download ≠ installed)
- Desktop note that the APK is for Android phones

Stable download URL (Worker route):

`https://erms-api-production.hassankabeer8935.workers.dev/api/v1/public/app/android/latest/download`

Metadata:

`https://erms-api-production.hassankabeer8935.workers.dev/api/v1/public/app/android/latest`

Optional Vercel overrides: `NEXT_PUBLIC_ANDROID_APK_URL`, `NEXT_PUBLIC_ANDROID_APK_META_URL`.

## R2 layout

```
independent-collation/releases/android/
  latest/Independent-Collation.apk
  latest/manifest.json
  versions/<version>/Independent-Collation.apk
  versions/<version>/manifest.json
```

Buckets:

- `erms-production-releases` — dedicated releases bucket (created)
- `erms-local-releases` — local/dev companion (created)
- Objects were first published under the same keys in `erms-production-evidence` because the existing R2 S3 API token is scoped to that bucket. The Worker reads `RELEASES_BUCKET` first, then falls back to `EVIDENCE_BUCKET` for those keys.

## Upload approved builds

```bash
node scripts/upload-android-release.mjs --apk releases/android/independent-collation-field-1.0.0.apk --version 1.0.0
```

The script refuses upload unless:

- package id is `com.electionresults.field`
- label is Independent Collation
- production API URL is embedded
- SHA-256 / size are recorded in `manifest.json`

Set `R2_RELEASES_BUCKET=erms-production-releases` once the API token can write that bucket.

## Worker deploy requirement

Serving downloads requires a Worker deploy that includes:

- `RELEASES_BUCKET` binding (optional if evidence fallback is acceptable)
- public routes `/api/v1/public/app/android/latest` and `…/download`

Do not expose R2 credentials to the public website.
