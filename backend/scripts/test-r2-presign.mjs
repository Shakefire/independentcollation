/**
 * Integration smoke test: real R2 S3 credentials from .dev.vars.
 * Validates presigned PUT + HEAD against erms-local-evidence.
 * Does not deploy Workers or mutate production submission data.
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";
import { AwsClient } from "aws4fetch";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envText = readFileSync(resolve(root, ".dev.vars"), "utf8");
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);

const required = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
];
for (const key of required) {
  if (!env[key]) {
    console.error(`Missing ${key} in .dev.vars`);
    process.exit(1);
  }
}

const endpoint =
  env.R2_S3_ENDPOINT || `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
const key = `evidence/presign-smoke/${Date.now()}-${randomBytes(6).toString("hex")}.bin`;
const body = Buffer.from("ERMS-presign-smoke-test");
const contentType = "application/octet-stream";

const client = new AwsClient({
  accessKeyId: env.R2_ACCESS_KEY_ID,
  secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  service: "s3",
  region: "auto",
});

const putUrl = new URL(`${endpoint}/${env.R2_BUCKET_NAME}/${key}`);
putUrl.searchParams.set("X-Amz-Expires", "300");
const signedPut = await client.sign(
  new Request(putUrl.toString(), {
    method: "PUT",
    headers: { "content-type": contentType, "content-length": String(body.byteLength) },
  }),
  { aws: { signQuery: true } },
);

const putRes = await fetch(signedPut.url, {
  method: "PUT",
  headers: { "content-type": contentType },
  body,
});
if (!putRes.ok) {
  console.error("Presigned PUT failed", putRes.status, await putRes.text());
  process.exit(1);
}

const headUrl = new URL(`${endpoint}/${env.R2_BUCKET_NAME}/${key}`);
headUrl.searchParams.set("X-Amz-Expires", "300");
const signedHead = await client.sign(new Request(headUrl.toString(), { method: "HEAD" }), {
  aws: { signQuery: true },
});
const headRes = await fetch(signedHead.url, { method: "HEAD" });
if (!headRes.ok) {
  console.error("Presigned HEAD failed", headRes.status);
  process.exit(1);
}

const getUrl = new URL(`${endpoint}/${env.R2_BUCKET_NAME}/${key}`);
getUrl.searchParams.set("X-Amz-Expires", "300");
const signedGet = await client.sign(new Request(getUrl.toString(), { method: "GET" }), {
  aws: { signQuery: true },
});
const getRes = await fetch(signedGet.url);
const got = Buffer.from(await getRes.arrayBuffer());
if (!getRes.ok || !got.equals(body)) {
  console.error("Presigned GET mismatch", getRes.status);
  process.exit(1);
}

const delUrl = new URL(`${endpoint}/${env.R2_BUCKET_NAME}/${key}`);
delUrl.searchParams.set("X-Amz-Expires", "300");
const signedDel = await client.sign(new Request(delUrl.toString(), { method: "DELETE" }), {
  aws: { signQuery: true },
});
await fetch(signedDel.url, { method: "DELETE" });

console.log(
  JSON.stringify(
    {
      ok: true,
      bucket: env.R2_BUCKET_NAME,
      endpoint,
      objectKey: key,
      putStatus: putRes.status,
      headContentLength: headRes.headers.get("content-length"),
      sha256: createHash("sha256").update(body).digest("hex"),
    },
    null,
    2,
  ),
);
