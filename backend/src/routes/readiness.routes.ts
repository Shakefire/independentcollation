import { Hono } from "hono";
import { AppError } from "../shared/errors";
import { logger } from "../shared/logging/logger";
import { ok } from "../shared/responses";
import type { AppVariables } from "../shared/types";

export const readinessRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

/**
 * Readiness — verifies required bindings respond.
 * Failures return 503 without exposing database IDs or credentials.
 */
readinessRoutes.get("/", async (c) => {
  if (!c.env.DB) {
    throw new AppError(503, "UNAVAILABLE", "Required dependencies are not ready.");
  }

  try {
    const probe = await c.env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    if (probe?.ok !== 1) {
      throw new AppError(503, "UNAVAILABLE", "Required dependencies are not ready.");
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error("readiness_db_probe_failed", {
      requestId: c.get("requestId"),
    });
    throw new AppError(503, "UNAVAILABLE", "Required dependencies are not ready.");
  }

  return ok(c, {
    status: "ready" as const,
  });
});
