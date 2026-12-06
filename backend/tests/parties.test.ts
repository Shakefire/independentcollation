import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import { auditEvents, politicalParties } from "../src/db/schema";
import { app } from "../src/index";
import { createUser } from "../src/modules/auth/service";
import { assertPartyAssignable } from "../src/modules/parties/service";
import { PARTY_LOGO_POLICY } from "../src/modules/parties/logo-policy";

const password = "Correct-horse-battery1";

/** Minimal valid PNG (1x1). */
const PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x00, 0x03, 0x00, 0x01, 0x00, 0x05, 0xfe, 0xd4, 0xef, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
  0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

const JPEG_BYTES = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

async function loginAs(roles: Array<"SUPER_ADMIN" | "STATE_ADMIN">) {
  const email = `${roles[0]!.toLowerCase()}-${crypto.randomUUID()}@example.com`;
  const userId = await createUser(env.DB, {
    fullName: "Test User",
    email,
    password,
    roles,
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
  const body = await response.json<{ data: { accessToken: string } }>();
  return { token: body.data.accessToken, userId, email };
}

async function authJson(
  method: string,
  path: string,
  token: string,
  body?: unknown,
) {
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

describe("political parties", () => {
  it("creates a party and records an audit event", async () => {
    const { token, userId } = await loginAs(["SUPER_ADMIN"]);
    const name = `People First Movement ${crypto.randomUUID().slice(0, 8)}`;
    const acronym = `PFM${crypto.randomUUID().slice(0, 4)}`;

    const response = await authJson("POST", "/api/v1/parties", token, {
      name,
      acronym,
      description: "Registered for results referencing.",
    });
    expect(response.status).toBe(201);
    const body = await response.json<{
      data: { id: string; name: string; acronym: string; status: string; createdByUserId: string };
    }>();
    expect(body.data.name).toBe(name);
    expect(body.data.acronym).toBe(acronym);
    expect(body.data.status).toBe("ACTIVE");
    expect(body.data.createdByUserId).toBe(userId);

    const audits = await createDb(env.DB)
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.resourceId, body.data.id));
    expect(audits.some((row) => row.action === "party.created")).toBe(true);
  });

  it("rejects duplicate names and acronyms including case/whitespace variants", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const suffix = crypto.randomUUID().slice(0, 6);
    const create = await authJson("POST", "/api/v1/parties", token, {
      name: `Unity  Alliance ${suffix}`,
      acronym: `UA${suffix}`,
    });
    expect(create.status).toBe(201);

    const dupName = await authJson("POST", "/api/v1/parties", token, {
      name: `  unity   alliance ${suffix} `,
      acronym: `ZZ${suffix}`,
    });
    expect(dupName.status).toBe(409);
    const dupNameBody = await dupName.json<{ error: { code: string } }>();
    expect(dupNameBody.error.code).toBe("DUPLICATE_PARTY_NAME");

    const dupAcronym = await authJson("POST", "/api/v1/parties", token, {
      name: `Different Party ${suffix}`,
      acronym: ` ua${suffix} `,
    });
    expect(dupAcronym.status).toBe(409);
    const dupAcronymBody = await dupAcronym.json<{ error: { code: string } }>();
    expect(dupAcronymBody.error.code).toBe("DUPLICATE_PARTY_ACRONYM");
  });

  it("updates party fields without changing the stable id", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const suffix = crypto.randomUUID().slice(0, 6);
    const created = await authJson("POST", "/api/v1/parties", token, {
      name: `Reform Party ${suffix}`,
      acronym: `RP${suffix}`,
    });
    const createdBody = await created.json<{ data: { id: string } }>();

    const updated = await authJson("PATCH", `/api/v1/parties/${createdBody.data.id}`, token, {
      name: `Reform Party Nigeria ${suffix}`,
      description: "Updated description",
    });
    expect(updated.status).toBe(200);
    const updatedBody = await updated.json<{
      data: { id: string; name: string; description: string | null };
    }>();
    expect(updatedBody.data.id).toBe(createdBody.data.id);
    expect(updatedBody.data.name).toContain("Nigeria");
    expect(updatedBody.data.description).toBe("Updated description");
  });

  it("activates and deactivates parties and blocks assignment when inactive", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const suffix = crypto.randomUUID().slice(0, 6);
    const created = await authJson("POST", "/api/v1/parties", token, {
      name: `Civic League ${suffix}`,
      acronym: `CL${suffix}`,
    });
    const { data: party } = await created.json<{ data: { id: string } }>();

    const deactivated = await authJson("POST", `/api/v1/parties/${party.id}/deactivate`, token);
    expect(deactivated.status).toBe(200);
    const deactivatedBody = await deactivated.json<{ data: { status: string } }>();
    expect(deactivatedBody.data.status).toBe("INACTIVE");

    await expect(assertPartyAssignable(env.DB, party.id)).rejects.toMatchObject({
      code: "PARTY_INACTIVE",
    });

    const row = await createDb(env.DB)
      .select()
      .from(politicalParties)
      .where(eq(politicalParties.id, party.id))
      .limit(1);
    expect(row[0]?.id).toBe(party.id);

    const activated = await authJson("POST", `/api/v1/parties/${party.id}/activate`, token);
    expect(activated.status).toBe(200);
    await expect(assertPartyAssignable(env.DB, party.id)).resolves.toBeUndefined();
  });

  it("forbids non-super-admin mutations but allows authenticated reads", async () => {
    const admin = await loginAs(["SUPER_ADMIN"]);
    const stateAdmin = await loginAs(["STATE_ADMIN"]);
    const suffix = crypto.randomUUID().slice(0, 6);
    const created = await authJson("POST", "/api/v1/parties", admin.token, {
      name: `National Progress ${suffix}`,
      acronym: `NP${suffix}`,
    });
    const { data: party } = await created.json<{ data: { id: string } }>();

    const forbidden = await authJson("POST", "/api/v1/parties", stateAdmin.token, {
      name: `Should Fail ${suffix}`,
      acronym: `SF${suffix}`,
    });
    expect(forbidden.status).toBe(403);

    const list = await authJson("GET", "/api/v1/parties?search=National", stateAdmin.token);
    expect(list.status).toBe(200);

    const detail = await authJson("GET", `/api/v1/parties/${party.id}`, stateAdmin.token);
    expect(detail.status).toBe(200);
  });

  it("rejects unauthenticated access", async () => {
    const response = await app.request("/api/v1/parties", { method: "GET" }, env);
    expect(response.status).toBe(401);
  });

  it("paginates and searches parties", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const marker = crypto.randomUUID().slice(0, 8);
    for (let i = 0; i < 3; i += 1) {
      const response = await authJson("POST", "/api/v1/parties", token, {
        name: `Searchable ${marker} Party ${i}`,
        acronym: `S${marker}${i}`,
      });
      expect(response.status).toBe(201);
    }

    const page1 = await authJson(
      "GET",
      `/api/v1/parties?search=${marker}&page=1&pageSize=2`,
      token,
    );
    expect(page1.status).toBe(200);
    const page1Body = await page1.json<{
      data: { total: number; page: number; pageSize: number; items: unknown[] };
    }>();
    expect(page1Body.data.total).toBeGreaterThanOrEqual(3);
    expect(page1Body.data.items.length).toBe(2);
    expect(page1Body.data.pageSize).toBe(2);

    const page2 = await authJson(
      "GET",
      `/api/v1/parties?search=${marker}&page=2&pageSize=2`,
      token,
    );
    const page2Body = await page2.json<{ data: { items: unknown[] } }>();
    expect(page2Body.data.items.length).toBeGreaterThanOrEqual(1);
  });

  it("uploads a valid logo, replaces it safely, and serves the object", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const suffix = crypto.randomUUID().slice(0, 6);
    const created = await authJson("POST", "/api/v1/parties", token, {
      name: `Logo Party ${suffix}`,
      acronym: `LP${suffix}`,
    });
    const { data: party } = await created.json<{ data: { id: string } }>();

    const form = new FormData();
    form.append("logo", new File([PNG_BYTES], "logo.png", { type: "image/png" }));
    const upload = await app.request(
      `/api/v1/parties/${party.id}/logo`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: form,
      },
      env,
    );
    expect(upload.status).toBe(200);
    const uploadBody = await upload.json<{
      data: { logo: { present: boolean; contentType: string | null; downloadPath: string | null } };
    }>();
    expect(uploadBody.data.logo.present).toBe(true);
    expect(uploadBody.data.logo.contentType).toBe("image/png");

    const firstRow = await createDb(env.DB)
      .select()
      .from(politicalParties)
      .where(eq(politicalParties.id, party.id))
      .limit(1);
    const firstKey = firstRow[0]?.logoObjectKey;
    expect(firstKey).toBeTruthy();

    const replaceForm = new FormData();
    replaceForm.append("logo", new File([JPEG_BYTES], "logo.jpg", { type: "image/jpeg" }));
    const replace = await app.request(
      `/api/v1/parties/${party.id}/logo`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: replaceForm,
      },
      env,
    );
    expect(replace.status).toBe(200);
    const replaceBody = await replace.json<{
      data: { logo: { contentType: string | null } };
    }>();
    expect(replaceBody.data.logo.contentType).toBe("image/jpeg");

    const secondRow = await createDb(env.DB)
      .select()
      .from(politicalParties)
      .where(eq(politicalParties.id, party.id))
      .limit(1);
    expect(secondRow[0]?.logoObjectKey).toBeTruthy();
    expect(secondRow[0]?.logoObjectKey).not.toBe(firstKey);
    expect(await env.EVIDENCE_BUCKET.head(firstKey!)).toBeNull();
    expect(await env.EVIDENCE_BUCKET.head(secondRow[0]!.logoObjectKey!)).not.toBeNull();

    const download = await app.request(
      `/api/v1/parties/${party.id}/logo`,
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("image/jpeg");
  });

  it("rejects invalid logo contents and oversized files", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const suffix = crypto.randomUUID().slice(0, 6);
    const created = await authJson("POST", "/api/v1/parties", token, {
      name: `Bad Logo Party ${suffix}`,
      acronym: `BL${suffix}`,
    });
    const { data: party } = await created.json<{ data: { id: string } }>();

    const fake = new FormData();
    fake.append(
      "logo",
      new File([new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b])], "logo.png", {
        type: "image/png",
      }),
    );
    const invalid = await app.request(
      `/api/v1/parties/${party.id}/logo`,
      { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fake },
      env,
    );
    expect(invalid.status).toBe(400);
    const invalidBody = await invalid.json<{ error: { code: string } }>();
    expect(invalidBody.error.code).toBe("INVALID_LOGO");

    const oversized = new Uint8Array(PARTY_LOGO_POLICY.maxBytes + 1);
    oversized.set(PNG_BYTES.slice(0, 8), 0);
    const bigForm = new FormData();
    bigForm.append("logo", new File([oversized], "big.png", { type: "image/png" }));
    const tooLarge = await app.request(
      `/api/v1/parties/${party.id}/logo`,
      { method: "POST", headers: { authorization: `Bearer ${token}` }, body: bigForm },
      env,
    );
    expect(tooLarge.status).toBe(400);
    const tooLargeBody = await tooLarge.json<{ error: { code: string } }>();
    expect(tooLargeBody.error.code).toBe("LOGO_TOO_LARGE");

    const row = await createDb(env.DB)
      .select()
      .from(politicalParties)
      .where(eq(politicalParties.id, party.id))
      .limit(1);
    expect(row[0]?.logoObjectKey).toBeNull();
  });

  it("refuses hard delete and returns empty participation history when unassigned", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const suffix = crypto.randomUUID().slice(0, 6);
    const created = await authJson("POST", "/api/v1/parties", token, {
      name: `Preserve Party ${suffix}`,
      acronym: `PP${suffix}`,
    });
    const { data: party } = await created.json<{ data: { id: string } }>();

    const deleted = await authJson("DELETE", `/api/v1/parties/${party.id}`, token);
    expect(deleted.status).toBe(405);

    const stillThere = await authJson("GET", `/api/v1/parties/${party.id}`, token);
    expect(stillThere.status).toBe(200);

    const history = await authJson("GET", `/api/v1/parties/${party.id}/participations`, token);
    expect(history.status).toBe(200);
    const historyBody = await history.json<{
      data: { available: boolean; items: unknown[] };
    }>();
    expect(historyBody.data.available).toBe(true);
    expect(historyBody.data.items).toEqual([]);
  });

  it("handles concurrent duplicate create attempts", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const suffix = crypto.randomUUID().slice(0, 6);
    const payload = {
      name: `Concurrent Party ${suffix}`,
      acronym: `CP${suffix}`,
    };

    const [first, second] = await Promise.all([
      authJson("POST", "/api/v1/parties", token, payload),
      authJson("POST", "/api/v1/parties", token, payload),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);
  });
});
