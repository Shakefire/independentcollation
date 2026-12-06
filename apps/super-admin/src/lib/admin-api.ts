import { ApiClientError } from "./api";

/** Browser-side fetch against Super Admin BFF proxy (httpOnly session). */
export async function adminApi<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const normalized = path.startsWith("/") ? path.slice(1) : path;
  let response: Response;
  try {
    response = await fetch(`/api/backend/${normalized}`, {
      ...init,
      headers: {
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...init?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new ApiClientError(0, "NETWORK", "The API could not be reached.");
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error =
      body && typeof body === "object" && "error" in body
        ? (body as { error: { code?: string; message?: string } }).error
        : null;
    throw new ApiClientError(
      response.status,
      error?.code ?? "REQUEST_FAILED",
      error?.message ?? "The request failed.",
    );
  }
  if (!body || typeof body !== "object" || !("data" in body)) {
    throw new ApiClientError(response.status, "INVALID_RESPONSE", "Unexpected API response.");
  }
  return (body as { data: T }).data;
}

export function adminErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return "The request failed.";
}
