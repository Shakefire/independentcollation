import { cookies } from "next/headers";
import type { AuthSession, AuthUser } from "@election/api-contracts";
import { ApiClientError, apiFetch } from "./api";
import { serverApiFetch } from "./server-api";

const accessCookie = "erms_access";
const refreshCookie = "erms_refresh";

export async function getCurrentUser(): Promise<AuthUser | null> {
  const jar = await cookies();
  const hasSession = Boolean(jar.get(accessCookie)?.value || jar.get(refreshCookie)?.value);
  if (!hasSession) return null;
  try {
    return await serverApiFetch<AuthUser>("/api/v1/auth/me");
  } catch (error) {
    if (error instanceof ApiClientError && (error.status === 401 || error.status === 403)) {
      return null;
    }
    throw error;
  }
}

export async function storeSession(session: AuthSession) {
  const jar = await cookies();
  jar.set(accessCookie, session.accessToken, cookieOptions(session.accessExpiresAt));
  jar.set(refreshCookie, session.refreshToken, cookieOptions(session.refreshExpiresAt));
}

export async function clearSession() {
  const jar = await cookies();
  const token = jar.get(accessCookie)?.value;
  if (token) {
    await apiFetch("/api/v1/auth/logout", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    }).catch(() => undefined);
  }
  jar.delete(accessCookie);
  jar.delete(refreshCookie);
}

function cookieOptions(expiresAt: string) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  };
}
