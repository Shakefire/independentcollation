import { AwsClient } from "aws4fetch";
import { AppError } from "../../shared/errors";

export type R2S3Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  /** Optional jurisdiction endpoint host override for local S3 API. */
  endpoint?: string;
};

export function readR2S3Config(env: Env): R2S3Config | null {
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const bucketName = env.R2_BUCKET_NAME?.trim();
  if (!accessKeyId || !secretAccessKey || !accountId || !bucketName) {
    return null;
  }
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    endpoint: env.R2_S3_ENDPOINT?.trim() || undefined,
  };
}

export function requireR2S3Config(env: Env): R2S3Config {
  const config = readR2S3Config(env);
  if (!config) {
    throw new AppError(
      503,
      "R2_PRESIGN_NOT_CONFIGURED",
      "Direct R2 upload credentials are not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
    );
  }
  return config;
}

/**
 * True when clients should PUT via the R2 binding instead of real S3 presigns.
 * Always on in `test` so Vitest stays isolated from remote R2 even if `.dev.vars`
 * has credentials. Set `R2_FORCE_BINDING_SIMULATION=1` for local wrangler when the
 * Miniflare R2 binding must stay coherent with authorize/complete (presigns target
 * remote R2; the local binding does not see those objects without `remote=true`).
 * Local (non-prod) without S3 secrets also simulates.
 */
export function useBindingUploadSimulation(env: Env): boolean {
  const environment = String(env.ENVIRONMENT);
  if (environment === "test") return true;
  if (String(env.R2_FORCE_BINDING_SIMULATION || "") === "1" && environment !== "production") {
    return true;
  }
  return environment !== "production" && !readR2S3Config(env);
}

function s3ObjectUrl(config: R2S3Config, key: string, query?: Record<string, string>): string {
  const endpoint =
    config.endpoint ?? `https://${config.accountId}.r2.cloudflarestorage.com`;
  const base = `${endpoint.replace(/\/$/, "")}/${config.bucketName}/${key
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
  if (!query || Object.keys(query).length === 0) return base;
  const params = new URLSearchParams(query);
  return `${base}?${params.toString()}`;
}

function createAwsClient(config: R2S3Config): AwsClient {
  return new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  });
}

export async function presignPutObject(
  config: R2S3Config,
  input: {
    key: string;
    contentType: string;
    expiresSeconds: number;
    contentLength?: number;
  },
): Promise<{ url: string; headers: Record<string, string> }> {
  const client = createAwsClient(config);
  const url = new URL(s3ObjectUrl(config, input.key));
  url.searchParams.set("X-Amz-Expires", String(input.expiresSeconds));
  const headers: Record<string, string> = {
    "content-type": input.contentType,
  };
  if (input.contentLength !== undefined) {
    headers["content-length"] = String(input.contentLength);
  }
  const signed = await client.sign(
    new Request(url.toString(), { method: "PUT", headers }),
    { aws: { signQuery: true } },
  );
  return {
    url: signed.url,
    headers: { "content-type": input.contentType },
  };
}

export async function presignUploadPart(
  config: R2S3Config,
  input: {
    key: string;
    uploadId: string;
    partNumber: number;
    expiresSeconds: number;
  },
): Promise<{ url: string; partNumber: number }> {
  const client = createAwsClient(config);
  const url = new URL(
    s3ObjectUrl(config, input.key, {
      partNumber: String(input.partNumber),
      uploadId: input.uploadId,
    }),
  );
  url.searchParams.set("X-Amz-Expires", String(input.expiresSeconds));
  const signed = await client.sign(new Request(url.toString(), { method: "PUT" }), {
    aws: { signQuery: true },
  });
  return { url: signed.url, partNumber: input.partNumber };
}

export async function presignGetObject(
  config: R2S3Config,
  input: { key: string; expiresSeconds: number },
): Promise<{ url: string; expiresAt: string }> {
  const client = createAwsClient(config);
  const url = new URL(s3ObjectUrl(config, input.key));
  url.searchParams.set("X-Amz-Expires", String(input.expiresSeconds));
  const signed = await client.sign(new Request(url.toString(), { method: "GET" }), {
    aws: { signQuery: true },
  });
  return {
    url: signed.url,
    expiresAt: new Date(Date.now() + input.expiresSeconds * 1000).toISOString(),
  };
}
