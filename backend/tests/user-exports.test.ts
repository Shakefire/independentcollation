import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import { geoLgas, geoPollingUnits, geoStates, geoWards, users } from "../src/db/schema";
import { app } from "../src/index";
import { createUser } from "../src/modules/auth/service";
import { hashPassword } from "../src/modules/auth/password";

const password = "Correct-horse-battery1";

/** INEC-shaped sample geography used after migration 0005 clears fixtures. */
const GEO = {
  bauchi: "st-05",
  katagum: "lga-05-12",
  madara: "ward-05-12-04",
  madaraPu: "pu-05-12-04-001",
  lagos: "st-24",
  ikeja: "lga-24-01",
} as const;

async function loginAsSuperAdmin() {
  const email = `sa-${crypto.randomUUID()}@example.com`;
  await createUser(env.DB, {
    fullName: "Super Admin",
    email,
    password,
    roles: ["SUPER_ADMIN"],
  });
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
      name: "Madara District Head's Office, District Head's Office",
      code: "001",
      createdAt: now,
    },
  ]);
}

async function seedScopedUsers() {
  await seedSampleGeography();
  const db = createDb(env.DB);
  const now = new Date().toISOString();
  const hash = await hashPassword("TempPass1234!");

  const samples = [
    {
      id: crypto.randomUUID(),
      fullName: "State Admin One",
      email: `state-${crypto.randomUUID()}@example.com`,
      loginId: "STA-BAU-0001",
      role: "STATE_ADMIN",
      status: "active",
      stateId: GEO.bauchi,
      lgaId: null as string | null,
      wardId: null as string | null,
      pollingUnitId: null as string | null,
    },
    {
      id: crypto.randomUUID(),
      fullName: "LGA Admin One",
      email: `lga-${crypto.randomUUID()}@example.com`,
      loginId: "LGA-BAU-KAT-0001",
      role: "LGA_ADMIN",
      status: "active",
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: null,
      pollingUnitId: null,
    },
    {
      id: crypto.randomUUID(),
      fullName: "Ward Supervisor One",
      email: `ward-${crypto.randomUUID()}@example.com`,
      loginId: "WRD-BAU-KAT-W04-0001",
      role: "WARD_SUPERVISOR",
      status: "inactive",
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: null,
    },
    {
      id: crypto.randomUUID(),
      fullName: "PU Officer One",
      email: `puo-${crypto.randomUUID()}@example.com`,
      loginId: "PUO-BAU-KAT-W04-PU001-0035",
      role: "POLLING_UNIT_OFFICER",
      status: "active",
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    },
    {
      id: crypto.randomUUID(),
      fullName: "Other State Admin",
      email: `lag-${crypto.randomUUID()}@example.com`,
      loginId: "STA-LAG-0001",
      role: "STATE_ADMIN",
      status: "suspended",
      stateId: GEO.lagos,
      lgaId: null,
      wardId: null,
      pollingUnitId: null,
    },
  ];

  for (const sample of samples) {
    await db.insert(users).values({
      id: sample.id,
      fullName: sample.fullName,
      email: sample.email,
      passwordHash: hash,
      accountStatus: sample.status,
      loginId: sample.loginId,
      phone: "08000000000",
      mustChangePassword: 0,
      temporaryPasswordExpiresAt: null,
      lastLoginAt: null,
      stateId: sample.stateId,
      lgaId: sample.lgaId,
      wardId: sample.wardId,
      pollingUnitId: sample.pollingUnitId,
      createdAt: now,
      updatedAt: now,
    });
    await env.DB.prepare(
      "INSERT INTO user_roles (id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
    )
      .bind(crypto.randomUUID(), sample.id, sample.role, now)
      .run();
  }
  return samples;
}

