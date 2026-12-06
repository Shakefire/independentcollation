import { createMiddleware } from "hono/factory";
import { logger } from "../shared/logging/logger";
import type { AppVariables } from "../shared/types";

export const requestContext = createMiddleware<{ Bindings: Env; Variables: AppVariables }>(
  async (c, next) => {
    const started = Date.now();
    await next();
    logger.info("request", {
      requestId: c.get("requestId"),
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Date.now() - started,
      environment: c.env.ENVIRONMENT,
    });
  },
);
