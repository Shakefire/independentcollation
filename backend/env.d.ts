declare module "cloudflare:test" {
  // Bind Vitest's `env` to the Worker Env, plus the migrations helper binding.
  interface ProvidedEnv extends Env {
    TEST_MIGRATIONS: D1Migration[];
  }
}

interface Env {
  /** Present only under Vitest miniflare bindings. */
  TEST_MIGRATIONS?: D1Migration[];
  /** R2 S3 API credentials for presigned URLs (Worker secrets / .dev.vars). */
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  R2_S3_ENDPOINT?: string;
  /** Local-only: keep authorize/complete on Miniflare R2 binding despite S3 creds. */
  R2_FORCE_BINDING_SIMULATION?: string;
}
