/**
 * Cloudflare Worker bindings used by the ERMS API.
 * Resource IDs live in wrangler.toml — never hardcode them here.
 */
export type ErmsBindings = {
  DB: D1Database;
  EVIDENCE_BUCKET: R2Bucket;
  /** Approved field-app APK releases (private; served via public Worker download routes). */
  RELEASES_BUCKET?: R2Bucket;
  /** Async evidence integrity verification (optional in local until queue created). */
  EVIDENCE_VERIFY_QUEUE?: Queue;
  ENVIRONMENT: string;
  ALLOWED_ORIGINS: string;
  /** Required for authenticated routes; set via secrets / .dev.vars. */
  SESSION_SECRET?: string;
  /** R2 S3 API credentials for short-lived presigned upload/download URLs. */
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  /** Optional override for local S3-compatible R2 endpoint. */
  R2_S3_ENDPOINT?: string;
  /** Local-only: force binding simulation even when S3 creds are present. */
  R2_FORCE_BINDING_SIMULATION?: string;
};

export type AppEnv = ErmsBindings;
