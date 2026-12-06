import { Hono } from "hono";
import { ok } from "../shared/responses";
import type { AppVariables } from "../shared/types";

export const healthRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

/**
 * Liveness only — confirms the Worker process is serving requests.
 * Does not probe D1/R2 or expose infrastructure details.
 */
healthRoutes.get("/", (c) => {
  return ok(c, {
    status: "ok" as const,
  });
});
