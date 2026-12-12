import { AppError } from "../../shared/errors";
import {
  LATEST_APK_KEY,
  LATEST_META_KEY,
  type AndroidApkManifest,
} from "./keys";

/**
 * Prefer the dedicated releases bucket; fall back to the evidence bucket using the
 * same object-key namespace when RELEASES credentials/bindings are not yet complete.
 */
async function getReleaseObject(
  env: Env,
  key: string,
): Promise<R2ObjectBody | null> {
  const releases = (env as Env & { RELEASES_BUCKET?: R2Bucket }).RELEASES_BUCKET;
  if (releases) {
    const fromReleases = await releases.get(key);
    if (fromReleases) return fromReleases;
  }
  if (env.EVIDENCE_BUCKET) {
    const fromEvidence = await env.EVIDENCE_BUCKET.get(key);
    if (fromEvidence) return fromEvidence;
  }
  return null;
}

export async function readLatestAndroidManifest(
  env: Env,
): Promise<AndroidApkManifest> {
  const object = await getReleaseObject(env, LATEST_META_KEY);
  if (!object) {
    throw new AppError(
      404,
      "RELEASE_NOT_FOUND",
      "No approved Android app release is available for download yet.",
    );
  }
  const text = await object.text();
  let parsed: AndroidApkManifest;
  try {
    parsed = JSON.parse(text) as AndroidApkManifest;
  } catch {
    throw new AppError(
      500,
      "RELEASE_MANIFEST_INVALID",
      "The release manifest could not be read.",
    );
  }
  if (
    parsed.packageId !== "com.electionresults.field" ||
    parsed.channel !== "production" ||
    !parsed.versionName ||
    !parsed.sha256
  ) {
    throw new AppError(
      500,
      "RELEASE_MANIFEST_INVALID",
      "The release manifest failed validation.",
    );
  }
  return parsed;
}

export async function getLatestAndroidApkObject(env: Env): Promise<R2ObjectBody> {
  const object = await getReleaseObject(env, LATEST_APK_KEY);
  if (!object) {
    throw new AppError(
      404,
      "RELEASE_NOT_FOUND",
      "No approved Android app release is available for download yet.",
    );
  }
  return object;
}
