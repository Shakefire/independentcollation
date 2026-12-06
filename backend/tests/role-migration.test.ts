import { env } from "cloudflare:test";
import { createUser } from "../src/modules/auth/service";
import { AppError } from "../src/shared/errors";
import { app } from "../src/index";

const password = "Correct-horse-battery1";

function uniqueEmail() {
  return `puo-${crypto.randomUUID()}@example.com`;
}

describe("POLLING_UNIT_OFFICER role", () => {
  it("creates and returns POLLING_UNIT_OFFICER on login and /me", async () => {
    const email = uniqueEmail();
    const userId = await createUser(env.DB, {
      fullName: "Polling Unit Officer Fixture",
      email,
      password,
      roles: ["POLLING_UNIT_OFFICER"],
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
    expect(login.status).toBe(200);
    const loginBody = await login.json<{
      data: { accessToken: string; user: { id: string; roles: string[] } };
    }>();
    expect(loginBody.data.user.id).toBe(userId);
    expect(loginBody.data.user.roles).toEqual(["POLLING_UNIT_OFFICER"]);
    expect(loginBody.data.user.roles).not.toContain("ELECTION_OFFICER");

    const me = await app.request(
      "/api/v1/auth/me",
      { headers: { authorization: `Bearer ${loginBody.data.accessToken}` } },
      env,
    );
    expect(me.status).toBe(200);
    const meBody = await me.json<{ data: { roles: string[]; id: string } }>();
    expect(meBody.data.roles).toEqual(["POLLING_UNIT_OFFICER"]);
    expect(meBody.data.id).toBe(userId);
  });

  it("local DB after 0002 has no assignable ELECTION_OFFICER rows", async () => {
    const leftover = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM user_roles WHERE role = ?",
    )
      .bind("ELECTION_OFFICER")
      .first<{ count: number }>();
    expect(Number(leftover?.count ?? -1)).toBe(0);
  });

  it("rejects creating a user with the retired ELECTION_OFFICER role", async () => {
    await expect(
      createUser(env.DB, {
        fullName: "Legacy Role",
        email: uniqueEmail(),
        password,
        // Cast simulates a stale client still sending the old identifier.
        roles: ["ELECTION_OFFICER" as never],
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: "VALIDATION",
    } satisfies Partial<AppError>);
  });

  it("CHECK constraint accepts POLLING_UNIT_OFFICER after migration 0002", async () => {
    const result = await env.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'user_roles'",
    ).first<{ sql: string }>();
    const sql = result?.sql ?? "";
    expect(sql).toContain("POLLING_UNIT_OFFICER");
    expect(sql).not.toContain("ELECTION_OFFICER");
  });
});

