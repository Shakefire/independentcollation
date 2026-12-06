import { Hono } from "hono";
import { readConfig } from "../../config/environment";
import { authentication } from "../../middleware/authentication";
import { parseOrThrow } from "../../shared/validation";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { changePassword, completeFirstLoginPasswordChange } from "./password.service";
import { getAuthenticatedContext, login, logout, logoutAll, refreshSession } from "./service";
import { changePasswordSchema, loginSchema, refreshSchema } from "./validation";

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

authRoutes.post("/login", async (c) => {
  const parsed = parseOrThrow(loginSchema, await c.req.json().catch(() => null));
  const result = await login(
    c.env.DB,
    readConfig(c.env).sessionSecret(),
    parsed.email,
    parsed.password,
    c.get("requestId"),
  );
  return ok(c, {
    accessToken: result.tokens.accessToken,
    refreshToken: result.tokens.refreshToken,
    accessExpiresAt: result.tokens.accessExpiresAt,
    refreshExpiresAt: result.tokens.refreshExpiresAt,
    user: result.user,
  });
});

authRoutes.post("/refresh", async (c) => {
  const parsed = parseOrThrow(refreshSchema, await c.req.json().catch(() => null));
  const result = await refreshSession(
    c.env.DB,
    readConfig(c.env).sessionSecret(),
    parsed.refreshToken,
    c.get("requestId"),
  );
  return ok(c, {
    accessToken: result.tokens.accessToken,
    refreshToken: result.tokens.refreshToken,
    accessExpiresAt: result.tokens.accessExpiresAt,
    refreshExpiresAt: result.tokens.refreshExpiresAt,
    user: result.user,
  });
});

authRoutes.post("/logout", authentication, async (c) => {
  await logout(c.env.DB, c.get("sessionId"), c.get("userId"), c.get("requestId"));
  return ok(c, { signedOut: true });
});

authRoutes.post("/logout-all", authentication, async (c) => {
  const result = await logoutAll(c.env.DB, c.get("userId"), c.get("requestId"));
  return ok(c, { signedOut: true, revoked: result.revoked });
});

authRoutes.get("/me", authentication, async (c) => {
  const user = await getAuthenticatedContext(c.env.DB, c.get("userId"));
  return ok(c, user);
});

authRoutes.post("/change-password", authentication, async (c) => {
  const parsed = parseOrThrow(changePasswordSchema, await c.req.json().catch(() => null));
  const user = c.get("user");
  if (user.mustChangePassword) {
    await completeFirstLoginPasswordChange(c.env.DB, {
      userId: c.get("userId"),
      currentPassword: parsed.currentPassword,
      newPassword: parsed.newPassword,
      requestId: c.get("requestId"),
    });
  } else {
    await changePassword(c.env.DB, {
      userId: c.get("userId"),
      currentPassword: parsed.currentPassword,
      newPassword: parsed.newPassword,
      requestId: c.get("requestId"),
    });
  }
  return ok(c, { passwordChanged: true });
});