describe("user exports", () => {
  it("forbids non-super-admin access", async () => {
    const email = `state-${crypto.randomUUID()}@example.com`;
    await createUser(env.DB, {
      fullName: "State Only",
      email,
      password,
      roles: ["STATE_ADMIN"],
    });
    const login = await app.request(
      "/api/v1/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      },
      env,
    );
    const body = await login.json<{ data: { accessToken: string } }>();
    const response = await app.request(
      "/api/v1/user-exports/stats",
      { headers: { authorization: `Bearer ${body.data.accessToken}` } },
      env,
    );
    expect(response.status).toBe(403);
  });

  it("filters by geography, role, and account status", async () => {
    const { token } = await loginAsSuperAdmin();
    await seedScopedUsers();

    const statePreview = await app.request(
      `/api/v1/user-exports/preview?scope=state&stateId=${GEO.bauchi}&accountStatus=all&pageSize=50`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(statePreview.status).toBe(200);
    const stateBody = await statePreview.json<{
      data: { totalUsers: number; rows: Array<{ fullName: string; stateName: string | null }> };
    }>();
    expect(stateBody.data.totalUsers).toBeGreaterThanOrEqual(4);
    expect(stateBody.data.rows.every((row) => row.stateName === "Bauchi")).toBe(true);

    const puPreview = await app.request(
      `/api/v1/user-exports/preview?scope=polling_unit&stateId=${GEO.bauchi}&lgaId=${GEO.katagum}&wardId=${GEO.madara}&pollingUnitId=${GEO.madaraPu}&roles=POLLING_UNIT_OFFICER`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    const puBody = await puPreview.json<{ data: { totalUsers: number; rows: Array<{ role: string }> } }>();
    expect(puPreview.status).toBe(200);
    expect(puBody.data.totalUsers).toBe(1);
    expect(puBody.data.rows[0]?.role).toBe("POLLING_UNIT_OFFICER");

    const inactive = await app.request(
      `/api/v1/user-exports/preview?scope=ward&stateId=${GEO.bauchi}&lgaId=${GEO.katagum}&wardId=${GEO.madara}&accountStatus=inactive`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    const inactiveBody = await inactive.json<{ data: { totalUsers: number } }>();
    expect(inactiveBody.data.totalUsers).toBe(1);

    const invalid = await app.request(
      `/api/v1/user-exports/preview?scope=lga&stateId=${GEO.bauchi}&lgaId=${GEO.ikeja}`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(invalid.status).toBe(400);
  });

  it("generates CSV and Excel exports without password hashes", async () => {
    const { token } = await loginAsSuperAdmin();
    await seedScopedUsers();

    const create = await app.request(
      "/api/v1/user-exports",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scope: "state",
          stateId: GEO.bauchi,
          roles: "all",
          accountStatus: "all",
          format: "csv",
        }),
      },
      env,
    );
    expect(create.status).toBe(200);
    const created = await create.json<{
      data: { id: string; userCount: number; reference: string; includesTemporaryPasswords: boolean };
    }>();
    expect(created.data.userCount).toBeGreaterThanOrEqual(4);
    expect(created.data.includesTemporaryPasswords).toBe(false);

    const download = await app.request(
      `/api/v1/user-exports/${created.data.id}/download`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(download.status).toBe(200);
    const text = await download.text();
    expect(text).toContain("Internal User ID");
    expect(text).toContain("Generated User/Login ID");
    expect(text).toContain("State Admin One");
    expect(text).not.toContain("pbkdf2-sha256");
    expect(text).not.toContain("Temporary Password");

    const xlsx = await app.request(
      "/api/v1/user-exports",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scope: "lga",
          stateId: GEO.bauchi,
          lgaId: GEO.katagum,
          format: "xlsx",
          accountStatus: "active",
        }),
      },
      env,
    );
    expect(xlsx.status).toBe(200);
    const xlsxBody = await xlsx.json<{ data: { id: string } }>();
    const file = await app.request(
      `/api/v1/user-exports/${xlsxBody.data.id}/download`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    const bytes = new Uint8Array(await file.arrayBuffer());
    // OOXML packages are ZIP archives (local file header signature PK\x03\x04).
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const asText = new TextDecoder("latin1").decode(bytes);
    expect(asText).not.toContain("pbkdf2");
  });

  it("issues temporary passwords only with explicit confirmation", async () => {
    const { token, userId } = await loginAsSuperAdmin();
    const samples = await seedScopedUsers();
    const target = samples.find((item) => item.role === "POLLING_UNIT_OFFICER")!;

    const denied = await app.request(
      "/api/v1/user-exports",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scope: "polling_unit",
          stateId: GEO.bauchi,
          lgaId: GEO.katagum,
          wardId: GEO.madara,
          pollingUnitId: GEO.madaraPu,
          format: "csv",
          issueTemporaryPasswords: true,
        }),
      },
      env,
    );
    expect(denied.status).toBe(400);

    const created = await app.request(
      "/api/v1/user-exports",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scope: "polling_unit",
          stateId: GEO.bauchi,
          lgaId: GEO.katagum,
          wardId: GEO.madara,
          pollingUnitId: GEO.madaraPu,
          format: "csv",
          issueTemporaryPasswords: true,
          confirmPassword: password,
        }),
      },
      env,
    );
    expect(created.status).toBe(200);
    const body = await created.json<{
      data: { id: string; includesTemporaryPasswords: boolean };
    }>();
    expect(body.data.includesTemporaryPasswords).toBe(true);

    const download = await app.request(
      `/api/v1/user-exports/${body.data.id}/download`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    const csv = await download.text();
    expect(csv).toContain("Temporary Password");
    expect(csv).toContain("PU Officer One");

    const updated = await createDb(env.DB)
      .select()
      .from(users)
      .where(eq(users.id, target.id))
      .limit(1);
    expect(updated[0]?.mustChangePassword).toBe(1);

    const details = await app.request(
      `/api/v1/user-exports/${body.data.id}`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    const detailBody = await details.json<{ data: Record<string, unknown> }>();
    expect(JSON.stringify(detailBody.data)).not.toMatch(/Temporary Password|pbkdf2/);

    // Actor still exists and is not affected as SUPER_ADMIN-only export target
    const actor = await createDb(env.DB).select().from(users).where(eq(users.id, userId)).limit(1);
    expect(actor[0]?.mustChangePassword).toBe(0);
  });

  it("lists export history and geography endpoints", async () => {
    const { token } = await loginAsSuperAdmin();
    await seedSampleGeography();
    const states = await app.request(
      "/api/v1/geography/states",
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(states.status).toBe(200);
    const stateBody = await states.json<{ data: { items: Array<{ id: string }> } }>();
    expect(stateBody.data.items.some((item) => item.id === GEO.bauchi)).toBe(true);

    const history = await app.request(
      "/api/v1/user-exports?page=1&pageSize=10",
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(history.status).toBe(200);
  });
});
