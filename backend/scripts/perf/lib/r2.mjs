import { AwsClient } from "aws4fetch";
import { randomBytes } from "node:crypto";

export function createR2Client(r2) {
  if (!r2.accessKeyId || !r2.secretAccessKey || !r2.accountId || !r2.bucketName) {
    return null;
  }
  const endpoint = r2.endpoint || `https://${r2.accountId}.r2.cloudflarestorage.com`;
  const client = new AwsClient({
    accessKeyId: r2.accessKeyId,
    secretAccessKey: r2.secretAccessKey,
    service: "s3",
    region: "auto",
  });
  return { client, endpoint: endpoint.replace(/\/$/, ""), bucket: r2.bucketName };
}

export async function putObject(r2Client, key, bytes, contentType, attempts = 3) {
  const url = new URL(`${r2Client.endpoint}/${r2Client.bucket}/${key}`);
  url.searchParams.set("X-Amz-Expires", "3600");
  const signed = await r2Client.client.sign(
    new Request(url.toString(), {
      method: "PUT",
      headers: {
        "content-type": contentType,
        "content-length": String(bytes.byteLength),
      },
    }),
    { aws: { signQuery: true } },
  );
  const started = performance.now();
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(signed.url, {
        method: "PUT",
        headers: { "content-type": contentType },
        body: bytes,
      });
      return {
        ok: response.ok,
        status: response.status,
        elapsedMs: performance.now() - started,
        etag: response.headers.get("etag"),
        bytes: bytes.byteLength,
      };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) continue;
    }
  }
  return {
    ok: false,
    status: 0,
    elapsedMs: performance.now() - started,
    error: lastError instanceof Error ? lastError.message : String(lastError),
    bytes: bytes.byteLength,
  };
}

export function objectKey(runId, label) {
  return `evidence/perf/${runId}/${label}-${randomBytes(4).toString("hex")}`;
}
