import type { ApiErrorBody, ApiSuccess } from "@election/api-contracts";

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
  const value = process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!value) throw new ApiClientError(0, "CONFIG", "API_BASE_URL is not configured.");
  return value.replace(/\/$/, "");
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const base = apiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...init?.headers },
    });
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    throw new ApiClientError(0, "NETWORK", "The API could not be reached.");
  }

  const body = (await response.json().catch(() => null)) as ApiSuccess<T> | ApiErrorBody | null;
  if (!response.ok) {
    const error = body && "error" in body ? body.error : null;
    throw new ApiClientError(
      response.status,
      error?.code ?? "REQUEST_FAILED",
      error?.message ?? "The request failed.",
    );
  }
  if (!body || !("data" in body)) {
    throw new ApiClientError(response.status, "INVALID_RESPONSE", "The API returned an unexpected response.");
  }
  return body.data;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return "The API could not be reached.";
}
