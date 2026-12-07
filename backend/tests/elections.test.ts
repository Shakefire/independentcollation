import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import {
  auditEvents,
  electionContests,
  elections,
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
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

async function createActiveParty(token: string, label: string) {
  const suffix = crypto.randomUUID().slice(0, 6);
  const response = await authJson("POST", "/api/v1/parties", token, {
    name: `${label} Party ${suffix}`,
    acronym: `${label.slice(0, 2).toUpperCase()}${suffix}`,
  });
  expect(response.status).toBe(201);
  const body = await response.json<{ data: { id: string } }>();
  return body.data.id;
}

function nationalPresidentialPayload(partyIds: string[], nameSuffix: string) {
  return {
    name: `Presidential ${nameSuffix}`,
    electionType: "Presidential Election",
    electionDate: "2027-02-25",
    description: "National draft election",
    coverageLevel: "national",
    coverage: [],
    contests: [
      {
        name: "President",
        position: "President",
        scopeLevel: "national",
        partyIds,
      },
    ],
  };
}

describe("elections", () => {
  beforeEach(async () => {
    await seedSampleGeography();
  });

  it("creates a DRAFT national election with contests and parties", async () => {
    const { token, userId } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Nat");
    const suffix = crypto.randomUUID().slice(0, 6);

    const response = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([partyId], suffix),
    );
    expect(response.status).toBe(201);
    const body = await response.json<{
      data: {
        id: string;
        status: string;
        coverageLevel: string;
        createdByUserId: string;
        contests: Array<{ partyIds: string[] }>;
      };
    }>();
    expect(body.data.status).toBe("DRAFT");
    expect(body.data.coverageLevel).toBe("national");
    expect(body.data.createdByUserId).toBe(userId);
    expect(body.data.contests).toHaveLength(1);
    expect(body.data.contests[0]!.partyIds).toEqual([partyId]);

    const audits = await createDb(env.DB)
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.resourceId, body.data.id));
    expect(audits.some((row) => row.action === "election.created")).toBe(true);
  });

  it("rejects national coverage that includes geography items", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Bad");
    const response = await authJson("POST", "/api/v1/elections", token, {
      name: `Bad National ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Presidential Election",
      electionDate: "2027-02-25",
      coverageLevel: "national",
      coverage: [{ geoType: "state", geoId: GEO.bauchi }],
      contests: [
        { name: "President", position: "President", scopeLevel: "national", partyIds: [partyId] },
      ],
    });
    expect(response.status).toBe(400);
    const body = await response.json<{ error: { code: string } }>();
    expect(body.error.code).toBe("INVALID_COVERAGE");
  });

  it("rejects mixed-level election coverage and orphan LGA under state election", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Mix");

    const mixed = await authJson("POST", "/api/v1/elections", token, {
      name: `Mixed ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Governorship Election",
      electionDate: "2027-03-01",
      coverageLevel: "state",
      coverage: [
        { geoType: "state", geoId: GEO.bauchi },
        { geoType: "ward", geoId: GEO.madara },
      ],
      contests: [
        {
          name: "Governor",
          position: "Governor",
          scopeLevel: "state",
          partyIds: [partyId],
          coverage: [{ geoType: "state", geoId: GEO.bauchi }],
        },
      ],
    });
    expect(mixed.status).toBe(400);

    const outside = await authJson("POST", "/api/v1/elections", token, {
      name: `State Only ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Governorship Election",
      electionDate: "2027-03-01",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.bauchi }],
      contests: [
        {
          name: "Governor",
          position: "Governor",
          scopeLevel: "state",
          partyIds: [partyId],
          coverage: [{ geoType: "lga", geoId: GEO.ikeja }],
        },
      ],
    });
    expect(outside.status).toBe(400);
    const outsideBody = await outside.json<{ error: { code: string } }>();
    expect(outsideBody.error.code).toBe("INVALID_COVERAGE");
  });

  it("rejects contest coverage outside election coverage", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Out");
    const created = await authJson("POST", "/api/v1/elections", token, {
      name: `Bauchi Gov ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Governorship Election",
      electionDate: "2027-03-01",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.bauchi }],
      contests: [
        {
          name: "Governor",
          position: "Governor",
          scopeLevel: "state",
          partyIds: [partyId],
          coverage: [{ geoType: "state", geoId: GEO.bauchi }],
        },
      ],
    });
    expect(created.status).toBe(201);
    const { data: election } = await created.json<{
      data: { id: string; contests: Array<{ id: string }> };
    }>();

    const replace = await authJson(
      "PUT",
      `/api/v1/elections/${election.id}/contests/${election.contests[0]!.id}/coverage`,
      token,
      { coverage: [{ geoType: "state", geoId: GEO.lagos }] },
    );
    expect(replace.status).toBe(400);
  });

  it("rejects INACTIVE party assignment and DRAFT-only party replace when OPEN", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const activeId = await createActiveParty(token, "Act");
    const inactiveId = await createActiveParty(token, "Ina");
    await authJson("POST", `/api/v1/parties/${inactiveId}/deactivate`, token);

    const blocked = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([inactiveId], crypto.randomUUID().slice(0, 6)),
    );
    expect(blocked.status).toBe(409);
    const blockedBody = await blocked.json<{ error: { code: string } }>();
    expect(blockedBody.error.code).toBe("PARTY_INACTIVE");

    const created = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([activeId], crypto.randomUUID().slice(0, 6)),
    );
    expect(created.status).toBe(201);
    const { data: election } = await created.json<{
      data: { id: string; contests: Array<{ id: string }> };
    }>();

    const opened = await authJson("POST", `/api/v1/elections/${election.id}/open`, token);
    expect(opened.status).toBe(200);

    const parties = await authJson(
      "PUT",
      `/api/v1/elections/${election.id}/contests/${election.contests[0]!.id}/parties`,
      token,
      { partyIds: [activeId] },
    );
    expect(parties.status).toBe(409);
    const partiesBody = await parties.json<{ error: { code: string } }>();
    expect(partiesBody.error.code).toBe("ELECTION_NOT_DRAFT");
  });

  it("opens after preflight, closes without deleting, reopens with reason audit", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Life");
    const created = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([partyId], crypto.randomUUID().slice(0, 6)),
    );
    const { data: election } = await created.json<{ data: { id: string } }>();

    const openFailEmpty = await authJson("POST", "/api/v1/elections", token, {
      name: `Empty Contests ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Presidential Election",
      electionDate: "2027-02-25",
      coverageLevel: "national",
      contests: [
        {
          name: "President",
          position: "President",
          scopeLevel: "national",
          partyIds: [partyId],
        },
      ],
    });
    expect(openFailEmpty.status).toBe(201);
    const emptyElection = await openFailEmpty.json<{
      data: { id: string; contests: Array<{ id: string }> };
    }>();
    await createDb(env.DB)
      .delete(electionContests)
      .where(eq(electionContests.electionId, emptyElection.data.id));
    const notReady = await authJson(
      "POST",
      `/api/v1/elections/${emptyElection.data.id}/open`,
      token,
    );
    expect(notReady.status).toBe(400);
    const notReadyBody = await notReady.json<{ error: { code: string } }>();
    expect(notReadyBody.error.code).toBe("ELECTION_NOT_READY");

    const opened = await authJson("POST", `/api/v1/elections/${election.id}/open`, token);
    expect(opened.status).toBe(200);
    const openedBody = await opened.json<{ data: { status: string } }>();
    expect(openedBody.data.status).toBe("OPEN");

    const contestsBeforeClose = await createDb(env.DB)
      .select()
      .from(electionContests)
      .where(eq(electionContests.electionId, election.id));
    expect(contestsBeforeClose.length).toBeGreaterThan(0);

    const closed = await authJson("POST", `/api/v1/elections/${election.id}/close`, token);
    expect(closed.status).toBe(200);
    const closedBody = await closed.json<{ data: { status: string } }>();
    expect(closedBody.data.status).toBe("CLOSED");

    const contestsAfterClose = await createDb(env.DB)
      .select()
      .from(electionContests)
      .where(eq(electionContests.electionId, election.id));
    expect(contestsAfterClose).toHaveLength(contestsBeforeClose.length);

    const reopenBad = await authJson("POST", `/api/v1/elections/${election.id}/reopen`, token, {
      reason: "short",
    });
    expect(reopenBad.status).toBe(400);

    const reopen = await authJson("POST", `/api/v1/elections/${election.id}/reopen`, token, {
      reason: "Corrected ballot paper distribution schedule.",
    });
    expect(reopen.status).toBe(200);
    const reopenBody = await reopen.json<{ data: { status: string } }>();
    expect(reopenBody.data.status).toBe("OPEN");

    const audits = await createDb(env.DB)
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.resourceId, election.id));
    const reopenAudit = audits.find((row) => row.action === "election.reopened");
    expect(reopenAudit).toBeTruthy();
    expect(String(reopenAudit?.detailJson ?? "")).toContain("Corrected ballot");
  });

  it("handles concurrent open: one success and one conflict", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Con");
    const created = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([partyId], crypto.randomUUID().slice(0, 6)),
    );
    const { data: election } = await created.json<{ data: { id: string } }>();

    const [first, second] = await Promise.all([
      authJson("POST", `/api/v1/elections/${election.id}/open`, token),
      authJson("POST", `/api/v1/elections/${election.id}/open`, token),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 409]);
  });

  it("deletes DRAFT elections and refuses delete when OPEN", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Del");
    const draft = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([partyId], crypto.randomUUID().slice(0, 6)),
    );
    const { data: draftElection } = await draft.json<{ data: { id: string } }>();

    const deleted = await authJson("DELETE", `/api/v1/elections/${draftElection.id}`, token);
    expect(deleted.status).toBe(200);
    const gone = await authJson("GET", `/api/v1/elections/${draftElection.id}`, token);
    expect(gone.status).toBe(404);

    const openable = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([partyId], crypto.randomUUID().slice(0, 6)),
    );
    const { data: openElection } = await openable.json<{ data: { id: string } }>();
    await authJson("POST", `/api/v1/elections/${openElection.id}/open`, token);

    const refuse = await authJson("DELETE", `/api/v1/elections/${openElection.id}`, token);
    expect(refuse.status).toBe(409);
    const still = await createDb(env.DB)
      .select()
      .from(elections)
      .where(eq(elections.id, openElection.id));
    expect(still).toHaveLength(1);
  });

  it("lists party participations from contest assignments", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Part");
    const created = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([partyId], crypto.randomUUID().slice(0, 6)),
    );
    const { data: election } = await created.json<{
      data: { id: string; name: string; contests: Array<{ id: string; name: string }> };
    }>();

    const history = await authJson("GET", `/api/v1/parties/${partyId}/participations`, token);
    expect(history.status).toBe(200);
    const historyBody = await history.json<{
      data: {
        available: boolean;
        items: Array<{ electionId: string; contestId: string; contestName: string }>;
      };
    }>();
    expect(historyBody.data.available).toBe(true);
    expect(historyBody.data.items.some((item) => item.electionId === election.id)).toBe(true);
    expect(historyBody.data.items[0]!.contestName).toBe("President");
  });

  it("allows metadata PATCH when OPEN but blocks structural contest create", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Meta");
    const created = await authJson(
      "POST",
      "/api/v1/elections",
      token,
      nationalPresidentialPayload([partyId], crypto.randomUUID().slice(0, 6)),
    );
    const { data: election } = await created.json<{ data: { id: string } }>();
    await authJson("POST", `/api/v1/elections/${election.id}/open`, token);

    const patched = await authJson("PATCH", `/api/v1/elections/${election.id}`, token, {
      description: "Updated while open",
    });
    expect(patched.status).toBe(200);

    const contest = await authJson("POST", `/api/v1/elections/${election.id}/contests`, token, {
      name: "Extra",
      position: "President",
      scopeLevel: "national",
      partyIds: [partyId],
    });
    expect(contest.status).toBe(409);
  });

  it("rejects contradictory contest position and scope_level combinations", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Scp");

    const presidentAsWard = await authJson("POST", "/api/v1/elections", token, {
      name: `Bad Scope ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Presidential Election",
      electionDate: "2027-02-25",
      coverageLevel: "national",
      contests: [
        {
          name: "President",
          position: "President",
          scopeLevel: "ward",
          partyIds: [partyId],
        },
      ],
    });
    expect(presidentAsWard.status).toBe(400);
    const body = await presidentAsWard.json<{ error: { code: string } }>();
    expect(body.error.code).toBe("VALIDATION_ERROR");

    const governorNational = await authJson("POST", "/api/v1/elections", token, {
      name: `Gov Broad ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Governorship Election",
      electionDate: "2027-03-01",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.bauchi }],
      contests: [
        {
          name: "Governor",
          position: "Governor",
          scopeLevel: "national",
          partyIds: [partyId],
          coverage: [{ geoType: "state", geoId: GEO.bauchi }],
        },
      ],
    });
    expect(governorNational.status).toBe(400);
  });

  it("leaves no election row when create validation fails before write", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const before = await createDb(env.DB).select({ id: elections.id }).from(elections);
    const response = await authJson("POST", "/api/v1/elections", token, {
      name: `Atomic Fail ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Presidential Election",
      electionDate: "2027-02-25",
      coverageLevel: "national",
      coverage: [{ geoType: "state", geoId: GEO.bauchi }],
      contests: [
        {
          name: "President",
          position: "President",
          scopeLevel: "national",
          partyIds: [crypto.randomUUID()],
        },
      ],
    });
    expect(response.status).toBe(400);
    const after = await createDb(env.DB).select({ id: elections.id }).from(elections);
    expect(after).toHaveLength(before.length);
  });

  it("forbids non-super-admin election mutations", async () => {
    const { token: adminToken } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(adminToken, "Authz");
    const { token: stateToken } = await loginAs(["STATE_ADMIN"]);
    const denied = await authJson(
      "POST",
      "/api/v1/elections",
      stateToken,
      nationalPresidentialPayload([partyId], crypto.randomUUID().slice(0, 6)),
    );
    expect(denied.status).toBe(403);
  });

  it("requires constituency text for constituency_label contests", async () => {
    const { token } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(token, "Sen");
    const response = await authJson("POST", "/api/v1/elections", token, {
      name: `Senate ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "National Assembly Election",
      electionDate: "2027-02-25",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.bauchi }],
      contests: [
        {
          name: "Senator",
          position: "Senator",
          scopeLevel: "constituency_label",
          partyIds: [partyId],
          coverage: [{ geoType: "state", geoId: GEO.bauchi }],
        },
      ],
    });
    expect(response.status).toBe(400);

    const ok = await authJson("POST", "/api/v1/elections", token, {
      name: `Senate OK ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "National Assembly Election",
      electionDate: "2027-02-25",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.bauchi }],
      contests: [
        {
          name: "Senator Bauchi North",
          position: "Senator",
          constituency: "Bauchi North",
          scopeLevel: "constituency_label",
          partyIds: [partyId],
          coverage: [{ geoType: "state", geoId: GEO.bauchi }],
        },
      ],
    });
    expect(ok.status).toBe(201);
  });

  it("hides DRAFT elections from non-Super Admin readers", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createActiveParty(admin, "Hide");
    const created = await authJson(
      "POST",
      "/api/v1/elections",
      admin,
      nationalPresidentialPayload([partyId], crypto.randomUUID().slice(0, 6)),
    );
    expect(created.status).toBe(201);
    const { data: draft } = await created.json<{ data: { id: string } }>();

    const { token: stateAdmin } = await loginAs(["STATE_ADMIN"]);
    const listed = await authJson("GET", "/api/v1/elections?status=all", stateAdmin);
    expect(listed.status).toBe(200);
    const listedBody = await listed.json<{
      data: { items: Array<{ id: string; status: string }> };
    }>();
    expect(listedBody.data.items.find((item) => item.id === draft.id)).toBeUndefined();

    const draftOnly = await authJson("GET", "/api/v1/elections?status=DRAFT", stateAdmin);
    expect(draftOnly.status).toBe(200);
    const draftBody = await draftOnly.json<{ data: { items: unknown[] } }>();
    expect(draftBody.data.items).toHaveLength(0);

    const detail = await authJson("GET", `/api/v1/elections/${draft.id}`, stateAdmin);
    expect(detail.status).toBe(404);

    const adminDetail = await authJson("GET", `/api/v1/elections/${draft.id}`, admin);
    expect(adminDetail.status).toBe(200);
  });
});
