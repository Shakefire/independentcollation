import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = join(__dirname, "../../..");
export const REPORT_DIR = join(BACKEND_ROOT, ".load-reports");
export const FIXTURE_PREFIX = "perf";

export const VU_WAVES = [100, 1_000, 5_000, 10_000, 30_000];
export const TRANSFER_WAVES = [1_000, 3_000, 5_000, 10_000];
export const AUTH_WAVES = [10, 50, 100, 250];
export const RESULT_WAVES = [50, 100, 250, 500];

export const FILE_PROFILES = {
  EC8A_IMAGE: {
    mime: "image/jpeg",
    ext: "jpg",
    method: "DIRECT",
    sizesMiB: [1, 4, 8],
  },
  SUPPORTING_DOCUMENT: {
    mime: "application/pdf",
    ext: "pdf",
    method: "DIRECT",
    sizesMiB: [1, 5, 10],
  },
  DECLARATION_VIDEO: {
    mime: "video/mp4",
    ext: "mp4",
    method: "MULTIPART",
    sizesMiB: [10, 50, 100],
  },
};

export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
export const GEO = {
  stateId: "st-perf-ld",
  lgaId: "lga-perf-ld-01",
  wardId: "ward-perf-ld-01-01",
};

export function readDevVars() {
  try {
    const text = readFileSync(join(BACKEND_ROOT, ".dev.vars"), "utf8");
    return Object.fromEntries(
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#") && line.includes("="))
        .map((line) => {
          const i = line.indexOf("=");
          return [line.slice(0, i), line.slice(i + 1)];
        }),
    );
  } catch {
    return {};
  }
}

export function loadConfig(overrides = {}) {
  const vars = readDevVars();
  const profile = (overrides.profile || process.env.PERF_PROFILE || "smoke").toLowerCase();
  const fixtureCount = Number(
    overrides.fixtureCount ||
      process.env.PERF_FIXTURE_COUNT ||
      (profile === "full" ? 30_000 : 100),
  );
  return {
    profile,
    fixtureCount,
    runId: overrides.runId || process.env.PERF_RUN_ID || `perf-${Date.now().toString(36)}`,
    baseUrl: (process.env.BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, ""),
    adminEmail: process.env.PERF_ADMIN_EMAIL || "perf-admin@erms.local",
    adminPassword: process.env.PERF_ADMIN_PASSWORD || "Perf-Admin-Password1!",
    officerPassword: process.env.PERF_OFFICER_PASSWORD || "Perf-Officer-Password1!",
    apiConcurrency: Number(process.env.PERF_API_CONCURRENCY || (profile === "full" ? 16 : 8)),
    transferConcurrency: Number(
      process.env.PERF_TRANSFER_CONCURRENCY || (profile === "full" ? 48 : 16),
    ),
    confirmLarge: process.env.LOAD_CONFIRM === "YES",
    sessionSecret: vars.SESSION_SECRET || "",
    r2: {
      accountId: vars.R2_ACCOUNT_ID || "",
      accessKeyId: vars.R2_ACCESS_KEY_ID || "",
      secretAccessKey: vars.R2_SECRET_ACCESS_KEY || "",
      bucketName: vars.R2_BUCKET_NAME || "",
      endpoint: vars.R2_S3_ENDPOINT || "",
    },
    forceBinding: vars.R2_FORCE_BINDING_SIMULATION === "1",
  };
}

/** Rough cost/size estimate before data-plane waves (bytes only; not a Cloudflare bill). */
export function estimateDataPlaneBytes(transfers, avgMiB) {
  return {
    transfers,
    avgMiB,
    totalBytes: transfers * avgMiB * 1024 * 1024,
    totalGiB: (transfers * avgMiB) / 1024,
  };
}
