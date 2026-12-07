# Android release signing

Independent Collation release builds are signed with a dedicated upload key. Release builds fail when signing credentials are missing. They never fall back to the Android debug keystore.

## This release

| Item | Value |
| --- | --- |
| APK | `releases/android/independent-collation-release.apk` |
| Size | 56,488,073 bytes (53.9 MB) |
| Package | `com.electionresults.field` |
| Version name | 1.0.0 |
| Version code | 1 |
| Launcher label | Independent Collation |
| ABIs | `arm64-v8a`, `armeabi-v7a`, `x86_64` |
| Signature scheme | APK Signature Scheme v2, verified |
| Signer | `CN=Independent Collation, OU=Release, O=Independent Collation, C=NG` |
| Key algorithm | RSA 2048 |
| Alias | `independent-collation-upload` |
| Certificate SHA-256 | `8D:87:7F:AE:DD:F2:F3:A4:90:9E:CB:89:60:61:93:BC:AE:0E:E6:21:0D:AB:C8:65:3D:9F:78:C2:AC:BA:74:0E` |
| Certificate SHA-1 | `E9:97:3A:70:1C:BF:97:C6:55:78:D9:AA:93:7E:A4:A2:2E:52:C2:C8` |
| Production API | `https://erms-api-production.hassankabeer8935.workers.dev` |

The APK signer certificate matches the upload keystore. The certificate subject is not the Android debug certificate, and the manifest is not debuggable.

`https://erms-api-production.hassabeerkabeer8935.workers.dev` does not exist (DNS NXDOMAIN). The live production Worker, named in `backend/wrangler.toml` and returning `{"success":true,"data":{"status":"ok"}}` from `/api/v1/health`, is `erms-api-production.hassankabeer8935.workers.dev`. The release APK contains that URL. It does not contain the nonexistent host, `http://10.0.2.2:8787`, or `http://localhost`.

## Keystore location and backup

The private key is outside the Git repository:

`%LOCALAPPDATA%\IndependentCollation\release-keystore\`

That folder contains:

- `independent-collation-upload.jks` — the upload keystore
- `store-password.txt` — the keystore and key password
- `key.properties` — the same credentials in Gradle form

Gradle reads a gitignored copy at `apps/mobile/android/key.properties`. `storeFile` points at the keystore above. `apps/mobile/android/.gitignore` ignores `key.properties`, `*.jks`, and `*.keystore`.

Back up the whole `release-keystore` folder to offline storage that is not this machine and not Git. A future update of `com.electionresults.field` must be signed with this same key. If the keystore or its password is lost, installed copies cannot be upgraded in place. Do not put the password, `key.properties`, or the `.jks` file in documentation, chat logs, or the repository.

The password was generated for this key only. It is not recorded in this file.

## How release builds are signed

`apps/mobile/android/app/build.gradle.kts` loads, in order:

1. `RELEASE_STORE_FILE`, `RELEASE_STORE_PASSWORD`, `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD` when all four are set
2. otherwise `apps/mobile/android/key.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`)

`assembleRelease` and the release package/sign tasks call a check before signing. If any value is missing, or the keystore file is not present, Gradle stops with an error. The release build type never uses `signingConfigs.debug`.

Debug builds are unchanged and can still run without the release keystore.

## Build a release APK

From `apps/mobile`, with `android/key.properties` in place (or the four environment variables set):

```bash
flutter pub get
flutter build apk --release --dart-define=APP_ENV=production --dart-define=API_BASE_URL=https://erms-api-production.hassankabeer8935.workers.dev
```

Copy the output to `releases/android/independent-collation-release.apk` when publishing a named artifact. That APK path is gitignored.

Verify the result:

```bash
apksigner verify --verbose --print-certs app-release.apk
aapt dump badging app-release.apk
```

Confirm the SHA-256 digest matches the table above, the package is `com.electionresults.field`, and `application-debuggable` is absent.

An Android App Bundle for Play uses the same signing configuration:

```bash
flutter build appbundle --release --dart-define=APP_ENV=production --dart-define=API_BASE_URL=https://erms-api-production.hassankabeer8935.workers.dev
```

## Google Play App Signing

Use this keystore as the upload key. Let Google hold the app signing key.

1. Create the app in Play Console with package name `com.electionresults.field`. Do not change that id; a different id is a different application.
2. Enroll in Play App Signing. Choose the option where Google generates the app signing key.
3. Upload an Android App Bundle signed with `independent-collation-upload`. Play checks the upload certificate against the SHA-256 above.
4. Play re-signs what users download with Google's app signing key. Sideload installs of `independent-collation-release.apk` stay tied to this upload certificate, so an update from that APK still requires this keystore.
5. If the upload key is later lost, request an upload-key reset in Play Console. That does not change the app signing key for Play installs, but it does not let you update sideloaded copies that were signed with the lost key.

Do not send the `.jks` file or the password to Google. Play only needs the signed bundle, or a certificate export if the console asks you to register the upload certificate.

## Checks for this build

- `flutter pub get` completed.
- `flutter analyze` reported 62 issues: infos, plus one pre-existing warning (`dead_code` in `test/offline_sync_test.dart`). It reported no errors. The default analyzer exits non-zero when any warning or info is present.
- `flutter test`: 42 passed. Three golden image comparisons failed (`golden splash`, `golden empty`, `golden login`) because text pixels do not match the stored images on this machine. Widget tests still assert the splash text is `Independent Collation`, and the change-password validation message uses `AppColors.error`.
