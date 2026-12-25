import { Hono } from "hono";
import { cors } from "hono/cors";
import { isTrustedOrigin, readConfig } from "./config/env";
import { csrfProtection } from "./middleware/csrf";
import { errorHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { requestId } from "./middleware/request-id";
import { securityHeaders } from "./middleware/security-headers";
import { registerV1Routes } from "./routes";
import { fail } from "./shared/responses";
import type { AppVariables } from "./shared/types";

export function createApp() {
  const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  app.use("*", requestId);
  app.use("*", securityHeaders);
  app.use("*", csrfProtection);
  app.use("*", requestContext);
  app.use("*", async (c, next) => {
    const config = readConfig(c.env);
    const path = c.req.path;
    const isPublicReadRoute =
      path === "/" ||
      path === "/api/v1/health" ||
      path === "/api/v1/ready" ||
      path.startsWith("/api/v1/public/");

    return cors({
      origin: (origin) => {
        // Public unauthenticated read-only endpoints are open to any browser origin
        // (production domains, Vercel deployment/preview URLs, custom domains).
        if (isPublicReadRoute) {
          return "*";
        }
        if (!origin) return "";
        if (isTrustedOrigin(origin, config.allowedOrigins, config.isDevelopment)) {
          return origin;
        }
        // Never leak localhost or a mismatched fallback origin to untrusted callers.
        return "";
      },
      allowMethods: isPublicReadRoute
        ? ["GET", "HEAD", "OPTIONS"]
        : ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["content-type", "authorization", "x-request-id", "x-upload-token"],
      exposeHeaders: ["content-disposition", "x-request-id", "x-checksum-sha256", "x-cache"],
    })(c, next);
  });

  app.onError(errorHandler);

  app.get("/", (c) =>
    c.json({
      success: true,
      data: {
        service: "erms-api",
        health: "/api/v1/health",
        ready: "/api/v1/ready",
        publicElections: "/api/v1/public/elections",
      },
      meta: { requestId: c.get("requestId") },
    }),
  );

  app.notFound((c) => fail(c, 404, "NOT_FOUND", "Not found."));

  app.route("/api/v1", registerV1Routes());

  return app;
}

export type ErmsApp = ReturnType<typeof createApp>;
