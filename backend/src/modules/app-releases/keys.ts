/** Canonical object keys for field-app APK distribution in R2. */

export const RELEASE_ROOT = "independent-collation/releases/android";
export const LATEST_APK_KEY = `${RELEASE_ROOT}/latest/Independent-Collation.apk`;
export const LATEST_META_KEY = `${RELEASE_ROOT}/latest/manifest.json`;

export function versionedApkKey(version: string): string {
  return `${RELEASE_ROOT}/versions/${version}/Independent-Collation.apk`;
}

export function versionedMetaKey(version: string): string {
  return `${RELEASE_ROOT}/versions/${version}/manifest.json`;
}

export type AndroidApkManifest = {
  productName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  fileName: string;
  contentType: string;
  byteSize: number;
  sha256: string;
  uploadedAt: string;
  apiBaseUrl: string;
  channel: "production";
  notes?: string;
};
