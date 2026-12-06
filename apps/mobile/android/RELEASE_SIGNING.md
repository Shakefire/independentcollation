# Android release signing

Release builds use `android/key.properties` and `android/app/erms-release.jks`.

These files are gitignored. Do not commit them.

Restore locally before building:

1. Place `erms-release.jks` at `android/app/erms-release.jks`
2. Create `android/key.properties` with `storePassword`, `keyPassword`, `keyAlias`, `storeFile`

Production API URL is supplied at build time:

```bash
flutter build apk --release --dart-define=APP_ENV=production --dart-define=API_BASE_URL=https://erms-api-production.hassankabeer8935.workers.dev
```
