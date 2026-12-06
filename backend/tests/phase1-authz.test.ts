import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { app, authentication, requireRoles } from "../src/index";
import { createDb } from "../src/db/client";
import {
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  sessions,
  users,
} from "../src/db/schema";
import { errorHandler } from "../src/middleware/error-handler";
import { requireJurisdiction } from "../src/middleware/jurisdiction";
import { requestId } from "../src/middleware/request-id";
import { createUser } from "../src/modules/auth/service";
import { hashToken } from "../src/shared/security/token-generation";
import { readConfig } from "../src/config/env";

const password = "Correct-horse-battery1";
const nextPassword = "Correct-horse-battery2";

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

async function loginAs(email: string) {
  const response = await post("/api/v1/auth/login", { email, password });
  expect(response.status).toBe(200);
  const body = await response.json<{
    data: { accessToken: string; refreshToken: string; user: { id: string } };
  }>();
  return body.data;
}

async function seedGeography() {
  const db = createDb(env.DB);
  const now = new Date().toISOString();
  const suffix = crypto.randomUUID().slice(0, 8);
  const ids = {
    stateA: `st-a-${suffix}`,
    stateB: `st-b-${suffix}`,
    lgaA: `lg-a-${suffix}`,
    lgaB: `lg-b-${suffix}`,
    wardA: `wd-a-${suffix}`,
    wardB: `wd-b-${suffix}`,
    puA: `pu-a-${suffix}`,
    puB: `pu-b-${suffix}`,
  };
  await db.insert(geoStates).values([
    { id: ids.stateA, name: "Bauchi", code: `BA${suffix}`, regionId: "NE", createdAt: now },
    { id: ids.stateB, name: "Gombe", code: `GO${suffix}`, regionId: "NE", createdAt: now },
  ]);
  await db.insert(geoLgas).values([
    { id: ids.lgaA, stateId: ids.stateA, name: "Bauchi Central", code: "01", createdAt: now },
    { id: ids.lgaB, stateId: ids.stateB, name: "Gombe Central", code: "01", createdAt: now },
  ]);
  await db.insert(geoWards).values([
    { id: ids.wardA, lgaId: ids.lgaA, name: "Ward A", code: "01", createdAt: now },
    { id: ids.wardB, lgaId: ids.lgaB, name: "Ward B", code: "01", createdAt: now },
  ]);
  await db.insert(geoPollingUnits).values([
    { id: ids.puA, wardId: ids.wardA, name: "PU A", code: "001", createdAt: now },
    { id: ids.puB, wardId: ids.wardB, name: "PU B", code: "001", createdAt: now },
  ]);
  return ids;
}

