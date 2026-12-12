import { PRODUCTION_API_BASE_URL, apiBaseUrl } from "@/lib/api";

export type AndroidReleaseMeta = {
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
  downloadPath: string;
  downloadFileName: string;
  platformNote: string;
};

export type DownloadPhase =
  | "idle"
  | "preparing"
  | "started"
  | "downloading"
  | "completed"
  | "failed";

function apkApiBase(): string {
  try {
    return apiBaseUrl();
  } catch {
    return PRODUCTION_API_BASE_URL;
  }
}

export function androidApkDownloadUrl(): string {
  const override = process.env.NEXT_PUBLIC_ANDROID_APK_URL?.trim();
  if (override) return override.replace(/\/$/, "");
  return `${apkApiBase()}/api/v1/public/app/android/latest/download`;
}

export function androidApkMetaUrl(): string {
  const override = process.env.NEXT_PUBLIC_ANDROID_APK_META_URL?.trim();
  if (override) return override.replace(/\/$/, "");
  return `${apkApiBase()}/api/v1/public/app/android/latest`;
}

export async function fetchAndroidReleaseMeta(): Promise<AndroidReleaseMeta> {
  const response = await fetch(androidApkMetaUrl(), { cache: "no-store" });
  const body = (await response.json().catch(() => null)) as
    | { success: true; data: AndroidReleaseMeta }
    | { success: false; error?: { message?: string } }
    | null;
  if (!response.ok || !body || !("data" in body)) {
    const message =
      body && "error" in body && body.error?.message
        ? body.error.message
        : "The Android app download is temporarily unavailable.";
    throw new Error(message);
  }
  return body.data;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "Unknown size";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}
