import { Hono } from "hono";
import { cors } from "hono/cors";
import { readConfig } from "./config/env";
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
    const configured = readConfig(c.env).allowedOrigins;
    const isDev = readConfig(c.env).isDevelopment;
    return cors({
      origin: (origin) => {
        if (!origin) return configured[0] ?? "*";
        if (configured.includes(origin)) return origin;
        if (isDev && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
          return origin;
        }
        return configured[0] ?? "";
      },
      allowMethods: ["GET", "POST", "PUT", "PATCH", "OPTIONS"],
      allowHeaders: ["content-type", "authorization", "x-request-id", "x-upload-token"],
      exposeHeaders: ["content-disposition", "x-request-id", "x-checksum-sha256"],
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
