import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import { users } from "../src/db/schema";
import { app, authentication, requireRoles } from "../src/index";
import { errorHandler } from "../src/middleware/error-handler";
import { createUser } from "../src/modules/auth/service";
import { Hono } from "hono";

const password = "Correct-horse-battery1";

async function post(path: string, body: unknown, token?: string) {
  return app.request(
    path,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    },
    env,
  );
}

describe("health", () => {
  it("returns liveness without treating DB as a health signal", async () => {
    const response = await app.request("/api/v1/health", {}, env);
    expect(response.status).toBe(200);
    const body = await response.json<{
      success: boolean;
      data: { status: string };
      meta: { requestId: string };
    }>();
    expect(body.success).toBe(true);
    expect(body.data).toEqual({ status: "ok" });
    expect(body.meta.requestId).toBeTruthy();
    await expect(env.EVIDENCE_BUCKET.list({ limit: 1 })).resolves.toBeTruthy();
  });
});

describe("authentication", () => {
  it("rejects an incomplete login", async () => {
    const response = await post("/api/v1/auth/login", { email: "not-an-email" });
    expect(response.status).toBe(400);
    const body = await response.json<{ error: { code: string } }>();
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects unknown credentials without creating a session", async () => {
    const response = await post("/api/v1/auth/login", {
      email: "missing@example.com",
      password,
    });
    expect(response.status).toBe(401);
    const body = await response.json<{ error: { code: string } }>();
    expect(body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rejects a wrong password for a real account", async () => {
    const email = uniqueEmail();
    await createUser(env.DB, {
      fullName: "Ada Admin",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    const response = await post("/api/v1/auth/login", { email, password: "wrong-password-value" });
    expect(response.status).toBe(401);
  });

  it("signs in, returns roles, refreshes, and signs out", async () => {
    const email = uniqueEmail();
    await createUser(env.DB, {
      fullName: "Grace Hopper",
      email,
      password,
      roles: ["SUPER_ADMIN", "STATE_ADMIN"],
    });

    const loginResponse = await post("/api/v1/auth/login", { email, password });
    expect(loginResponse.status).toBe(200);
    const loginBody = await loginResponse.json<{
      data: {
        accessToken: string;
        refreshToken: string;
        user: { email: string; roles: string[] };
      };
    }>();
    expect(loginBody.data.user.email).toBe(email);
    expect(loginBody.data.user.roles).toHaveLength(2);
    expect(loginBody.data.user.roles).toEqual(
      expect.arrayContaining(["SUPER_ADMIN", "STATE_ADMIN"]),
    );

    const meResponse = await app.request(
      "/api/v1/auth/me",
      { headers: { authorization: `Bearer ${loginBody.data.accessToken}` } },
      env,
    );
    expect(meResponse.status).toBe(200);
    const meBody = await meResponse.json<{ data: { roles: string[] } }>();
    expect(meBody.data.roles).toContain("SUPER_ADMIN");

    const refreshResponse = await post("/api/v1/auth/refresh", {
      refreshToken: loginBody.data.refreshToken,
    });
    expect(refreshResponse.status).toBe(200);
    const refreshBody = await refreshResponse.json<{ data: { accessToken: string } }>();
    expect(refreshBody.data.accessToken).not.toBe(loginBody.data.accessToken);

    const oldAccess = await app.request(
      "/api/v1/auth/me",
      { headers: { authorization: `Bearer ${loginBody.data.accessToken}` } },
      env,
    );
    expect(oldAccess.status).toBe(401);

    const logoutResponse = await post("/api/v1/auth/logout", {}, refreshBody.data.accessToken);
    expect(logoutResponse.status).toBe(200);
    const afterLogout = await app.request(
      "/api/v1/auth/me",
      { headers: { authorization: `Bearer ${refreshBody.data.accessToken}` } },
      env,
    );
    expect(afterLogout.status).toBe(401);
  });

  it("blocks a protected probe when the role does not match", async () => {
    const email = uniqueEmail();
    await createUser(env.DB, {
      fullName: "Field Officer",
      email,
      password,
      roles: ["POLLING_UNIT_OFFICER"],
    });
    const loginResponse = await post("/api/v1/auth/login", { email, password });
    const body = await loginResponse.json<{ data: { accessToken: string } }>();
    expect(loginResponse.status).toBe(200);
    const { requestId } = await import("../src/middleware/request-id");
    const probe = new Hono<{ Bindings: Env; Variables: import("../src/shared/types").AppVariables }>();
    probe.onError(errorHandler);
    probe.use("*", requestId);
    probe.use("*", authentication);
    probe.get("/probe", requireRoles("SUPER_ADMIN"), (c) => c.json({ data: { ok: true } }));
    const response = await probe.request(
      "/probe",
      { headers: { authorization: `Bearer ${body.data.accessToken}` } },
      env,
    );
    expect(response.status).toBe(403);
  });

  it("rejects an inactive account after the password matches", async () => {
    const email = uniqueEmail();
    await createUser(env.DB, {
      fullName: "Inactive Admin",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    await createDb(env.DB).update(users).set({ accountStatus: "inactive" }).where(eq(users.email, email));
    const response = await post("/api/v1/auth/login", { email, password });
    expect(response.status).toBe(401);
    const body = await response.json<{ error: { code: string } }>();
    // Enumeration-safe: same code as wrong credentials.
    expect(body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rejects the current-user route without a session", async () => {
    const response = await app.request("/api/v1/auth/me", {}, env);
    expect(response.status).toBe(401);
  });
});

function uniqueEmail(): string {
  return `user-${crypto.randomUUID()}@example.com`;
}
