import { cookies } from "next/headers";
import type { AuthSession } from "@election/api-contracts";
import { ApiClientError, apiBaseUrl, apiFetch } from "./api";

const accessCookie = "erms_access";
const refreshCookie = "erms_refresh";

function cookieOptions(expiresAt: string) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  };
}

/**
 * Cookie writes are only allowed in Route Handlers / Server Actions.
 * During RSC page renders (e.g. /login calling getCurrentUser), Next.js throws
 * if we mutate cookies — that previously 500'd the login page for stale sessions.
 */
async function tryPersistSession(session: AuthSession): Promise<void> {
  try {
    const jar = await cookies();
    jar.set(accessCookie, session.accessToken, cookieOptions(session.accessExpiresAt));
    jar.set(refreshCookie, session.refreshToken, cookieOptions(session.refreshExpiresAt));
  } catch {
    // Ignore: caller can still use the in-memory access token for this request.
  }
}

async function tryClearSessionCookies(): Promise<void> {
  try {
    const jar = await cookies();
    jar.delete(accessCookie);
    jar.delete(refreshCookie);
  } catch {
    // Ignore during RSC renders.
  }
}

async function refreshAccessToken(): Promise<string | null> {
  const jar = await cookies();
  const refreshToken = jar.get(refreshCookie)?.value;
  if (!refreshToken) return null;
  try {
    const session = await apiFetch<AuthSession>("/api/v1/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
    await tryPersistSession(session);
    return session.accessToken;
  } catch {
    await tryClearSessionCookies();
    return null;
  }
}

export async function serverApiFetch<T>(
  path: string,
  init?: RequestInit & { raw?: boolean },
): Promise<T> {
  const jar = await cookies();
  let token = jar.get(accessCookie)?.value;
  if (!token) {
    token = (await refreshAccessToken()) ?? undefined;
  }
  if (!token) {
    throw new ApiClientError(
      401,
      "UNAUTHORIZED",
      "Your session has expired. Sign in again to continue.",
    );
  }

  const execute = async (accessToken: string) => {
    let response: Response;
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${accessToken}`);
    if (init?.body && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    try {
      response = await fetch(`${apiBaseUrl()}${path}`, {
        ...init,
        headers,
        cache: "no-store",
      });
    } catch {
      throw new ApiClientError(0, "NETWORK", "The API could not be reached.");
    }
    return response;
  };

  let response = await execute(token);
  if (response.status === 401) {
    const refreshed = await refreshAccessToken();
    if (!refreshed) {
      throw new ApiClientError(
      401,
      "UNAUTHORIZED",
      "Your session has expired. Sign in again to continue.",
    );
    }
    response = await execute(refreshed);
  }

  if (init?.raw) {
    if (!response.ok) {
      const body = await response.json().catch(() => null);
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
    return response as T;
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
