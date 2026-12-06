import { createMiddleware } from "hono/factory";
import { readConfig } from "../config/environment";
import { authenticateAccessToken } from "../modules/auth/service";
import { AppError } from "../shared/errors";
import type { AppVariables } from "../shared/types";

const PASSWORD_CHANGE_ALLOWLIST = new Set([
  "/api/v1/auth/change-password",
  "/api/v1/auth/logout",
  "/api/v1/auth/logout-all",
  "/api/v1/auth/me",
]);

export const authentication = createMiddleware<{ Bindings: Env; Variables: AppVariables }>(
  async (c, next) => {
    const header = c.req.header("authorization") ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication is required. Sign in to continue.");
    }
    const result = await authenticateAccessToken(
      c.env.DB,
      readConfig(c.env).sessionSecret(),
      token,
    );
    c.set("userId", result.user.id);
    c.set("sessionId", result.sessionId);
    c.set("user", result.user);

    if (
      result.user.mustChangePassword &&
      !PASSWORD_CHANGE_ALLOWLIST.has(c.req.path)
    ) {
      throw new AppError(
        403,
        "PASSWORD_CHANGE_REQUIRED",
        "You must change your password before continuing.",
      );
    }

    await next();
  },
);

export { requireRoles } from "./authorization";
