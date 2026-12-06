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

export function apiBaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!value) throw new ApiClientError(0, "CONFIG", "NEXT_PUBLIC_API_BASE_URL is not configured.");
  return value.replace(/\/$/, "");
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
