import type { ApiErrorBody, ApiSuccess, HealthStatus } from "@election/api-contracts";

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Used when the public site is built without an explicit API URL. */
export const PRODUCTION_API_BASE_URL =
  "https://erms-api-production.hassankabeer8935.workers.dev";

export function apiBaseUrl(): string {
  const value = (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim();
  if (value) return value.replace(/\/$/, "");
  if (process.env.NODE_ENV === "test") {
    throw new ApiClientError(0, "CONFIG", "NEXT_PUBLIC_API_BASE_URL is not configured.");
  }
  return PRODUCTION_API_BASE_URL;
}

export async function readHealth(): Promise<HealthStatus> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/health`, { cache: "no-store" });
  } catch {
    throw new ApiClientError(0, "NETWORK", "The API could not be reached.");
  }
  const body = (await response.json().catch(() => null)) as
    | ApiSuccess<HealthStatus>
    | ApiErrorBody
    | null;
  if (!response.ok || !body || !("data" in body)) {
    const message = body && "error" in body ? body.error.message : "The service status is unavailable.";
    throw new ApiClientError(response.status, "REQUEST_FAILED", message);
  }
  return body.data;
}

export async function serviceStatus(): Promise<"available" | "unavailable"> {
  try {
    const health = await readHealth();
    return health.status === "ok" ? "available" : "unavailable";
  } catch {
    return "unavailable";
  }
}
