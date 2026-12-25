import { createMiddleware } from "hono/factory";
import { isTrustedOrigin, readConfig } from "../config/env";
import { AppError } from "../shared/errors";
import type { AppVariables } from "../shared/types";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF protection for browser cookie-authenticated state changes.
 *
 * Current clients primarily use Bearer tokens (Flutter + Super Admin BFF).
 * When a request carries cookies without an Authorization header, Origin/Referer
 * must match an explicitly configured trusted origin.
 */
export const csrfProtection = createMiddleware<{ Bindings: Env; Variables: AppVariables }>(
  async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) {
      await next();
      return;
    }

    const authorization = c.req.header("authorization");
    if (authorization?.toLowerCase().startsWith("bearer ")) {
      // Bearer sessions are not CSRF-vulnerable in the cookie sense.
      await next();
      return;
    }

    const cookie = c.req.header("cookie") ?? "";
    if (!cookie.includes("erms_access=") && !cookie.includes("erms_refresh=")) {
      await next();
      return;
    }

    const origin = c.req.header("origin");
    const referer = c.req.header("referer");
    const config = readConfig(c.env);
    const candidate = origin ?? (referer ? originFromReferer(referer) : null);
    if (!candidate || !isTrustedOrigin(candidate, config.allowedOrigins, config.isDevelopment)) {
      throw new AppError(403, "CSRF_REJECTED", "The request origin is not allowed.");
    }
    await next();
  },
);

function originFromReferer(referer: string): string | null {
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}
