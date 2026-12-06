import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import {
  auditEvents,
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  sessions,
  users,
} from "../src/db/schema";
import { app } from "../src/index";
import { createUser } from "../src/modules/auth/service";

const password = "Correct-horse-battery1";

const GEO = {
  bauchi: "st-05",
  katagum: "lga-05-12",
  madara: "ward-05-12-04",
  madaraPu: "pu-05-12-04-001",
  lagos: "st-24",
  ikeja: "lga-24-01",
} as const;

async function seedSampleGeography() {
  const db = createDb(env.DB);
  const now = new Date().toISOString();
  const existing = await db.select({ id: geoStates.id }).from(geoStates).limit(1);
  if (existing.length > 0) return;

  await db.insert(geoStates).values([
    { id: GEO.bauchi, name: "Bauchi", code: "05", regionId: "north-east", createdAt: now },
    { id: GEO.lagos, name: "Lagos", code: "24", regionId: "south-west", createdAt: now },
  ]);
  await db.insert(geoLgas).values([
    { id: GEO.katagum, stateId: GEO.bauchi, name: "Katagum", code: "12", createdAt: now },
    { id: GEO.ikeja, stateId: GEO.lagos, name: "Ikeja", code: "01", createdAt: now },
  ]);
  await db.insert(geoWards).values([
    { id: GEO.madara, lgaId: GEO.katagum, name: "Madara", code: "04", createdAt: now },
  ]);
  await db.insert(geoPollingUnits).values([
    {
      id: GEO.madaraPu,
      wardId: GEO.madara,
      name: "Madara District Head's Office",
      code: "001",
      createdAt: now,
    },
  ]);
}

async function loginAs(
  roles: Array<"SUPER_ADMIN" | "STATE_ADMIN" | "LGA_ADMIN" | "WARD_SUPERVISOR">,
  jurisdiction?: { stateId?: string; lgaId?: string; wardId?: string },
) {
  const email = `${roles[0]!.toLowerCase()}-${crypto.randomUUID()}@example.com`;
  const userId = await createUser(env.DB, {
    fullName: "Test Admin",
    email,
    password,
    roles,
  });
  if (jurisdiction) {
    await createDb(env.DB)
      .update(users)
      .set({
        stateId: jurisdiction.stateId ?? null,
        lgaId: jurisdiction.lgaId ?? null,
        wardId: jurisdiction.wardId ?? null,
      })
      .where(eq(users.id, userId));
  }
  const response = await app.request(
    "/api/v1/auth/login",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    },
    env,
  );
  expect(response.status).toBe(200);
  const body = await response.json<{ data: { accessToken: string; user: { id: string } } }>();
  return { token: body.data.accessToken, userId: body.data.user.id, email };
}

