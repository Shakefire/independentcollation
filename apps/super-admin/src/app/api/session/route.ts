import type { AuthSession } from "@election/api-contracts";
import { adminLoginAllowed } from "@/lib/access";
import { ApiClientError, apiFetch, errorMessage } from "@/lib/api";
import { clearSession, storeSession } from "@/lib/session";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string; password?: string };
    const session = await apiFetch<AuthSession>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: body.email, password: body.password }),
    });
    if (!adminLoginAllowed(session.user.roles)) {
      await apiFetch("/api/v1/auth/logout", {
        method: "POST",
        headers: { authorization: `Bearer ${session.accessToken}` },
      }).catch(() => undefined);
      return Response.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "You do not have permission to access this application.",
          },
        },
        { status: 403 },
      );
    }
    await storeSession(session);
    return Response.json({ data: { user: session.user } });
  } catch (error) {
    const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
    return Response.json(
      { error: { code: "SIGN_IN_FAILED", message: errorMessage(error) } },
      { status },
    );
  }
}

export async function DELETE() {
  await clearSession();
  return Response.json({ data: { signedOut: true } });
}
