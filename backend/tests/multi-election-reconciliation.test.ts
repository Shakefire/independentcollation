import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { clearCoalesceState } from "../src/shared/coalesce";
import { createUser } from "../src/modules/auth/service";

const app = createApp();
const PASSWORD = "Pass1234";

async function req(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
  envOverrides?: Partial<Env>,
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  return app.request(
    path,
    {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    envOverrides ? { ...env, ...envOverrides } : env,
  );
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe("multi-election contest coverage, reconciliation, isolation, and cache invalidation", () => {
  const GEO = {
    stA: "me-st-a",
    stB: "me-st-b",
    lgaA1: "me-lga-a1",
    lgaA2: "me-lga-a2",
    lgaB1: "me-lga-b1",
    wA1: "me-w-a1",
    wA2: "me-w-a2",
    wB1: "me-w-b1",
    puA1_1: "me-pu-a1-1",
    puA1_2: "me-pu-a1-2",
    puA2_1: "me-pu-a2-1",
    puB1_1: "me-pu-b1-1",
    puB1_2: "me-pu-b1-2",
  };

  let adminToken = "";
  let partyA = "";
  let partyB = "";
  let puA1_1Token = "";
  let puA1_2Token = "";
  let puB1_1Token = "";

  async function login(email: string, password: string) {
    const r = await req("POST", "/api/v1/auth/login", undefined, { email, password });
    expect(r.status).toBe(200);
    const b = await json<{ data: { accessToken: string; user: { id: string } } }>(r);
    return b.data;
  }

  async function createOfficer(fullName: string, pollingUnitId: string) {
    const email = `me-${pollingUnitId}-${crypto.randomUUID().slice(0, 6)}@test.local`;
    const r = await req("POST", "/api/v1/users", adminToken, {
      fullName,
      email,
      role: "POLLING_UNIT_OFFICER",
      pollingUnitId,
    });
    expect(r.status).toBe(201);
    const created = await json<{
      data: { user: { id: string; loginId: string }; temporaryPassword: string };
    }>(r);
    const first = await login(created.data.user.loginId, created.data.temporaryPassword);
    const changed = await req("POST", "/api/v1/auth/change-password", first.accessToken, {
      currentPassword: created.data.temporaryPassword,
      newPassword: PASSWORD,
    });
    expect(changed.status).toBe(200);
    const next = await login(created.data.user.loginId, PASSWORD);
    return { token: next.accessToken, userId: created.data.user.id, loginId: created.data.user.loginId };
  }

  beforeAll(async () => {
    const now = new Date().toISOString();
    const run = (sql: string, binds: unknown[]) => env.DB.prepare(sql).bind(...binds).run();

    await run(
      "INSERT OR IGNORE INTO geo_states (id, name, code, region_id, created_at) VALUES (?, ?, ?, ?, ?)",
      [GEO.stA, "ME State Alpha", "MEA", "north-east", now],
    );
    await run(
      "INSERT OR IGNORE INTO geo_states (id, name, code, region_id, created_at) VALUES (?, ?, ?, ?, ?)",
      [GEO.stB, "ME State Beta", "MEB", "south-west", now],
    );
    for (const [id, st, name, code] of [
      [GEO.lgaA1, GEO.stA, "ME LGA A1", "LA1"],
      [GEO.lgaA2, GEO.stA, "ME LGA A2", "LA2"],
      [GEO.lgaB1, GEO.stB, "ME LGA B1", "LB1"],
    ]) {
      await run(
        "INSERT OR IGNORE INTO geo_lgas (id, state_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
        [id, st, name, code, now],
      );
    }
    for (const [id, lga, name, code] of [
      [GEO.wA1, GEO.lgaA1, "ME Ward A1", "WA1"],
      [GEO.wA2, GEO.lgaA2, "ME Ward A2", "WA2"],
      [GEO.wB1, GEO.lgaB1, "ME Ward B1", "WB1"],
    ]) {
      await run(
        "INSERT OR IGNORE INTO geo_wards (id, lga_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
        [id, lga, name, code, now],
      );
    }
    for (const [id, w, name, code] of [
      [GEO.puA1_1, GEO.wA1, "ME PU A1-1", "001"],
      [GEO.puA1_2, GEO.wA1, "ME PU A1-2", "002"],
      [GEO.puA2_1, GEO.wA2, "ME PU A2-1", "001"],
      [GEO.puB1_1, GEO.wB1, "ME PU B1-1", "001"],
      [GEO.puB1_2, GEO.wB1, "ME PU B1-2", "002"],
    ]) {
      await run(
        "INSERT OR IGNORE INTO geo_polling_units (id, ward_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
        [id, w, name, code, now],
      );
    }

    const email = `me-admin-${crypto.randomUUID().slice(0, 6)}@test.local`;
    await createUser(env.DB, {
      fullName: "ME Super Admin",
      email,
      password: PASSWORD,
      roles: ["SUPER_ADMIN"],
    });
    adminToken = (await login(email, PASSWORD)).accessToken;

    const p1 = await req("POST", "/api/v1/parties", adminToken, {
      name: `ME Party One ${crypto.randomUUID().slice(0, 6)}`,
      acronym: `MP1${crypto.randomUUID().slice(0, 4)}`.toUpperCase(),
      status: "ACTIVE",
    });
    const p2 = await req("POST", "/api/v1/parties", adminToken, {
      name: `ME Party Two ${crypto.randomUUID().slice(0, 6)}`,
      acronym: `MP2${crypto.randomUUID().slice(0, 4)}`.toUpperCase(),
      status: "ACTIVE",
    });
    partyA = (await json<{ data: { id: string } }>(p1)).data.id;
    partyB = (await json<{ data: { id: string } }>(p2)).data.id;

    // Two distinct officers with identical full names remain isolated
    puA1_1Token = (await createOfficer("Identical Name Officer", GEO.puA1_1)).token;
    puA1_2Token = (await createOfficer("Identical Name Officer", GEO.puA1_2)).token;
    puB1_1Token = (await createOfficer("Beta Officer", GEO.puB1_1)).token;
  }, 30_000);

  it("narrows expected PUs and public children to contest_coverage_items for Senate and HoR contests", async () => {
    const created = await req("POST", "/api/v1/elections", adminToken, {
      name: "SIM TEST National Assembly Contests",
      electionType: "National Assembly Election",
      electionDate: "2026-12-26",
      coverageLevel: "national",
      contests: [
        {
          name: "Senate Alpha",
          position: "Senator",
          constituency: "Alpha North Senatorial",
          scopeLevel: "constituency_label",
          partyIds: [partyA, partyB],
          coverage: [{ geoType: "state", geoId: GEO.stA }],
        },
        {
          name: "HoR LGA A1",
          position: "House of Representatives",
          constituency: "A1 Federal Constituency",
          scopeLevel: "constituency_label",
          partyIds: [partyA, partyB],
          coverage: [{ geoType: "lga", geoId: GEO.lgaA1 }],
        },
      ],
    });
    expect(created.status).toBe(201);
    const election = (
      await json<{ data: { id: string; contests: Array<{ id: string; name: string }> } }>(created)
    ).data;
    const senate = election.contests.find((c) => c.name === "Senate Alpha")!;
    const hor = election.contests.find((c) => c.name === "HoR LGA A1")!;

    expect((await req("POST", `/api/v1/elections/${election.id}/open`, adminToken, {})).status).toBe(
      200,
    );

    // Beta officer cannot submit for Alpha Senate contest
    const outOfScope = await req("POST", "/api/v1/results", puB1_1Token, {
      electionId: election.id,
      contestId: senate.id,
      idempotencyKey: `oos-${crypto.randomUUID()}`,
      voterStatistics: {
        registeredVoters: 100,
        accreditedVoters: 50,
        ballotPapersIssued: 50,
        unusedBallotPapers: 0,
        spoiltBallotPapers: 0,
        rejectedBallots: 0,
      },
      partyVotes: [
        { partyId: partyA, votes: 30 },
        { partyId: partyB, votes: 20 },
      ],
    });
    expect(outOfScope.status).toBe(403);

    // PU A1-1 submits for both Senate (state A = 3 PUs) and HoR (LGA A1 = 2 PUs)
    const sub1 = await req("POST", "/api/v1/results", puA1_1Token, {
      electionId: election.id,
      contestId: senate.id,
      idempotencyKey: `sen-${crypto.randomUUID()}`,
      voterStatistics: {
        registeredVoters: 100,
        accreditedVoters: 60,
        ballotPapersIssued: 60,
        unusedBallotPapers: 0,
        spoiltBallotPapers: 0,
        rejectedBallots: 2,
      },
      partyVotes: [
        { partyId: partyA, votes: 40 },
        { partyId: partyB, votes: 18 },
      ],
    });
    expect(sub1.status).toBe(201);

    const sub2 = await req("POST", "/api/v1/results", puA1_1Token, {
      electionId: election.id,
      contestId: hor.id,
      idempotencyKey: `hor-${crypto.randomUUID()}`,
      voterStatistics: {
        registeredVoters: 100,
        accreditedVoters: 50,
        ballotPapersIssued: 50,
        unusedBallotPapers: 0,
        spoiltBallotPapers: 0,
        rejectedBallots: 0,
      },
      partyVotes: [
        { partyId: partyA, votes: 50 },
        { partyId: partyB, votes: 0 },
      ],
    });
    expect(sub2.status).toBe(201);

    // Collation summary reflects exact contest coverage (3 PUs for Senate Alpha, 2 PUs for HoR A1)
    const senSum = await json<{
      data: { coverage: { expectedPollingUnits: number; submittedPollingUnits: number; outstandingPollingUnits: number } };
    }>(
      await req(
        "GET",
        `/api/v1/collation/summary?electionId=${election.id}&contestId=${senate.id}&level=national`,
        adminToken,
      ),
    );
    expect(senSum.data.coverage.expectedPollingUnits).toBe(3);
    expect(senSum.data.coverage.submittedPollingUnits).toBe(1);
    expect(senSum.data.coverage.outstandingPollingUnits).toBe(2);

    const horSum = await json<{
      data: { coverage: { expectedPollingUnits: number; submittedPollingUnits: number; outstandingPollingUnits: number } };
    }>(
      await req(
        "GET",
        `/api/v1/collation/summary?electionId=${election.id}&contestId=${hor.id}&level=national`,
        adminToken,
      ),
    );
    expect(horSum.data.coverage.expectedPollingUnits).toBe(2);
    expect(horSum.data.coverage.submittedPollingUnits).toBe(1);
    expect(horSum.data.coverage.outstandingPollingUnits).toBe(1);

    // Collation breakdown for State Alpha on HoR LGA A1 only shows LGA A1 (not LGA A2)
    const horBreak = await json<{ data: { items: Array<{ id: string; expectedPollingUnits: number }> } }>(
      await req(
        "GET",
        `/api/v1/collation/breakdown?electionId=${election.id}&contestId=${hor.id}&parentLevel=state&stateId=${GEO.stA}`,
        adminToken,
      ),
    );
    expect(horBreak.data.items).toHaveLength(1);
    expect(horBreak.data.items[0]?.id).toBe(GEO.lgaA1);
    expect(horBreak.data.items[0]?.expectedPollingUnits).toBe(2);

    // Publish HoR and verify public endpoint cache invalidates immediately when a second PU submits
    const pub = await req("POST", "/api/v1/publications", adminToken, {
      electionId: election.id,
      contestId: hor.id,
      includeReportingProgress: true,
      includePublicEvidence: false,
    });
    expect(pub.status).toBe(201);

    clearCoalesceState();
    const prodEnv = { ENVIRONMENT: "production" } as Partial<Env>;

    const firstRead = await json<{
      data: {
        coverage: { expectedPollingUnits: number; publishedPollingUnits: number };
        voterStatistics: { totalValidVotes: number };
        children: Array<{ id: string; expectedPollingUnits: number }>;
      };
    }>(
      await req(
        "GET",
        `/api/v1/public/elections/${election.id}/contests/${hor.id}/results?level=national`,
        undefined,
        undefined,
        prodEnv,
      ),
    );
    expect(firstRead.data.coverage.expectedPollingUnits).toBe(2);
    expect(firstRead.data.coverage.publishedPollingUnits).toBe(1);
    expect(firstRead.data.voterStatistics.totalValidVotes).toBe(50);
    expect(firstRead.data.children).toHaveLength(1);
    expect(firstRead.data.children[0]?.id).toBe("north-east");
    expect(firstRead.data.children[0]?.expectedPollingUnits).toBe(2);

    // Second officer (same fullName, isolated account) submits for PU A1-2
    const sub3 = await req("POST", "/api/v1/results", puA1_2Token, {
      electionId: election.id,
      contestId: hor.id,
      idempotencyKey: `hor2-${crypto.randomUUID()}`,
      voterStatistics: {
        registeredVoters: 90,
        accreditedVoters: 40,
        ballotPapersIssued: 40,
        unusedBallotPapers: 0,
        spoiltBallotPapers: 0,
        rejectedBallots: 5,
      },
      partyVotes: [
        { partyId: partyA, votes: 10 },
        { partyId: partyB, votes: 25 },
      ],
    });
    expect(sub3.status).toBe(201);

    // Immediate public read in production cache mode MUST reflect updated totals (no stale cache!)
    const secondRead = await json<{
      data: {
        coverage: { expectedPollingUnits: number; publishedPollingUnits: number; coveragePercent: number };
        voterStatistics: { totalValidVotes: number; rejectedBallots: number; totalVotesCast: number };
      };
    }>(
      await req(
        "GET",
        `/api/v1/public/elections/${election.id}/contests/${hor.id}/results?level=national`,
        undefined,
        undefined,
        prodEnv,
      ),
    );
    expect(secondRead.data.coverage.publishedPollingUnits).toBe(2);
    expect(secondRead.data.coverage.coveragePercent).toBe(100);
    expect(secondRead.data.voterStatistics.totalValidVotes).toBe(85);
    expect(secondRead.data.voterStatistics.rejectedBallots).toBe(5);
    expect(secondRead.data.voterStatistics.totalVotesCast).toBe(90);

    // Dashboard overview exposes real elections byType, publications, and submissionsByElection
    const dash = await json<{
      data: {
        elections: { byType: Record<string, number> };
        publications: { published: number };
        submissionsByElection: Array<{ electionId: string; submissionCount: number }>;
      };
    }>(await req("GET", "/api/v1/dashboard/overview", adminToken));
    expect(dash.data.elections.byType["National Assembly Election"]).toBeGreaterThanOrEqual(1);
    expect(dash.data.publications.published).toBeGreaterThanOrEqual(1);
    const entry = dash.data.submissionsByElection.find((e) => e.electionId === election.id);
    expect(entry?.submissionCount).toBe(3);
  }, 30_000);
});
