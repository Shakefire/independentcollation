import { createMiddleware } from "hono/factory";
import type { Role } from "@election/api-contracts";
import { AppError } from "../shared/errors";
import type { AppVariables } from "../shared/types";

/** Require the authenticated user to hold at least one of the allowed roles. */
export function requireRoles(...allowed: Role[]) {
  return createMiddleware<{ Bindings: Env; Variables: AppVariables }>(async (c, next) => {
    const roles = c.get("user")?.roles ?? [];
    if (!roles.some((role) => allowed.includes(role))) {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this resource.");
    }
    await next();
  });
}
