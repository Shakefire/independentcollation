import { createMiddleware } from "hono/factory";
import { assertCanAccessGeography } from "../modules/auth/jurisdiction.service";
import type { GeographyTarget } from "../modules/auth/types";
import { AppError } from "../shared/errors";
import type { AppVariables } from "../shared/types";

/**
 * Enforce that the authenticated user may access the geography identified by
 * the resolver (typically from path/query params — never from client role claims).
 */
export function requireJurisdiction(resolveTarget: (c: {
  req: { query: (key: string) => string | undefined; param: (key: string) => string | undefined };
  get: (key: "user") => AppVariables["user"] | undefined;
}) => GeographyTarget | Promise<GeographyTarget>) {
  return createMiddleware<{ Bindings: Env; Variables: AppVariables }>(async (c, next) => {
    const user = c.get("user");
    if (!user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication is required. Sign in to continue.");
    }
    const target = await resolveTarget(c);
    await assertCanAccessGeography(c.env.DB, user, target);
    await next();
  });
}