async function assignJurisdiction(
  userId: string,
  assignment: {
    stateId?: string | null;
    lgaId?: string | null;
    wardId?: string | null;
    pollingUnitId?: string | null;
  },
) {
  await createDb(env.DB)
    .update(users)
    .set({
      stateId: assignment.stateId ?? null,
      lgaId: assignment.lgaId ?? null,
      wardId: assignment.wardId ?? null,
      pollingUnitId: assignment.pollingUnitId ?? null,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(users.id, userId));
}

describe("Phase 1 authentication", () => {
  it("logs in successfully and returns jurisdiction fields on /me", async () => {
    const geo = await seedGeography();
    const email = `sa-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "Super Admin",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    await assignJurisdiction(userId, { stateId: geo.stateA });
    const session = await loginAs(email);
    const me = await app.request(
      "/api/v1/auth/me",
      { headers: { authorization: `Bearer ${session.accessToken}` } },
      env,
    );
    expect(me.status).toBe(200);
    const body = await me.json<{ data: { roles: string[]; assignedStateId: string | null } }>();
    expect(body.data.roles).toContain("SUPER_ADMIN");
    expect(body.data.assignedStateId).toBe(geo.stateA);
  });

  it("rejects login when a temporary password has expired", async () => {
    const email = `tmp-exp-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "Expired Temp",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    await createDb(env.DB)
      .update(users)
      .set({
        mustChangePassword: 1,
        temporaryPasswordExpiresAt: new Date(Date.now() - 60_000).toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, userId));
    const response = await post("/api/v1/auth/login", { email, password });
    expect(response.status).toBe(401);
    const body = await response.json<{ error: { code: string } }>();
    expect(body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rejects deleted accounts with enumeration-safe credentials error", async () => {
    const email = `del-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "Deleted",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    await createDb(env.DB)
      .update(users)
      .set({ accountStatus: "deleted", updatedAt: new Date().toISOString() })
      .where(eq(users.id, userId));
    const response = await post("/api/v1/auth/login", { email, password });
    expect(response.status).toBe(401);
    const body = await response.json<{ error: { code: string } }>();
    expect(body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rejects suspended accounts using a previously issued session", async () => {
    const email = `sus-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "Suspended",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    const session = await loginAs(email);
    await createDb(env.DB)
      .update(users)
      .set({ accountStatus: "suspended", updatedAt: new Date().toISOString() })
      .where(eq(users.id, userId));
    const me = await app.request(
      "/api/v1/auth/me",
      { headers: { authorization: `Bearer ${session.accessToken}` } },
      env,
    );
    expect(me.status).toBe(401);
  });

  it("logout-all revokes every session for the user", async () => {
    const email = `all-${crypto.randomUUID()}@example.com`;
    await createUser(env.DB, {
      fullName: "Multi Session",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    const first = await loginAs(email);
    const second = await loginAs(email);
    const response = await post("/api/v1/auth/logout-all", {}, first.accessToken);
    expect(response.status).toBe(200);
    const me1 = await app.request(
      "/api/v1/auth/me",
      { headers: { authorization: `Bearer ${first.accessToken}` } },
      env,
    );
    const me2 = await app.request(
      "/api/v1/auth/me",
      { headers: { authorization: `Bearer ${second.accessToken}` } },
      env,
    );
    expect(me1.status).toBe(401);
    expect(me2.status).toBe(401);
  });

  it("enforces first-login password change before protected routes", async () => {
    const email = `tmp-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "Temp User",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    await createDb(env.DB)
      .update(users)
      .set({ mustChangePassword: 1, updatedAt: new Date().toISOString() })
      .where(eq(users.id, userId));
    const session = await loginAs(email);
    const probe = new Hono<{ Bindings: Env; Variables: import("../src/shared/types").AppVariables }>();
    probe.onError(errorHandler);
    probe.use("*", requestId);
    probe.use("*", authentication);
    probe.get("/admin-only", requireRoles("SUPER_ADMIN"), (c) => c.json({ ok: true }));
    const blocked = await probe.request(
      "/admin-only",
      { headers: { authorization: `Bearer ${session.accessToken}` } },
      env,
    );
    expect(blocked.status).toBe(403);
    const body = await blocked.json<{ error: { code: string } }>();
    expect(body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");

    const changed = await post(
      "/api/v1/auth/change-password",
      { currentPassword: password, newPassword: nextPassword },
      session.accessToken,
    );
    expect(changed.status).toBe(200);
    // Password change revokes sessions — login again with new password.
    const relogin = await post("/api/v1/auth/login", { email, password: nextPassword });
    expect(relogin.status).toBe(200);
  });

  it("self-service forgot-password endpoints are removed", async () => {
    const forgot = await post("/api/v1/auth/forgot-password", {
      email: "anyone@example.com",
    });
    expect(forgot.status).toBe(404);
    const reset = await post("/api/v1/auth/reset-password", {
      token: "not-a-real-token-value-xxxxxxxxxxxx",
      newPassword: nextPassword,
    });
    expect(reset.status).toBe(404);
  });

  it("does not store raw session tokens in D1", async () => {
    const email = `hash-${crypto.randomUUID()}@example.com`;
    await createUser(env.DB, {
      fullName: "Hash Check",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    const session = await loginAs(email);
    const rows = await createDb(env.DB).select().from(sessions);
    const serialized = JSON.stringify(rows);
    expect(serialized).not.toContain(session.accessToken);
    expect(serialized).not.toContain(session.refreshToken);
    const secret = readConfig(env).sessionSecret();
    const accessHash = await hashToken(session.accessToken, secret);
    expect(rows.some((row) => row.accessTokenHash === accessHash)).toBe(true);
  });

  it("rate-limits repeated login failures", async () => {
    const email = `rate-${crypto.randomUUID()}@example.com`;
    await createUser(env.DB, {
      fullName: "Rate Limit",
      email,
      password,
      roles: ["SUPER_ADMIN"],
    });
    let lastStatus = 401;
    for (let i = 0; i < 9; i += 1) {
      const response = await post("/api/v1/auth/login", { email, password: "Wrong-password-99" });
      lastStatus = response.status;
    }
    expect(lastStatus).toBe(429);
  });
});

describe("Phase 1 jurisdiction authorization", () => {
  it("rejects a Ward Supervisor accessing another ward", async () => {
    const geo = await seedGeography();
    const email = `ward-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "Ward Supervisor",
      email,
      password,
      roles: ["WARD_SUPERVISOR"],
    });
    await assignJurisdiction(userId, {
      stateId: geo.stateA,
      lgaId: geo.lgaA,
      wardId: geo.wardA,
    });
    const session = await loginAs(email);

    const probe = new Hono<{ Bindings: Env; Variables: import("../src/shared/types").AppVariables }>();
    probe.onError(errorHandler);
    probe.use("*", requestId);
    probe.use("*", authentication);
    probe.get(
      "/wards/:wardId",
      requireRoles("WARD_SUPERVISOR", "SUPER_ADMIN"),
      requireJurisdiction((c) => ({ wardId: c.req.param("wardId") })),
      (c) => c.json({ data: { wardId: c.req.param("wardId") } }),
    );

    const allowed = await probe.request(
      `/wards/${geo.wardA}`,
      { headers: { authorization: `Bearer ${session.accessToken}` } },
      env,
    );
    expect(allowed.status).toBe(200);

    const denied = await probe.request(
      `/wards/${geo.wardB}`,
      { headers: { authorization: `Bearer ${session.accessToken}` } },
      env,
    );
    expect(denied.status).toBe(403);
  });

  it("rejects STATE_ADMIN cross-state access and forged client role claims", async () => {
    const geo = await seedGeography();
    const email = `st-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "State Admin",
      email,
      password,
      roles: ["STATE_ADMIN"],
    });
    await assignJurisdiction(userId, { stateId: geo.stateA });
    const session = await loginAs(email);

    const probe = new Hono<{ Bindings: Env; Variables: import("../src/shared/types").AppVariables }>();
    probe.onError(errorHandler);
    probe.use("*", requestId);
    probe.use("*", authentication);
    probe.get(
      "/states/:stateId",
      requireRoles("STATE_ADMIN", "SUPER_ADMIN"),
      requireJurisdiction((c) => ({ stateId: c.req.param("stateId") })),
      (c) => c.json({ data: { stateId: c.req.param("stateId"), roles: c.get("user").roles } }),
    );

    const denied = await probe.request(
      `/states/${geo.stateB}`,
      {
        headers: {
          authorization: `Bearer ${session.accessToken}`,
          "x-role": "SUPER_ADMIN",
        },
      },
      env,
    );
    expect(denied.status).toBe(403);
    const body = await denied.json<{ data?: { roles?: string[] } }>();
    expect(body.data?.roles).toBeUndefined();
  });

  it("rejects POLLING_UNIT_OFFICER submitting for another unit", async () => {
    const geo = await seedGeography();
    const email = `puo-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "PU Officer",
      email,
      password,
      roles: ["POLLING_UNIT_OFFICER"],
    });
    await assignJurisdiction(userId, {
      stateId: geo.stateA,
      lgaId: geo.lgaA,
      wardId: geo.wardA,
      pollingUnitId: geo.puA,
    });
    const session = await loginAs(email);
    const probe = new Hono<{ Bindings: Env; Variables: import("../src/shared/types").AppVariables }>();
    probe.onError(errorHandler);
    probe.use("*", requestId);
    probe.use("*", authentication);
    probe.post(
      "/units/:pollingUnitId/submit",
      requireRoles("POLLING_UNIT_OFFICER"),
      requireJurisdiction((c) => ({ pollingUnitId: c.req.param("pollingUnitId") })),
      (c) => c.json({ data: { ok: true } }),
    );
    const denied = await probe.request(
      `/units/${geo.puB}/submit`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${session.accessToken}` },
      },
      env,
    );
    expect(denied.status).toBe(403);
  });
});

describe("Phase 1 CSRF", () => {
  it("rejects cookie-authenticated state changes from untrusted origins", async () => {
    const response = await app.request(
      "/api/v1/auth/logout",
      {
        method: "POST",
        headers: {
          cookie: "erms_access=fake",
          origin: "https://evil.example",
          "content-type": "application/json",
        },
      },
      env,
    );
    expect(response.status).toBe(403);
    const body = await response.json<{ error: { code: string } }>();
    expect(body.error.code).toBe("CSRF_REJECTED");
  });
});
