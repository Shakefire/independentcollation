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
  katagum: "lga-05-12",
  madara: "ward-05-12-04",
  madaraPu: "pu-05-12-04-001",
} as const;

async function seedSampleGeography() {
  const db = createDb(env.DB);
  const now = new Date().toISOString();
  const existing = await db.select({ id: geoStates.id }).from(geoStates).limit(1);
  if (existing.length > 0) return;
  await db.insert(geoStates).values([
    { id: GEO.bauchi, name: "Bauchi", code: "05", regionId: "north-east", createdAt: now },
  ]);
  await db.insert(geoLgas).values([
    { id: GEO.katagum, stateId: GEO.bauchi, name: "Katagum", code: "12", createdAt: now },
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

async function loginAs(roles: Array<"SUPER_ADMIN" | "POLLING_UNIT_OFFICER">) {
  const email = `${roles[0]!.toLowerCase()}-${crypto.randomUUID()}@example.com`;
  const userId = await createUser(env.DB, {
    fullName: "Test User",
    email,
    password,
    roles,
  });
  if (roles.includes("POLLING_UNIT_OFFICER")) {
    await createDb(env.DB)
      .update(users)
      .set({
        stateId: GEO.bauchi,
        lgaId: GEO.katagum,
        wardId: GEO.madara,
        pollingUnitId: GEO.madaraPu,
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
  const body = await response.json<{ data: { accessToken: string } }>();
  return { token: body.data.accessToken };
}

async function authJson(method: string, path: string, token: string, body?: unknown) {
  return app.request(
    path,
    {
      method,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

describe("publication and public results", () => {
  beforeEach(async () => {
    await seedSampleGeography();
  });

  it("keeps unpublished results private and exposes them only after publication", async () => {
    const admin = await loginAs(["SUPER_ADMIN"]);
    const puo = await loginAs(["POLLING_UNIT_OFFICER"]);

    const partyRes = await authJson("POST", "/api/v1/parties", admin.token, {
      name: "Public Party Alpha",
      acronym: `PPA${crypto.randomUUID().slice(0, 4)}`,
      status: "ACTIVE",
    });
    expect(partyRes.status).toBe(201);
    const party = await partyRes.json<{ data: { id: string } }>();

    const electionRes = await authJson("POST", "/api/v1/elections", admin.token, {
      name: `Public Test Election ${crypto.randomUUID().slice(0, 8)}`,
      electionType: "Governorship Election",
      electionDate: "2027-03-01",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.bauchi }],
      contests: [
        {
          name: "Governor",
          position: "Governor",
          scopeLevel: "state",
          partyIds: [party.data.id],
          coverage: [{ geoType: "state", geoId: GEO.bauchi }],
        },
      ],
    });
    expect(electionRes.status).toBe(201);
    const election = await electionRes.json<{
      data: { id: string; contests: Array<{ id: string }> };
    }>();
    const contestId = election.data.contests[0]!.id;

    await authJson("POST", `/api/v1/elections/${election.data.id}/open`, admin.token);

    const submitRes = await authJson("POST", "/api/v1/results", puo.token, {
      electionId: election.data.id,
      contestId,
      idempotencyKey: `pub-${crypto.randomUUID()}`,
      voterStatistics: {
        registeredVoters: 100,
        accreditedVoters: 80,
        ballotPapersIssued: 80,
        unusedBallotPapers: 5,
        spoiltBallotPapers: 1,
        rejectedBallots: 2,
      },
      partyVotes: [{ partyId: party.data.id, votes: 72 }],
    });
    expect(submitRes.status).toBe(201);

    const before = await app.request(`/api/v1/public/elections/${election.data.id}`, {}, env);
    expect(before.status).toBe(404);

    const publishRes = await authJson("POST", "/api/v1/publications", admin.token, {
      electionId: election.data.id,
      contestId,
      includeReportingProgress: true,
      includePublicEvidence: false,
    });
    expect(publishRes.status).toBe(201);
    const publication = await publishRes.json<{ data: { id: string } }>();

    const listed = await app.request("/api/v1/public/elections", {}, env);
    expect(listed.status).toBe(200);
    const listedBody = await listed.json<{ data: { items: Array<{ id: string }> } }>();
    expect(listedBody.data.items.some((item) => item.id === election.data.id)).toBe(true);

    const aggregate = await app.request(
      `/api/v1/public/elections/${election.data.id}/contests/${contestId}/results?level=polling_unit&pollingUnitId=${GEO.madaraPu}`,
      {},
      env,
    );
    expect(aggregate.status).toBe(200);
    const aggregateBody = await aggregate.json<{
      data: { partyResults: Array<{ votes: number }>; voterStatistics: { totalValidVotes: number } };
    }>();
    expect(aggregateBody.data.partyResults[0]?.votes).toBe(72);
    expect(aggregateBody.data.voterStatistics.totalValidVotes).toBe(72);

    const withdraw = await authJson(
      "POST",
      `/api/v1/publications/${publication.data.id}/withdraw`,
      admin.token,
      { reason: "Withdraw for publication privacy test." },
    );
    expect(withdraw.status).toBe(200);

    const after = await app.request(`/api/v1/public/elections/${election.data.id}`, {}, env);
    expect(after.status).toBe(404);
  });
});