async function authJson(method: string, path: string, token: string, body?: unknown) {
  return app.request(
    path,
    {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    env,
  );
}

describe("user administration", () => {
  beforeEach(async () => {
    await seedSampleGeography();
  });

  it("creates a State Admin with login id and one-time temporary password", async () => {
    const { token, userId } = await loginAs(["SUPER_ADMIN"]);
    const email = `sta-${crypto.randomUUID()}@example.com`;

    const response = await authJson("POST", "/api/v1/users", token, {
      fullName: "Bauchi State Admin",
      email,
      role: "STATE_ADMIN",
      stateId: GEO.bauchi,
    });
    expect(response.status).toBe(201);
    const body = await response.json<{
      data: {
        user: { id: string; loginId: string; role: string; mustChangePassword: boolean };
        temporaryPassword: string;
        temporaryPasswordExpiresAt: string;
      };
    }>();
    expect(body.data.user.role).toBe("STATE_ADMIN");
    expect(body.data.user.loginId).toMatch(/^STA-05-\d{4}$/);
    expect(body.data.user.mustChangePassword).toBe(true);
    expect(body.data.temporaryPassword.length).toBeGreaterThanOrEqual(12);

    const audits = await createDb(env.DB)
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.resourceId, body.data.user.id));
    expect(audits.some((row) => row.action === "user.created")).toBe(true);
    expect(String(audits.find((row) => row.action === "user.created")?.detailJson ?? "")).not.toContain(
      body.data.temporaryPassword,
    );
    expect(userId).toBeTruthy();
  });

  it("rejects SUPER_ADMIN creation and incomplete geography", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const denied = await authJson("POST", "/api/v1/users", token, {
      fullName: "Nope",
      email: `nope-${crypto.randomUUID()}@example.com`,
      role: "SUPER_ADMIN",
      stateId: GEO.bauchi,
    });
    expect(denied.status).toBe(400);

    const incomplete = await authJson("POST", "/api/v1/users", token, {
      fullName: "LGA Without Geo",
      email: `lga-${crypto.randomUUID()}@example.com`,
      role: "LGA_ADMIN",
    });
    expect(incomplete.status).toBe(400);
  });

  it("rejects duplicate emails and cross-state management by State Admin", async () => {
    const { token: sa } = await loginAs(["SUPER_ADMIN"]);
    const email = `dup-${crypto.randomUUID()}@example.com`;
    const first = await authJson("POST", "/api/v1/users", sa, {
      fullName: "First",
      email,
      role: "STATE_ADMIN",
      stateId: GEO.bauchi,
    });
    expect(first.status).toBe(201);

    const dup = await authJson("POST", "/api/v1/users", sa, {
      fullName: "Second",
      email,
      role: "STATE_ADMIN",
      stateId: GEO.lagos,
    });
    expect(dup.status).toBe(409);

    const { token: stateToken } = await loginAs(["STATE_ADMIN"], { stateId: GEO.bauchi });
    const outside = await authJson("POST", "/api/v1/users", stateToken, {
      fullName: "Lagos LGA",
      email: `outside-${crypto.randomUUID()}@example.com`,
      role: "LGA_ADMIN",
      lgaId: GEO.ikeja,
    });
    expect(outside.status).toBe(403);
  });

  it("allows State Admin to create LGA Admin inside state and denies elevating to State Admin", async () => {
    const { token } = await loginAs(["STATE_ADMIN"], { stateId: GEO.bauchi });
    const ok = await authJson("POST", "/api/v1/users", token, {
      fullName: "Katagum LGA Admin",
      email: `lga-${crypto.randomUUID()}@example.com`,
      role: "LGA_ADMIN",
      lgaId: GEO.katagum,
    });
    expect(ok.status).toBe(201);

    const elevate = await authJson("POST", "/api/v1/users", token, {
      fullName: "Peer State Admin",
      email: `peer-${crypto.randomUUID()}@example.com`,
      role: "STATE_ADMIN",
      stateId: GEO.bauchi,
    });
    expect(elevate.status).toBe(403);
  });

  it("clamps list filters to actor jurisdiction", async () => {
    const { token: sa } = await loginAs(["SUPER_ADMIN"]);
    await authJson("POST", "/api/v1/users", sa, {
      fullName: "Bauchi Officer",
      email: `puo-b-${crypto.randomUUID()}@example.com`,
      role: "POLLING_UNIT_OFFICER",
      pollingUnitId: GEO.madaraPu,
    });

    const { token: stateToken } = await loginAs(["STATE_ADMIN"], { stateId: GEO.bauchi });
    const list = await authJson(
      "GET",
      `/api/v1/users?stateId=${GEO.lagos}&page=1&pageSize=20`,
      stateToken,
    );
    expect(list.status).toBe(403);
  });

  it("suspends and revokes sessions; soft-deletes and undeletes", async () => {
    const { token: sa } = await loginAs(["SUPER_ADMIN"]);
    const created = await authJson("POST", "/api/v1/users", sa, {
      fullName: "Lifecycle User",
      email: `life-${crypto.randomUUID()}@example.com`,
      role: "STATE_ADMIN",
      stateId: GEO.bauchi,
    });
    const createdBody = await created.json<{
      data: { user: { id: string; loginId: string }; temporaryPassword: string };
    }>();
    const targetId = createdBody.data.user.id;

    const login = await app.request(
      "/api/v1/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: createdBody.data.user.loginId,
          password: createdBody.data.temporaryPassword,
        }),
      },
      env,
    );
    expect(login.status).toBe(200);

    const suspended = await authJson("POST", `/api/v1/users/${targetId}/suspend`, sa);
    expect(suspended.status).toBe(200);
    const activeSessions = await createDb(env.DB)
      .select()
      .from(sessions)
      .where(eq(sessions.userId, targetId));
    expect(activeSessions.every((row) => row.revokedAt !== null)).toBe(true);

    const restored = await authJson("POST", `/api/v1/users/${targetId}/restore`, sa);
    expect(restored.status).toBe(200);

    const deleted = await authJson("POST", `/api/v1/users/${targetId}/delete`, sa);
    expect(deleted.status).toBe(200);
    const row = await createDb(env.DB).select().from(users).where(eq(users.id, targetId)).limit(1);
    expect(row[0]?.accountStatus).toBe("deleted");
    expect(row[0]?.id).toBe(targetId);

    const undeleted = await authJson("POST", `/api/v1/users/${targetId}/undelete`, sa);
    expect(undeleted.status).toBe(200);
    const undeletedBody = await undeleted.json<{ data: { accountStatus: string } }>();
    expect(undeletedBody.data.accountStatus).toBe("active");
  });

  it("resets password once and blocks self-delete", async () => {
    const { token: sa, userId } = await loginAs(["SUPER_ADMIN"]);
    const created = await authJson("POST", "/api/v1/users", sa, {
      fullName: "Reset Me",
      email: `reset-${crypto.randomUUID()}@example.com`,
      role: "LGA_ADMIN",
      lgaId: GEO.katagum,
    });
    const { data } = await created.json<{ data: { user: { id: string } } }>();

    const reset = await authJson("POST", `/api/v1/users/${data.user.id}/reset-password`, sa);
    expect(reset.status).toBe(200);
    const resetBody = await reset.json<{
      data: { temporaryPassword: string; temporaryPasswordExpiresAt: string };
    }>();
    expect(resetBody.data.temporaryPassword.length).toBeGreaterThan(8);

    // Super Admin is not a managed user; self-delete against managed path uses managed id.
    // Attempt delete of a peer managed user as that user via STATE_ADMIN self is covered below.
    const { token: stateToken, userId: stateUserId } = await loginAs(["STATE_ADMIN"], {
      stateId: GEO.bauchi,
    });
    // STATE_ADMIN from createUser is not listed as managed via getManagedUserRow if... wait,
    // createUser assigns STATE_ADMIN role so it IS a managed user. Self-delete should 403.
    const selfDelete = await authJson("POST", `/api/v1/users/${stateUserId}/delete`, stateToken);
    expect(selfDelete.status).toBe(403);
    expect(userId).toBeTruthy();
  });

  it("allocates unique login ids under concurrent creates", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const payloads = Array.from({ length: 4 }, (_, i) => ({
      fullName: `Concurrent STA ${i}`,
      email: `conc-${i}-${crypto.randomUUID()}@example.com`,
      role: "STATE_ADMIN" as const,
      stateId: GEO.bauchi,
    }));
    const results = await Promise.all(
      payloads.map((payload) => authJson("POST", "/api/v1/users", token, payload)),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const bodies = await Promise.all(
      results.map((r) =>
        r.json<{ data: { user: { loginId: string } } }>(),
      ),
    );
    const loginIds = bodies.map((b) => b.data.user.loginId);
    expect(new Set(loginIds).size).toBe(loginIds.length);
  });

  it("forbids polling unit officers from user admin", async () => {
    const email = `puo-${crypto.randomUUID()}@example.com`;
    const userId = await createUser(env.DB, {
      fullName: "PU Officer",
      email,
      password,
      roles: ["POLLING_UNIT_OFFICER"],
    });
    await createDb(env.DB)
      .update(users)
      .set({
        stateId: GEO.bauchi,
        lgaId: GEO.katagum,
        wardId: GEO.madara,
        pollingUnitId: GEO.madaraPu,
      })
      .where(eq(users.id, userId));
    const login = await app.request(
      "/api/v1/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      },
      env,
    );
    const { data } = await login.json<{ data: { accessToken: string } }>();
    const denied = await authJson("GET", "/api/v1/users", data.accessToken);
    expect(denied.status).toBe(403);
  });
});
