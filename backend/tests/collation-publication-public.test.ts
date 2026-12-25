import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import { geoLgas, geoPollingUnits, geoStates, geoWards, users } from "../src/db/schema";
import { createUser } from "../src/modules/auth/service";
import { app } from "../src/index";

const PASSWORD = "Test1234";

const GEO = {
  stateA: "st-col-a",
  lgaA: "lga-col-a",
  wardA: "ward-col-a",
  puA1: "pu-col-a1",
  puA2: "pu-col-a2",
  stateB: "st-col-b",
  lgaB: "lga-col-b",
  wardB: "ward-col-b",
  puB1: "pu-col-b1",
};

async function authJson(method: string, path: string, token: string, body?: unknown) {
  return app.request(
    path,
    {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
    env,
  );
}

async function loginAs(
  roles: Array<"SUPER_ADMIN" | "STATE_ADMIN" | "POLLING_UNIT_OFFICER">,
  patch?: {
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    pollingUnitId?: string;
  },
) {
  const email = `${roles[0]!.toLowerCase()}-${crypto.randomUUID()}@test.local`;
  const userId = await createUser(env.DB, {
    fullName: "Collation Tester",
    email,
    password: PASSWORD,
    roles,
  });
  if (patch) {
    await createDb(env.DB).update(users).set(patch).where(eq(users.id, userId));
  }
  const response = await app.request(
    "/api/v1/auth/login",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD }),
    },
    env,
  );
  const body = await response.json<{ data: { accessToken: string } }>();
  return { token: body.data.accessToken, userId };
}

async function seedCollationGeography() {
  const db = createDb(env.DB);
  const existing = await db.select({ id: geoStates.id }).from(geoStates).where(eq(geoStates.id, GEO.stateA));
  if (existing.length > 0) return;
  const now = new Date().toISOString();
  await db.insert(geoStates).values([
    { id: GEO.stateA, name: "Collation State A", code: "CSA", regionId: "north-east", createdAt: now },
    { id: GEO.stateB, name: "Collation State B", code: "CSB", regionId: "north-west", createdAt: now },
  ]);
  await db.insert(geoLgas).values([
    { id: GEO.lgaA, stateId: GEO.stateA, name: "Collation LGA A", code: "CLA", createdAt: now },
    { id: GEO.lgaB, stateId: GEO.stateB, name: "Collation LGA B", code: "CLB", createdAt: now },
  ]);
  await db.insert(geoWards).values([
    { id: GEO.wardA, lgaId: GEO.lgaA, name: "Collation Ward A", code: "CWA", createdAt: now },
    { id: GEO.wardB, lgaId: GEO.lgaB, name: "Collation Ward B", code: "CWB", createdAt: now },
  ]);
  await db.insert(geoPollingUnits).values([
    { id: GEO.puA1, wardId: GEO.wardA, name: "Unit A1", code: "A1", createdAt: now },
    { id: GEO.puA2, wardId: GEO.wardA, name: "Unit A2", code: "A2", createdAt: now },
    { id: GEO.puB1, wardId: GEO.wardB, name: "Unit B1", code: "B1", createdAt: now },
  ]);
}

