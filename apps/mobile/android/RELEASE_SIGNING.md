# Android release signing

Release builds are signed with the Independent Collation upload key. They fail if credentials are missing. They do not fall back to the debug keystore.

The keystore and passwords live outside this repository. Setup, backup, and the release build command are documented in `docs/ANDROID_RELEASE_SIGNING.md`.

Do not commit `android/key.properties`, `*.jks`, or `*.keystore`.
