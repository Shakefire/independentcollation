#!/usr/bin/env node
/**
 * Validate and upload an approved Independent Collation release APK to R2.
 * Uses AWS Signature V4 (no extra npm dependency).
 *
 *   node scripts/upload-android-release.mjs --apk "releases/android/independent-collation-field-1.0.0.apk"
 *
 * Requires R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (env or backend/.dev.vars).
 */
import { createHash, createHmac } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { basename, resolve } from "node:path";
import { spawnSync } from "node:child_process";

function loadDevVars() {
  const path = resolve("backend/.dev.vars");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function findAapt() {
  const sdk =
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    resolve(process.env.LOCALAPPDATA || "", "Android/Sdk");
  const buildTools = resolve(sdk, "build-tools");
  if (!existsSync(buildTools)) return null;
  for (const version of readdirSync(buildTools).sort().reverse()) {
    const aapt = resolve(
      buildTools,
      version,
      process.platform === "win32" ? "aapt.exe" : "aapt",
    );
    if (existsSync(aapt)) return aapt;
  }
  return null;
}

function verifyApk(apkPath, expectedApi) {
  const aapt = findAapt();
  if (!aapt) throw new Error("aapt not found. Install Android build-tools.");
  const result = spawnSync(aapt, ["dump", "badging", apkPath], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`aapt failed: ${result.stderr || result.stdout}`);
  const out = result.stdout;
  const pkg =
    /package: name='([^']+)'[\s\S]*?versionCode='(\d+)'[\s\S]*?versionName='([^']+)'/.exec(
      out,
    );
  const label = /application-label:'([^']+)'/.exec(out);
  if (!pkg) throw new Error("Could not parse package identity from aapt.");
  if (pkg[1] !== "com.electionresults.field") {
    throw new Error(`Refusing upload: packageId is ${pkg[1]}`);
  }
  if (label && label[1] !== "Independent Collation") {
    throw new Error(`Refusing upload: app label is ${label[1]}`);
  }
  const raw = readFileSync(apkPath);
  if (!raw.toString("latin1").includes(expectedApi)) {
    throw new Error(`Refusing upload: production API URL not found in APK.`);
  }
  return {
    packageId: pkg[1],
    versionCode: Number(pkg[2]),
    versionName: pkg[3],
  };
}

function hmac(key, data) {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data) {
  return createHash("sha256").update(data).digest("hex");
}

async function putObject({
  endpoint,
  bucket,
  key,
  body,
  contentType,
  accessKey,
  secretKey,
  region = "auto",
}) {
  const url = new URL(`${endpoint.replace(/\/$/, "")}/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`);
  const amzDate = new Date()
    .toISOString()
    .replace(/[:-]|\.\d{3}/g, "")
    .replace("Z", "Z");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);
  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${url.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    url.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch(url, {
    method: "PUT",
    headers: {
      "content-type": contentType,
      "content-length": String(body.length),
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      authorization,
      "cache-control": "public, max-age=300, must-revalidate",
    },
    body,
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`R2 PUT ${key} failed (${response.status}): ${text.slice(0, 400)}`);
  }
}

async function main() {
  loadDevVars();
  const apkPath = resolve(
    argValue("--apk") || "releases/android/independent-collation-field-1.0.0.apk",
  );
  const expectedApi =
    argValue("--api-url") ||
    process.env.EXPECTED_API_BASE_URL ||
    "https://erms-api-production.hassankabeer8935.workers.dev";
  const bucket = process.env.R2_RELEASES_BUCKET || "erms-production-releases";
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKey = process.env.R2_ACCESS_KEY_ID;
  const secretKey = process.env.R2_SECRET_ACCESS_KEY;
  const endpoint =
    process.env.R2_S3_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`;

  if (!existsSync(apkPath)) throw new Error(`APK not found: ${apkPath}`);
  if (!accountId || !accessKey || !secretKey) {
    throw new Error("R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY are required.");
  }

  console.log(`Verifying ${basename(apkPath)}…`);
  const identity = verifyApk(apkPath, expectedApi);
  const versionName = argValue("--version") || identity.versionName;
  const bytes = readFileSync(apkPath);
  const hash = sha256Hex(bytes).toUpperCase();
  const uploadedAt = new Date().toISOString();
  const manifest = {
    productName: "Independent Collation",
    packageId: identity.packageId,
    versionName,
    versionCode: identity.versionCode,
    fileName: "Independent-Collation.apk",
    contentType: "application/vnd.android.package-archive",
    byteSize: bytes.length,
    sha256: hash,
    uploadedAt,
    apiBaseUrl: expectedApi,
    channel: "production",
  };
  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2), "utf8");

  const keys = {
    latestApk: "independent-collation/releases/android/latest/Independent-Collation.apk",
    latestMeta: "independent-collation/releases/android/latest/manifest.json",
    versionApk: `independent-collation/releases/android/versions/${versionName}/Independent-Collation.apk`,
    versionMeta: `independent-collation/releases/android/versions/${versionName}/manifest.json`,
  };

  const common = { endpoint, bucket, accessKey, secretKey };
  console.log(`Uploading to r2://${bucket} (${bytes.length} bytes)…`);
  await putObject({
    ...common,
    key: keys.latestApk,
    body: bytes,
    contentType: "application/vnd.android.package-archive",
  });
  await putObject({
    ...common,
    key: keys.versionApk,
    body: bytes,
    contentType: "application/vnd.android.package-archive",
  });
  await putObject({
    ...common,
    key: keys.latestMeta,
    body: manifestBytes,
    contentType: "application/json",
  });
  await putObject({
    ...common,
    key: keys.versionMeta,
    body: manifestBytes,
    contentType: "application/json",
  });

  console.log(JSON.stringify({ ok: true, bucket, manifest, keys }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
