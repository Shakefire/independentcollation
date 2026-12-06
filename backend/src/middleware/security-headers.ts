import { createMiddleware } from "hono/factory";
import type { AppVariables } from "../shared/types";

export const securityHeaders = createMiddleware<{ Bindings: Env; Variables: AppVariables }>(
  async (c, next) => {
    await next();
    c.res.headers.set("X-Content-Type-Options", "nosniff");
    c.res.headers.set("X-Frame-Options", "DENY");
    c.res.headers.set("Referrer-Policy", "no-referrer");
    c.res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    c.res.headers.set("Cross-Origin-Resource-Policy", "same-site");
    if (c.env.ENVIRONMENT === "production") {
      c.res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
  },
);
