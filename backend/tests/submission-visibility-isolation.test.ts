import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import {
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  users,
} from "../src/db/schema";
import { app } from "../src/index";
import { createUser } from "../src/modules/auth/service";

const password = "Correct-horse-battery1";

const GEO = {
  bauchi: "st-05",
  lagos: "st-24",
  katagum: "lga-05-12",
  miscLga: "lga-05-99",
  ikeja: "lga-24-01",
  madara: "ward-05-12-04",
  otherWard: "ward-05-12-99",
  foreignWard: "ward-05-99-01",
  madaraPu: "pu-05-12-04-001",
  madaraPu2: "pu-05-12-04-002",
  otherWardPu: "pu-05-12-99-001",
  foreignWardPu: "pu-05-99-01-001",
  ikejaWard: "ward-24-01-01",
  ikejaPu: "pu-24-01-01-001",
} as const;

type Role =
  | "SUPER_ADMIN"
  | "STATE_ADMIN"
  | "LGA_ADMIN"
  | "WARD_SUPERVISOR"
  | "POLLING_UNIT_OFFICER";

async function seedGeography() {
  const db = createDb(env.DB);
  const now = new Date().toISOString();
  const existing = await db.select({ id: geoStates.id }).from(geoStates).limit(1);
  if (existing.length === 0) {
    await db.insert(geoStates).values([
      { id: GEO.bauchi, name: "Bauchi", code: "05", regionId: "north-east", createdAt: now },
      { id: GEO.lagos, name: "Lagos", code: "24", regionId: "south-west", createdAt: now },
    ]);
    await db.insert(geoLgas).values([
      { id: GEO.katagum, stateId: GEO.bauchi, name: "Katagum", code: "12", createdAt: now },
      { id: GEO.miscLga, stateId: GEO.bauchi, name: "Misau", code: "99", createdAt: now },
      { id: GEO.ikeja, stateId: GEO.lagos, name: "Ikeja", code: "01", createdAt: now },
    ]);
    await db.insert(geoWards).values([
      { id: GEO.madara, lgaId: GEO.katagum, name: "Madara", code: "04", createdAt: now },
      { id: GEO.otherWard, lgaId: GEO.katagum, name: "Other Ward", code: "99", createdAt: now },
      { id: GEO.foreignWard, lgaId: GEO.miscLga, name: "Foreign Ward", code: "01", createdAt: now },
      { id: GEO.ikejaWard, lgaId: GEO.ikeja, name: "Ikeja Ward", code: "01", createdAt: now },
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

  async function ensurePu(id: string, wardId: string, name: string, code: string) {
    const found = await db
      .select({ id: geoPollingUnits.id })
      .from(geoPollingUnits)
      .where(eq(geoPollingUnits.id, id))
      .limit(1);
    if (found.length === 0) {
      await db.insert(geoPollingUnits).values({
        id,
        wardId,
        name,
        code,
        createdAt: now,
      });
    }
  }

  async function ensureWard(id: string, lgaId: string, name: string, code: string) {
    const found = await db
      .select({ id: geoWards.id })
      .from(geoWards)
      .where(eq(geoWards.id, id))
      .limit(1);
    if (found.length === 0) {
      await db.insert(geoWards).values({ id, lgaId, name, code, createdAt: now });
    }
  }

  async function ensureLga(id: string, stateId: string, name: string, code: string) {
    const found = await db
      .select({ id: geoLgas.id })
      .from(geoLgas)
      .where(eq(geoLgas.id, id))
      .limit(1);
    if (found.length === 0) {
      await db.insert(geoLgas).values({ id, stateId, name, code, createdAt: now });
    }
  }

  await ensureLga(GEO.miscLga, GEO.bauchi, "Misau", "99");
  await ensureWard(GEO.otherWard, GEO.katagum, "Other Ward", "99");
  await ensureWard(GEO.foreignWard, GEO.miscLga, "Foreign Ward", "01");
  await ensureWard(GEO.ikejaWard, GEO.ikeja, "Ikeja Ward", "01");
  await ensurePu(GEO.madaraPu2, GEO.madara, "Madara Primary School", "002");
  await ensurePu(GEO.otherWardPu, GEO.otherWard, "Other Ward PU", "001");
  await ensurePu(GEO.foreignWardPu, GEO.foreignWard, "Foreign Ward PU", "001");
  await ensurePu(GEO.ikejaPu, GEO.ikejaWard, "Ikeja PU", "001");
}

async function loginAs(
  roles: Role[],
  jurisdiction?: {
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    pollingUnitId?: string;
  },
  fullName = "Shared Display Name",
) {
  const email = `${roles[0]!.toLowerCase()}-${crypto.randomUUID()}@example.com`;
  const userId = await createUser(env.DB, {
    fullName,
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
        pollingUnitId: jurisdiction.pollingUnitId ?? null,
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

async function createParty(adminToken: string, label: string) {
  const suffix = crypto.randomUUID().slice(0, 6);
  const response = await authJson("POST", "/api/v1/parties", adminToken, {
    name: `${label} Party ${suffix}`,
    acronym: `${label.slice(0, 2).toUpperCase()}${suffix}`,
  });
  expect(response.status).toBe(201);
  const body = await response.json<{ data: { id: string } }>();
  return body.data.id;
}

async function createOpenElection(adminToken: string, partyIds: string[]) {
  const created = await authJson("POST", "/api/v1/elections", adminToken, {
    name: `Visibility Election ${crypto.randomUUID().slice(0, 6)}`,
    electionType: "Presidential Election",
    electionDate: "2027-02-25",
    coverageLevel: "national",
    contests: [
      {
        name: "President",
        position: "President",
        scopeLevel: "national",
        partyIds,
      },
    ],
  });
  expect(created.status).toBe(201);
  const body = await created.json<{
    data: { id: string; contests: Array<{ id: string }> };
  }>();
  const opened = await authJson("POST", `/api/v1/elections/${body.data.id}/open`, adminToken);
  expect(opened.status).toBe(200);
  return { electionId: body.data.id, contestId: body.data.contests[0]!.id };
}

function validPayload(
  electionId: string,
  contestId: string,
  partyId: string,
  idempotencyKey: string,
) {
  return {
    electionId,
    contestId,
    idempotencyKey,
    voterStatistics: {
      registeredVoters: 500,
      accreditedVoters: 400,
      ballotPapersIssued: 390,
      unusedBallotPapers: 10,
      spoiltBallotPapers: 5,
      rejectedBallots: 5,
    },
    partyVotes: [{ partyId, votes: 370 }],
  };
}

async function submitAs(token: string, electionId: string, contestId: string, partyId: string) {
  const response = await authJson(
    "POST",
    "/api/v1/results",
    token,
    validPayload(electionId, contestId, partyId, `idem-${crypto.randomUUID()}`),
  );
  expect(response.status).toBe(201);
  const body = await response.json<{
    data: { id: string; submittedByUserId: string; pollingUnitId: string };
  }>();
  return body.data;
}

describe("submission visibility isolation across roles", () => {
  beforeEach(async () => {
    await seedGeography();
  });

  it("blocks PUOs from seeing each other's submissions at list and detail", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createParty(admin, "Vis");
    const { electionId, contestId } = await createOpenElection(admin, [partyId]);

    const puoA = await loginAs(
      ["POLLING_UNIT_OFFICER"],
      {
        stateId: GEO.bauchi,
        lgaId: GEO.katagum,
        wardId: GEO.madara,
        pollingUnitId: GEO.madaraPu,
      },
      "Aisha Bello",
    );
    const puoB = await loginAs(
      ["POLLING_UNIT_OFFICER"],
      {
        stateId: GEO.bauchi,
        lgaId: GEO.katagum,
        wardId: GEO.madara,
        pollingUnitId: GEO.madaraPu2,
      },
      "Aisha Bello",
    );

    const submissionA = await submitAs(puoA.token, electionId, contestId, partyId);

    const mineB = await authJson("GET", "/api/v1/results/my-submissions", puoB.token);
    expect(mineB.status).toBe(200);
    const mineBody = await mineB.json<{ data: { items: Array<{ id: string }> } }>();
    expect(mineBody.data.items.find((item) => item.id === submissionA.id)).toBeUndefined();

    const detailB = await authJson("GET", `/api/v1/results/${submissionA.id}`, puoB.token);
    expect(detailB.status).toBe(403);

    const adminAsPuo = await authJson("GET", "/api/v1/results/admin", puoB.token);
    expect(adminAsPuo.status).toBe(403);

    const mineA = await authJson("GET", "/api/v1/results/my-submissions", puoA.token);
    expect(mineA.status).toBe(200);
    const mineABody = await mineA.json<{ data: { items: Array<{ id: string }> } }>();
    expect(mineABody.data.items.some((item) => item.id === submissionA.id)).toBe(true);
  });

  it("clamps ward / LGA / state admins and allows only in-jurisdiction visibility", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createParty(admin, "Adm");
    const { electionId, contestId } = await createOpenElection(admin, [partyId]);

    const puoMadara = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    const puoOtherWard = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.otherWard,
      pollingUnitId: GEO.otherWardPu,
    });
    const puoOtherLga = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.miscLga,
      wardId: GEO.foreignWard,
      pollingUnitId: GEO.foreignWardPu,
    });
    const puoOtherState = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.lagos,
      lgaId: GEO.ikeja,
      wardId: GEO.ikejaWard,
      pollingUnitId: GEO.ikejaPu,
    });

    const subMadara = await submitAs(puoMadara.token, electionId, contestId, partyId);
    const subOtherWard = await submitAs(puoOtherWard.token, electionId, contestId, partyId);
    const subOtherLga = await submitAs(puoOtherLga.token, electionId, contestId, partyId);
    const subOtherState = await submitAs(puoOtherState.token, electionId, contestId, partyId);

    const ward = await loginAs(["WARD_SUPERVISOR"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
    });
    const lga = await loginAs(["LGA_ADMIN"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
    });
    const state = await loginAs(["STATE_ADMIN"], {
      stateId: GEO.bauchi,
    });
    const foreignWard = await loginAs(["WARD_SUPERVISOR"], {
      stateId: GEO.bauchi,
      lgaId: GEO.miscLga,
      wardId: GEO.foreignWard,
    });

    // Ward supervisor: only Madara ward
    const wardList = await authJson("GET", "/api/v1/results/admin", ward.token);
    expect(wardList.status).toBe(200);
    const wardItems = (
      await wardList.json<{ data: { items: Array<{ id: string }> } }>()
    ).data.items.map((item) => item.id);
    expect(wardItems).toContain(subMadara.id);
    expect(wardItems).not.toContain(subOtherWard.id);
    expect(wardItems).not.toContain(subOtherLga.id);
    expect(wardItems).not.toContain(subOtherState.id);
    expect((await authJson("GET", `/api/v1/results/${subMadara.id}`, ward.token)).status).toBe(200);
    expect((await authJson("GET", `/api/v1/results/${subOtherWard.id}`, ward.token)).status).toBe(
      403,
    );
    expect(
      (await authJson("GET", `/api/v1/results/admin?wardId=${GEO.otherWard}`, ward.token)).status,
    ).toBe(403);

    // LGA admin: Katagum only (Madara + other ward), not other LGA/state
    const lgaList = await authJson("GET", "/api/v1/results/admin", lga.token);
    expect(lgaList.status).toBe(200);
    const lgaItems = (
      await lgaList.json<{ data: { items: Array<{ id: string }> } }>()
    ).data.items.map((item) => item.id);
    expect(lgaItems).toContain(subMadara.id);
    expect(lgaItems).toContain(subOtherWard.id);
    expect(lgaItems).not.toContain(subOtherLga.id);
    expect(lgaItems).not.toContain(subOtherState.id);
    expect((await authJson("GET", `/api/v1/results/${subOtherLga.id}`, lga.token)).status).toBe(
      403,
    );
    expect(
      (await authJson("GET", `/api/v1/results/admin?lgaId=${GEO.miscLga}`, lga.token)).status,
    ).toBe(403);

    // State admin: Bauchi only
    const stateList = await authJson("GET", "/api/v1/results/admin", state.token);
    expect(stateList.status).toBe(200);
    const stateItems = (
      await stateList.json<{ data: { items: Array<{ id: string }> } }>()
    ).data.items.map((item) => item.id);
    expect(stateItems).toContain(subMadara.id);
    expect(stateItems).toContain(subOtherWard.id);
    expect(stateItems).toContain(subOtherLga.id);
    expect(stateItems).not.toContain(subOtherState.id);
    expect((await authJson("GET", `/api/v1/results/${subOtherState.id}`, state.token)).status).toBe(
      403,
    );
    expect(
      (await authJson("GET", `/api/v1/results/admin?stateId=${GEO.lagos}`, state.token)).status,
    ).toBe(403);

    // Foreign ward supervisor cannot see Madara
    const foreignList = await authJson("GET", "/api/v1/results/admin", foreignWard.token);
    expect(foreignList.status).toBe(200);
    const foreignItems = (
      await foreignList.json<{ data: { items: Array<{ id: string }> } }>()
    ).data.items.map((item) => item.id);
    expect(foreignItems).toContain(subOtherLga.id);
    expect(foreignItems).not.toContain(subMadara.id);
    expect((await authJson("GET", `/api/v1/results/${subMadara.id}`, foreignWard.token)).status).toBe(
      403,
    );

    // Super Admin can see all
    const superList = await authJson("GET", "/api/v1/results/admin", admin);
    expect(superList.status).toBe(200);
    const superItems = (
      await superList.json<{ data: { items: Array<{ id: string }> } }>()
    ).data.items.map((item) => item.id);
    expect(superItems).toEqual(
      expect.arrayContaining([
        subMadara.id,
        subOtherWard.id,
        subOtherLga.id,
        subOtherState.id,
      ]),
    );
  });

  it("does not let peer admins at the same level escape into each other's jurisdiction", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createParty(admin, "Peer");
    const { electionId, contestId } = await createOpenElection(admin, [partyId]);

    const puoA = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    const puoB = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.otherWard,
      pollingUnitId: GEO.otherWardPu,
    });
    const subA = await submitAs(puoA.token, electionId, contestId, partyId);
    const subB = await submitAs(puoB.token, electionId, contestId, partyId);

    const wardA = await loginAs(
      ["WARD_SUPERVISOR"],
      { stateId: GEO.bauchi, lgaId: GEO.katagum, wardId: GEO.madara },
      "Ward Peer",
    );
    const wardB = await loginAs(
      ["WARD_SUPERVISOR"],
      { stateId: GEO.bauchi, lgaId: GEO.katagum, wardId: GEO.otherWard },
      "Ward Peer",
    );

    expect((await authJson("GET", `/api/v1/results/${subA.id}`, wardA.token)).status).toBe(200);
    expect((await authJson("GET", `/api/v1/results/${subB.id}`, wardA.token)).status).toBe(403);
    expect((await authJson("GET", `/api/v1/results/${subB.id}`, wardB.token)).status).toBe(200);
    expect((await authJson("GET", `/api/v1/results/${subA.id}`, wardB.token)).status).toBe(403);

    const lgaKatagum = await loginAs(
      ["LGA_ADMIN"],
      { stateId: GEO.bauchi, lgaId: GEO.katagum },
      "LGA Peer",
    );
    const lgaMisau = await loginAs(
      ["LGA_ADMIN"],
      { stateId: GEO.bauchi, lgaId: GEO.miscLga },
      "LGA Peer",
    );
    expect((await authJson("GET", `/api/v1/results/${subA.id}`, lgaKatagum.token)).status).toBe(200);
    expect((await authJson("GET", `/api/v1/results/${subA.id}`, lgaMisau.token)).status).toBe(403);

    const stateBauchi = await loginAs(["STATE_ADMIN"], { stateId: GEO.bauchi }, "State Peer");
    const stateLagos = await loginAs(["STATE_ADMIN"], { stateId: GEO.lagos }, "State Peer");
    expect((await authJson("GET", `/api/v1/results/${subA.id}`, stateBauchi.token)).status).toBe(
      200,
    );
    expect((await authJson("GET", `/api/v1/results/${subA.id}`, stateLagos.token)).status).toBe(403);
  });
});