async function createParty(token: string, label: string) {
  const suffix = crypto.randomUUID().slice(0, 6);
  const response = await authJson("POST", "/api/v1/parties", token, {
    name: `${label} ${suffix}`,
    acronym: `${label}${suffix}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 12),
    status: "ACTIVE",
  });
  expect(response.status).toBe(201);
  const body = await response.json<{ data: { id: string } }>();
  return body.data.id;
}

async function openElection(
  token: string,
  input: {
    name: string;
    coverageLevel: "state" | "national";
    coverage: Array<{ geoType: "state"; geoId: string }>;
    contestScope: "state" | "national";
    contestCoverage: Array<{ geoType: "state"; geoId: string }>;
    partyIds: string[];
  },
) {
  const created = await authJson("POST", "/api/v1/elections", token, {
    name: input.name,
    electionType: input.coverageLevel === "national" ? "Presidential Election" : "Governorship Election",
    electionDate: "2027-03-11",
    coverageLevel: input.coverageLevel,
    coverage: input.coverage,
    contests: [
      {
        name: "Contest",
        position: "Contest",
        scopeLevel: input.contestScope,
        ...(input.contestCoverage.length > 0 ? { coverage: input.contestCoverage } : {}),
        partyIds: input.partyIds,
      },
    ],
  });
  expect(created.status).toBe(201);
  const createdBody = await created.json<{ data: { id: string; contests: Array<{ id: string }> } }>();
  const opened = await authJson("POST", `/api/v1/elections/${createdBody.data.id}/open`, token);
  expect(opened.status).toBe(200);
  return { electionId: createdBody.data.id, contestId: createdBody.data.contests[0]!.id };
}

function resultBody(
  electionId: string,
  contestId: string,
  partyVotes: Array<{ partyId: string; votes: number }>,
) {
  return {
    electionId,
    contestId,
    idempotencyKey: `col-${crypto.randomUUID()}`,
    voterStatistics: {
      registeredVoters: 20,
      accreditedVoters: 10,
      ballotPapersIssued: 10,
      unusedBallotPapers: 0,
      spoiltBallotPapers: 0,
      rejectedBallots: 0,
    },
    partyVotes,
  };
}

type Summary = {
  partyResults: Array<{ partyId: string; votes: number; percentage: number }>;
  voterStatistics: { totalValidVotes: number; registeredVoters: number };
  coverage: {
    expectedPollingUnits: number;
    submittedPollingUnits: number;
    outstandingPollingUnits: number;
  };
  location: { level: string; stateId: string | null };
};

async function summary(
  token: string,
  electionId: string,
  contestId: string,
  query: Record<string, string>,
) {
  const params = new URLSearchParams({ electionId, contestId, ...query });
  const response = await authJson("GET", `/api/v1/collation/summary?${params}`, token);
  return response;
}

describe("collation, publication, and public results", () => {
  beforeEach(async () => {
    await seedCollationGeography();
  });

  it("totals submitted votes, lists the missing unit, and drops a deleted result", async () => {
    const admin = await loginAs(["SUPER_ADMIN"]);
    const lead = await createParty(admin.token, "Lead");
    const other = await createParty(admin.token, "Other");
    const { electionId, contestId } = await openElection(admin.token, {
      name: `State rollup ${crypto.randomUUID().slice(0, 6)}`,
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.stateA }],
      contestScope: "state",
      contestCoverage: [{ geoType: "state", geoId: GEO.stateA }],
      partyIds: [lead, other],
    });

    const officerA1 = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.stateA,
      lgaId: GEO.lgaA,
      wardId: GEO.wardA,
      pollingUnitId: GEO.puA1,
    });
    const submitted = await authJson(
      "POST",
      "/api/v1/results",
      officerA1.token,
      resultBody(electionId, contestId, [
        { partyId: lead, votes: 8 },
        { partyId: other, votes: 2 },
      ]),
    );
    expect(submitted.status).toBe(201);
    const submission = await submitted.json<{ data: { id: string } }>();

    const stateView = await summary(admin.token, electionId, contestId, {
      level: "state",
      stateId: GEO.stateA,
    });
    expect(stateView.status).toBe(200);
    const stateBody = await stateView.json<{ data: Summary }>();
    expect(stateBody.data.coverage).toMatchObject({
      expectedPollingUnits: 2,
      submittedPollingUnits: 1,
      outstandingPollingUnits: 1,
      coveragePercent: 50,
    });
    expect(stateBody.data.voterStatistics.totalValidVotes).toBe(10);
    expect(stateBody.data.voterStatistics.registeredVoters).toBe(20);
    expect(stateBody.data.partyResults).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ partyId: lead, votes: 8, percentage: 80 }),
        expect.objectContaining({ partyId: other, votes: 2, percentage: 20 }),
      ]),
    );
    expect(stateBody.data).not.toHaveProperty("items");

    const unitView = await summary(admin.token, electionId, contestId, {
      level: "polling_unit",
      pollingUnitId: GEO.puA1,
    });
    const unitBody = await unitView.json<{ data: Summary }>();
    expect(unitBody.data.coverage.expectedPollingUnits).toBe(1);
    expect(unitBody.data.coverage.submittedPollingUnits).toBe(1);
    expect(unitBody.data.voterStatistics.totalValidVotes).toBe(10);

    const otherState = await summary(admin.token, electionId, contestId, {
      level: "state",
      stateId: GEO.stateB,
    });
    const otherStateBody = await otherState.json<{ data: Summary }>();
    expect(otherStateBody.data.voterStatistics.totalValidVotes).toBe(0);
    expect(otherStateBody.data.coverage.submittedPollingUnits).toBe(0);

    const outstanding = await authJson(
      "GET",
      `/api/v1/collation/outstanding?electionId=${electionId}&contestId=${contestId}&stateId=${GEO.stateA}`,
      admin.token,
    );
    expect(outstanding.status).toBe(200);
    const outstandingBody = await outstanding.json<{
      data: { total: number; items: Array<{ id: string }> };
    }>();
    expect(outstandingBody.data.total).toBe(1);
    expect(outstandingBody.data.items.map((item) => item.id)).toEqual([GEO.puA2]);

    const breakdown = await authJson(
      "GET",
      `/api/v1/collation/breakdown?electionId=${electionId}&contestId=${contestId}&parentLevel=ward&wardId=${GEO.wardA}`,
      admin.token,
    );
    expect(breakdown.status).toBe(200);
    const breakdownBody = await breakdown.json<{
      data: {
        items: Array<{ id: string; submittedPollingUnits: number; outstandingPollingUnits: number }>;
      };
    }>();
    const unitA1 = breakdownBody.data.items.find((item) => item.id === GEO.puA1);
    const unitA2 = breakdownBody.data.items.find((item) => item.id === GEO.puA2);
    expect(unitA1).toMatchObject({ submittedPollingUnits: 1, outstandingPollingUnits: 0 });
    expect(unitA2).toMatchObject({ submittedPollingUnits: 0, outstandingPollingUnits: 1 });

    const removed = await authJson(
      "POST",
      `/api/v1/results/${submission.data.id}/delete`,
      admin.token,
      { reason: "Entered against the wrong unit." },
    );
    expect(removed.status).toBe(200);

    const afterDelete = await summary(admin.token, electionId, contestId, {
      level: "state",
      stateId: GEO.stateA,
    });
    const afterBody = await afterDelete.json<{ data: Summary }>();
    expect(afterBody.data.coverage).toMatchObject({
      expectedPollingUnits: 2,
      submittedPollingUnits: 0,
      outstandingPollingUnits: 2,
      coveragePercent: 0,
    });
    expect(afterBody.data.voterStatistics.totalValidVotes).toBe(0);
  });

  it("uses a national count instead of listing every polling unit", async () => {
    const admin = await loginAs(["SUPER_ADMIN"]);
    const lead = await createParty(admin.token, "Nat");
    const other = await createParty(admin.token, "Natb");
    const { electionId, contestId } = await openElection(admin.token, {
      name: `National rollup ${crypto.randomUUID().slice(0, 6)}`,
      coverageLevel: "national",
      coverage: [],
      contestScope: "national",
      contestCoverage: [],
      partyIds: [lead, other],
    });
    const officer = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.stateA,
      lgaId: GEO.lgaA,
      wardId: GEO.wardA,
      pollingUnitId: GEO.puA1,
    });
    const submitted = await authJson(
      "POST",
      "/api/v1/results",
      officer.token,
      resultBody(electionId, contestId, [
        { partyId: lead, votes: 8 },
        { partyId: other, votes: 2 },
      ]),
    );
    expect(submitted.status).toBe(201);

    const directory = await env.DB.prepare("SELECT COUNT(*) AS total FROM geo_polling_units").first<{
      total: number;
    }>();
    const national = await summary(admin.token, electionId, contestId, { level: "national" });
    expect(national.status).toBe(200);
    const nationalBody = await national.json<{ data: Summary }>();
    expect(nationalBody.data.coverage.expectedPollingUnits).toBe(Number(directory?.total ?? 0));
    expect(nationalBody.data.coverage.submittedPollingUnits).toBe(1);
    expect(nationalBody.data.coverage.outstandingPollingUnits).toBe(
      Number(directory?.total ?? 0) - 1,
    );
    expect(nationalBody.data.voterStatistics.totalValidVotes).toBe(10);
    expect(nationalBody.data).not.toHaveProperty("items");

    const stateA = await summary(admin.token, electionId, contestId, {
      level: "state",
      stateId: GEO.stateA,
    });
    const stateABody = await stateA.json<{ data: Summary }>();
    expect(stateABody.data.coverage.expectedPollingUnits).toBe(2);
    expect(stateABody.data.voterStatistics.totalValidVotes).toBe(10);

    const stateB = await summary(admin.token, electionId, contestId, {
      level: "state",
      stateId: GEO.stateB,
    });
    const stateBBody = await stateB.json<{ data: Summary }>();
    expect(stateBBody.data.coverage.expectedPollingUnits).toBe(1);
    expect(stateBBody.data.voterStatistics.totalValidVotes).toBe(0);
  });

  it("keeps a state admin inside their state and blocks a polling officer", async () => {
    const admin = await loginAs(["SUPER_ADMIN"]);
    const lead = await createParty(admin.token, "Gate");
    const other = await createParty(admin.token, "Gateb");
    const { electionId, contestId } = await openElection(admin.token, {
      name: `Access rollup ${crypto.randomUUID().slice(0, 6)}`,
      coverageLevel: "national",
      coverage: [],
      contestScope: "national",
      contestCoverage: [],
      partyIds: [lead, other],
    });
    const officer = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.stateA,
      lgaId: GEO.lgaA,
      wardId: GEO.wardA,
      pollingUnitId: GEO.puA1,
    });
    expect(
      (
        await authJson(
          "POST",
          "/api/v1/results",
          officer.token,
          resultBody(electionId, contestId, [
            { partyId: lead, votes: 8 },
            { partyId: other, votes: 2 },
          ]),
        )
      ).status,
    ).toBe(201);

    const denied = await authJson(
      "GET",
      `/api/v1/collation/summary?electionId=${electionId}&contestId=${contestId}`,
      officer.token,
    );
    expect(denied.status).toBe(403);

    const stateAdmin = await loginAs(["STATE_ADMIN"], { stateId: GEO.stateA });
    const escaped = await summary(stateAdmin.token, electionId, contestId, {
      level: "state",
      stateId: GEO.stateB,
    });
    expect(escaped.status).toBe(403);

    const clamped = await summary(stateAdmin.token, electionId, contestId, { level: "national" });
    expect(clamped.status).toBe(200);
    const clampedBody = await clamped.json<{ data: Summary }>();
    expect(clampedBody.data.location.level).toBe("state");
    expect(clampedBody.data.location.stateId).toBe(GEO.stateA);
    expect(clampedBody.data.coverage.expectedPollingUnits).toBe(2);
    expect(clampedBody.data.voterStatistics.totalValidVotes).toBe(10);
  });

  it("publishes, updates, records history, drills from nation to unit, then withdraws", async () => {
    const admin = await loginAs(["SUPER_ADMIN"]);
    const lead = await createParty(admin.token, "Pub");
    const other = await createParty(admin.token, "Pubb");
    const { electionId, contestId } = await openElection(admin.token, {
      name: `Public drill ${crypto.randomUUID().slice(0, 6)}`,
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.stateA }],
      contestScope: "state",
      contestCoverage: [{ geoType: "state", geoId: GEO.stateA }],
      partyIds: [lead, other],
    });

    const empty = await authJson("POST", "/api/v1/publications", admin.token, {
      electionId,
      contestId,
      includeReportingProgress: true,
    });
    expect(empty.status).toBe(400);
    expect((await empty.json<{ error: { code: string } }>()).error.code).toBe("NOTHING_TO_PUBLISH");

    const hidden = await app.request(
      `/api/v1/public/elections/${electionId}/contests/${contestId}/results`,
      { method: "GET" },
      env,
    );
    expect(hidden.status).toBe(404);

    const officer = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.stateA,
      lgaId: GEO.lgaA,
      wardId: GEO.wardA,
      pollingUnitId: GEO.puA1,
    });
    const submitted = await authJson(
      "POST",
      "/api/v1/results",
      officer.token,
      resultBody(electionId, contestId, [
        { partyId: lead, votes: 8 },
        { partyId: other, votes: 2 },
      ]),
    );
    expect(submitted.status).toBe(201);

    const published = await authJson("POST", "/api/v1/publications", admin.token, {
      electionId,
      contestId,
      includeReportingProgress: true,
      includePublicEvidence: false,
    });
    expect(published.status).toBe(201);
    const publication = await published.json<{ data: { id: string; version: number; status: string } }>();
    expect(publication.data.status).toBe("PUBLISHED");
    expect(publication.data.version).toBe(1);

    const duplicate = await authJson("POST", "/api/v1/publications", admin.token, {
      electionId,
      contestId,
    });
    expect(duplicate.status).toBe(409);

    const updated = await authJson(
      "POST",
      `/api/v1/publications/${publication.data.id}/update`,
      admin.token,
      { reason: "Show declaration evidence.", includePublicEvidence: true },
    );
    expect(updated.status).toBe(200);
    expect((await updated.json<{ data: { version: number; includePublicEvidence: boolean } }>()).data).toMatchObject({
      version: 2,
      includePublicEvidence: true,
    });

    const history = await authJson("GET", `/api/v1/publications/${publication.data.id}`, admin.token);
    expect(history.status).toBe(200);
    const historyBody = await history.json<{
      data: { events: Array<{ action: string; reason: string | null }> };
    }>();
    expect(historyBody.data.events.map((event) => event.action).sort()).toEqual(["PUBLISH", "UPDATE"]);
    expect(historyBody.data.events.find((event) => event.action === "UPDATE")?.reason).toBe(
      "Show declaration evidence.",
    );

    const levels: Array<[string, number]> = [
      ["", 10],
      [`?level=region&regionId=north-east`, 10],
      [`?level=state&stateId=${GEO.stateA}`, 10],
      [`?level=lga&lgaId=${GEO.lgaA}`, 10],
      [`?level=ward&wardId=${GEO.wardA}`, 10],
      [`?level=polling_unit&pollingUnitId=${GEO.puA1}`, 10],
    ];
    for (const [query, votes] of levels) {
      const response = await app.request(
        `/api/v1/public/elections/${electionId}/contests/${contestId}/results${query}`,
        { method: "GET" },
        env,
      );
      expect(response.status).toBe(200);
      const body = await response.json<{
        data: {
          voterStatistics: { totalValidVotes: number };
          partyResults: Array<{ partyId: string; votes: number }>;
          pollingUnitResult: { pollingUnitCode: string } | null;
        };
      }>();
      expect(body.data.voterStatistics.totalValidVotes).toBe(votes);
      expect(body.data.partyResults).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ partyId: lead, votes: 8 }),
          expect.objectContaining({ partyId: other, votes: 2 }),
        ]),
      );
      if (query.includes("polling_unit")) {
        expect(body.data.pollingUnitResult?.pollingUnitCode).toBe("A1");
      }
    }

    const missingUnit = await app.request(
      `/api/v1/public/elections/${electionId}/contests/${contestId}/results?level=polling_unit&pollingUnitId=${GEO.puA2}`,
      { method: "GET" },
      env,
    );
    expect(missingUnit.status).toBe(404);

    const otherState = await app.request(
      `/api/v1/public/elections/${electionId}/contests/${contestId}/results?level=state&stateId=${GEO.stateB}`,
      { method: "GET" },
      env,
    );
    expect(otherState.status).toBe(200);
    expect(
      (await otherState.json<{ data: { voterStatistics: { totalValidVotes: number } } }>()).data
        .voterStatistics.totalValidVotes,
    ).toBe(0);

    const national = await app.request(
      `/api/v1/public/elections/${electionId}/contests/${contestId}/results`,
      { method: "GET" },
      env,
    );
    const nationalBody = await national.json<{
      data: {
        children: Array<{
          id: string;
          level: string;
          publishedPollingUnits: number;
          expectedPollingUnits: number;
        }>;
      };
    }>();
    const northEast = nationalBody.data.children.find((child) => child.id === "north-east");
    expect(northEast?.level).toBe("region");
    expect(northEast?.publishedPollingUnits).toBeGreaterThanOrEqual(1);
    expect(northEast?.expectedPollingUnits).toBe(2);
    expect(nationalBody.data.children.find((child) => child.id === "north-west")).toBeUndefined();

    const withdrawn = await authJson(
      "POST",
      `/api/v1/publications/${publication.data.id}/withdraw`,
      admin.token,
      { reason: "Hold the result for review." },
    );
    expect(withdrawn.status).toBe(200);
    expect((await withdrawn.json<{ data: { status: string } }>()).data.status).toBe("WITHDRAWN");

    const after = await authJson("GET", `/api/v1/publications/${publication.data.id}`, admin.token);
    const afterBody = await after.json<{ data: { events: Array<{ action: string }> } }>();
    expect(afterBody.data.events.map((event) => event.action).sort()).toEqual([
      "PUBLISH",
      "UPDATE",
      "WITHDRAW",
    ]);

    const gone = await app.request(
      `/api/v1/public/elections/${electionId}/contests/${contestId}/results`,
      { method: "GET" },
      env,
    );
    expect(gone.status).toBe(404);

    const updateAfterWithdraw = await authJson(
      "POST",
      `/api/v1/publications/${publication.data.id}/update`,
      admin.token,
      { reason: "Try to edit a withdrawn result." },
    );
    expect(updateAfterWithdraw.status).toBe(400);
    expect((await updateAfterWithdraw.json<{ error: { code: string } }>()).error.code).toBe(
      "NOT_PUBLISHED",
    );
  });
});
