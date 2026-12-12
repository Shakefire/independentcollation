import { env } from "cloudflare:test";
import { createUser } from "../../src/modules/auth/service";
import { app } from "../../src/index";

/**
 * One isolated election walked across all five roles.
 * Figures below are the independent expected totals. Each collation check
 * must match both these numbers and a direct database sum.
 *
 * PU1  alpha 6, beta 2, valid 8, rejected 0, registered 10, accredited 8
 * PU3  alpha 0, beta 4, valid 4, rejected 1, registered 20, accredited 5
 * PU4  alpha 3, beta 1, valid 4, rejected 0, registered 100, accredited 4
 * PU7  alpha 0, beta 0, valid 0, rejected 0, registered 0, accredited 0
 * PU2 and PU5 are outstanding. They must not be added as zero-vote rows.
 *
 * State A before correction: alpha 9, beta 7, valid 16, rejected 1,
 * registered 130, accredited 17, cast 17, submitted 4 of 6.
 */
const PASSWORD = "Test1234";
const NEXT_PASSWORD = "Newpass1";

const GEO = {
  stateA: "wf-st-a",
  stateB: "wf-st-b",
  lgaA1: "wf-lga-a1",
  lgaA2: "wf-lga-a2",
  lgaB1: "wf-lga-b1",
  wardA1a: "wf-ward-a1a",
  wardA1b: "wf-ward-a1b",
  wardA2a: "wf-ward-a2a",
  wardB1a: "wf-ward-b1a",
  pu1: "wf-pu-1",
  pu2: "wf-pu-2",
  pu3: "wf-pu-3",
  pu4: "wf-pu-4",
  pu5: "wf-pu-5",
  pu6: "wf-pu-6",
  pu7: "wf-pu-7",
} as const;

type Session = {
  token: string;
  userId: string;
  email: string;
  loginId: string | null;
};

type Summary = {
  partyResults: Array<{ partyId: string; votes: number; percentage: number }>;
  voterStatistics: {
    totalValidVotes: number;
    totalVotesCast: number;
    registeredVoters: number;
    accreditedVoters: number;
    rejectedBallots: number;
  };
  coverage: {
    expectedPollingUnits: number;
    submittedPollingUnits: number;
    outstandingPollingUnits: number;
  };
};

const world: {
  admin: Session;
  stateA: Session;
  stateB: Session;
  lga: Session;
  ward: Session;
  officers: Record<string, Session>;
  alpha: string;
  beta: string;
  gamma: string;
  delta: string;
  electionId: string;
  governorId: string;
  senateId: string;
  submissions: Record<string, { id: string; key: string }>;
} = {
  admin: { token: "", userId: "", email: "", loginId: null },
  stateA: { token: "", userId: "", email: "", loginId: null },
  stateB: { token: "", userId: "", email: "", loginId: null },
  lga: { token: "", userId: "", email: "", loginId: null },
  ward: { token: "", userId: "", email: "", loginId: null },
  officers: {},
  alpha: "",
  beta: "",
  gamma: "",
  delta: "",
  electionId: "",
  governorId: "",
  senateId: "",
  submissions: {},
};

async function call(method: string, path: string, token?: string, body?: unknown) {
  return app.request(
    path,
    {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    env,
  );
}

async function read<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

async function login(email: string, password: string): Promise<Session> {
  const response = await call("POST", "/api/v1/auth/login", undefined, { email, password });
  expect(response.status).toBe(200);
  const body = await read<{
    data: { accessToken: string; user: { id: string; loginId: string | null; mustChangePassword: boolean } };
  }>(response);
  return {
    token: body.data.accessToken,
    userId: body.data.user.id,
    email,
    loginId: body.data.user.loginId,
  };
}

async function acceptTemporaryPassword(email: string, temporaryPassword: string): Promise<Session> {
  const first = await login(email, temporaryPassword);
  const changed = await call("POST", "/api/v1/auth/change-password", first.token, {
    currentPassword: temporaryPassword,
    newPassword: NEXT_PASSWORD,
  });
  expect(changed.status).toBe(200);
  const blocked = await call("GET", "/api/v1/auth/me", first.token);
  expect(blocked.status).toBe(401);
  return login(email, NEXT_PASSWORD);
}

async function createAccount(
  actorToken: string,
  input: {
    fullName: string;
    email: string;
    role: "STATE_ADMIN" | "LGA_ADMIN" | "WARD_SUPERVISOR" | "POLLING_UNIT_OFFICER";
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    pollingUnitId?: string;
  },
): Promise<Session> {
  const response = await call("POST", "/api/v1/users", actorToken, input);
  expect(response.status, await response.clone().text()).toBe(201);
  const body = await read<{
    data: { user: { id: string; loginId: string }; temporaryPassword: string };
  }>(response);
  const session = await acceptTemporaryPassword(input.email, body.data.temporaryPassword);
  expect(session.userId).toBe(body.data.user.id);
  expect(session.loginId).toBe(body.data.user.loginId);
  return session;
}

async function seedGeography() {
  const now = new Date().toISOString();
  const run = async (sql: string, binds: unknown[]) => {
    await env.DB.prepare(sql).bind(...binds).run();
  };
  const existing = await env.DB.prepare("SELECT id FROM geo_states WHERE id = ?")
    .bind(GEO.stateA)
    .first();
  if (existing) return;
  await run(
    `INSERT INTO geo_states (id, name, code, region_id, created_at) VALUES (?, ?, ?, ?, ?)`,
    [GEO.stateA, "Workflow State A", "WFA", "north-east", now],
  );
  await run(
    `INSERT INTO geo_states (id, name, code, region_id, created_at) VALUES (?, ?, ?, ?, ?)`,
    [GEO.stateB, "Workflow State B", "WFB", "north-west", now],
  );
  for (const [id, stateId, name, code] of [
    [GEO.lgaA1, GEO.stateA, "Workflow LGA A1", "A1"],
    [GEO.lgaA2, GEO.stateA, "Workflow LGA A2", "A2"],
    [GEO.lgaB1, GEO.stateB, "Workflow LGA B1", "B1"],
  ] as const) {
    await run(
      `INSERT INTO geo_lgas (id, state_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)`,
      [id, stateId, name, code, now],
    );
  }
  for (const [id, lgaId, name, code] of [
    [GEO.wardA1a, GEO.lgaA1, "Ward A1a", "1A"],
    [GEO.wardA1b, GEO.lgaA1, "Ward A1b", "1B"],
    [GEO.wardA2a, GEO.lgaA2, "Ward A2a", "2A"],
    [GEO.wardB1a, GEO.lgaB1, "Ward B1a", "B1"],
  ] as const) {
    await run(
      `INSERT INTO geo_wards (id, lga_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)`,
      [id, lgaId, name, code, now],
    );
  }
  const units: Array<[string, string, string]> = [
    [GEO.pu1, GEO.wardA1a, "PU1"],
    [GEO.pu2, GEO.wardA1a, "PU2"],
    [GEO.pu7, GEO.wardA1a, "PU7"],
    [GEO.pu3, GEO.wardA1b, "PU3"],
    [GEO.pu4, GEO.wardA1b, "PU4"],
    [GEO.pu5, GEO.wardA2a, "PU5"],
    [GEO.pu6, GEO.wardB1a, "PU6"],
  ];
  for (const [id, wardId, name] of units) {
    await run(
      `INSERT INTO geo_polling_units (id, ward_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)`,
      [id, wardId, name, name, now],
    );
  }
}

async function createParty(token: string, label: string) {
  const suffix = crypto.randomUUID().slice(0, 6);
  const response = await call("POST", "/api/v1/parties", token, {
    name: `${label} ${suffix}`,
    acronym: `${label}${suffix}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 12),
    status: "ACTIVE",
  });
  expect(response.status).toBe(201);
  const body = await read<{ data: { id: string } }>(response);
  return body.data.id;
}

function stats(registered: number, accredited: number, issued: number, rejected: number) {
  return {
    registeredVoters: registered,
    accreditedVoters: accredited,
    ballotPapersIssued: issued,
    unusedBallotPapers: 0,
    spoiltBallotPapers: 0,
    rejectedBallots: rejected,
  };
}

function resultBody(
  electionId: string,
  contestId: string,
  key: string,
  voter: ReturnType<typeof stats>,
  partyVotes: Array<{ partyId: string; votes: number }>,
) {
  return {
    electionId,
    contestId,
    idempotencyKey: key,
    voterStatistics: voter,
    partyVotes,
  };
}

async function summary(token: string, contestId: string, query: Record<string, string>) {
  const params = new URLSearchParams({ electionId: world.electionId, contestId, ...query });
  const response = await call("GET", `/api/v1/collation/summary?${params}`, token);
  expect(response.status, await response.clone().text()).toBe(200);
  const body = await read<{ data: Summary }>(response);
  return body.data;
}

async function dbGovernorTotals(scopeSql: string, binds: unknown[]) {
  const row = await env.DB.prepare(
    `SELECT
       COALESCE(SUM(rs.total_valid_votes), 0) AS valid,
       COALESCE(SUM(rs.total_votes_cast), 0) AS castVotes,
       COALESCE(SUM(rs.registered_voters), 0) AS registered,
       COALESCE(SUM(rs.accredited_voters), 0) AS accredited,
       COALESCE(SUM(rs.rejected_ballots), 0) AS rejected,
       COUNT(DISTINCT rs.polling_unit_id) AS submitted
     FROM result_submissions rs
     JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
     JOIN geo_wards w ON w.id = pu.ward_id
     JOIN geo_lgas l ON l.id = w.lga_id
     WHERE rs.election_id = ? AND rs.contest_id = ?
       AND rs.status IN ('SUBMITTED', 'CORRECTED')
       AND ${scopeSql}`,
  )
    .bind(world.electionId, world.governorId, ...binds)
    .first<{
      valid: number;
      castVotes: number;
      registered: number;
      accredited: number;
      rejected: number;
      submitted: number;
    }>();
  const parties = await env.DB.prepare(
    `SELECT pv.party_id AS partyId, COALESCE(SUM(pv.votes), 0) AS votes
     FROM result_party_votes pv
     JOIN result_submissions rs ON rs.id = pv.submission_id
     JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
     JOIN geo_wards w ON w.id = pu.ward_id
     JOIN geo_lgas l ON l.id = w.lga_id
     WHERE rs.election_id = ? AND rs.contest_id = ?
       AND rs.status IN ('SUBMITTED', 'CORRECTED')
       AND ${scopeSql}
     GROUP BY pv.party_id`,
  )
    .bind(world.electionId, world.governorId, ...binds)
    .all<{ partyId: string; votes: number }>();
  return { row, parties: parties.results ?? [] };
}

function expectMatchesDatabase(
  actual: Summary,
  db: Awaited<ReturnType<typeof dbGovernorTotals>>,
  expectedUnits: number,
) {
  expect(actual.voterStatistics.totalValidVotes).toBe(Number(db.row?.valid ?? 0));
  expect(actual.voterStatistics.totalVotesCast).toBe(Number(db.row?.castVotes ?? 0));
  expect(actual.voterStatistics.registeredVoters).toBe(Number(db.row?.registered ?? 0));
  expect(actual.voterStatistics.accreditedVoters).toBe(Number(db.row?.accredited ?? 0));
  expect(actual.voterStatistics.rejectedBallots).toBe(Number(db.row?.rejected ?? 0));
  expect(actual.coverage.submittedPollingUnits).toBe(Number(db.row?.submitted ?? 0));
  expect(actual.coverage.expectedPollingUnits).toBe(expectedUnits);
  expect(actual.coverage.outstandingPollingUnits).toBe(
    expectedUnits - Number(db.row?.submitted ?? 0),
  );
  for (const party of db.parties) {
    const shown = actual.partyResults.find((item) => item.partyId === party.partyId);
    expect(shown?.votes).toBe(Number(party.votes));
  }
}

describe.sequential("cross-role result lifecycle", () => {
  beforeAll(async () => {
    await seedGeography();
    const email = `wf-sa-${crypto.randomUUID()}@test.local`;
    const userId = await createUser(env.DB, {
      fullName: "Workflow Super Admin",
      email,
      password: PASSWORD,
      roles: ["SUPER_ADMIN"],
    });
    world.admin = await login(email, PASSWORD);
    expect(world.admin.userId).toBe(userId);

    world.alpha = await createParty(world.admin.token, "Alpha");
    world.beta = await createParty(world.admin.token, "Beta");
    world.gamma = await createParty(world.admin.token, "Gamma");
    world.delta = await createParty(world.admin.token, "Delta");

    const created = await call("POST", "/api/v1/elections", world.admin.token, {
      name: `Workflow Governorship ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Governorship Election",
      electionDate: "2027-03-18",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.stateA }],
      contests: [
        {
          name: "Governor",
          position: "Governor",
          scopeLevel: "state",
          coverage: [{ geoType: "state", geoId: GEO.stateA }],
          partyIds: [world.alpha, world.beta],
        },
        {
          name: "Senate",
          position: "Senate Seat",
          scopeLevel: "state",
          coverage: [{ geoType: "state", geoId: GEO.stateA }],
          partyIds: [world.gamma],
        },
      ],
    });
    expect(created.status, await created.clone().text()).toBe(201);
    const election = await read<{
      data: { id: string; contests: Array<{ id: string; name: string }> };
    }>(created);
    world.electionId = election.data.id;
    world.governorId = election.data.contests.find((contest) => contest.name === "Governor")!.id;
    world.senateId = election.data.contests.find((contest) => contest.name === "Senate")!.id;
    const opened = await call("POST", `/api/v1/elections/${world.electionId}/open`, world.admin.token);
    expect(opened.status).toBe(200);

    world.stateA = await createAccount(world.admin.token, {
      fullName: "Amina Yusuf",
      email: `wf-sta-${crypto.randomUUID()}@test.local`,
      role: "STATE_ADMIN",
      stateId: GEO.stateA,
    });
    world.stateB = await createAccount(world.admin.token, {
      fullName: "Amina Yusuf",
      email: `wf-stb-${crypto.randomUUID()}@test.local`,
      role: "STATE_ADMIN",
      stateId: GEO.stateB,
    });
    world.lga = await createAccount(world.stateA.token, {
      fullName: "LGA Admin A1",
      email: `wf-lga-${crypto.randomUUID()}@test.local`,
      role: "LGA_ADMIN",
      lgaId: GEO.lgaA1,
    });
    world.ward = await createAccount(world.lga.token, {
      fullName: "Ward Supervisor A1a",
      email: `wf-ward-${crypto.randomUUID()}@test.local`,
      role: "WARD_SUPERVISOR",
      wardId: GEO.wardA1a,
    });

    const officerPlan: Array<[string, string, Session]> = [];
    const assignments: Array<[string, string, string]> = [
      ["pu1", GEO.pu1, world.ward.token],
      ["pu2", GEO.pu2, world.ward.token],
      ["pu7", GEO.pu7, world.ward.token],
      ["pu3", GEO.pu3, world.lga.token],
      ["pu4", GEO.pu4, world.stateA.token],
      ["pu5", GEO.pu5, world.stateA.token],
      ["pu6", GEO.pu6, world.admin.token],
    ];
    for (const [key, pollingUnitId, token] of assignments) {
      const session = await createAccount(token, {
        fullName: "Amina Yusuf",
        email: `wf-${key}-${crypto.randomUUID()}@test.local`,
        role: "POLLING_UNIT_OFFICER",
        pollingUnitId,
      });
      officerPlan.push([key, pollingUnitId, session]);
      world.officers[key] = session;
    }
    expect(officerPlan).toHaveLength(7);
  }, 90_000);

  it("WF-ACCOUNT-01 keeps the role chain inside each jurisdiction", async () => {
    expect(world.stateA.userId).not.toBe(world.stateB.userId);
    expect(world.stateA.loginId).not.toBe(world.stateB.loginId);
    const loginIds = Object.values(world.officers).map((officer) => officer.loginId);
    expect(new Set(loginIds).size).toBe(loginIds.length);

    const outsideState = await call("POST", "/api/v1/users", world.stateA.token, {
      fullName: "Outside State",
      email: `wf-out-${crypto.randomUUID()}@test.local`,
      role: "LGA_ADMIN",
      lgaId: GEO.lgaB1,
    });
    expect(outsideState.status, await outsideState.clone().text()).toBe(403);

    const elevated = await call("POST", "/api/v1/users", world.ward.token, {
      fullName: "Too Senior",
      email: `wf-senior-${crypto.randomUUID()}@test.local`,
      role: "STATE_ADMIN",
      stateId: GEO.stateA,
    });
    expect(elevated.status).toBe(403);

    const officerCreate = await call("POST", "/api/v1/users", world.officers.pu1!.token, {
      fullName: "Not Allowed",
      email: `wf-nope-${crypto.randomUUID()}@test.local`,
      role: "POLLING_UNIT_OFFICER",
      pollingUnitId: GEO.pu2,
    });
    expect(officerCreate.status).toBe(403);

    const renamed = await call("PATCH", `/api/v1/users/${world.officers.pu2!.userId}`, world.ward.token, {
      fullName: "Amina Yusuf Renamed",
    });
    expect(renamed.status).toBe(200);
    const renamedBody = await read<{ data: { id: string; loginId: string; fullName: string } }>(renamed);
    expect(renamedBody.data.id).toBe(world.officers.pu2!.userId);
    expect(renamedBody.data.loginId).toBe(world.officers.pu2!.loginId);
    expect(renamedBody.data.fullName).toBe("Amina Yusuf Renamed");

    const movedOut = await call("PATCH", `/api/v1/users/${world.officers.pu2!.userId}`, world.stateA.token, {
      pollingUnitId: GEO.pu6,
    });
    expect(movedOut.status, await movedOut.clone().text()).toBe(400);
    const stillAssigned = await env.DB.prepare(
      "SELECT polling_unit_id AS polling_unit_id FROM users WHERE id = ?",
    )
      .bind(world.officers.pu2!.userId)
      .first<{ polling_unit_id: string }>();
    expect(stillAssigned?.polling_unit_id).toBe(GEO.pu2);
  }, 30_000);

  it("WF-RESULT-01 rejects bad figures and does not store them", async () => {
    const before = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM result_submissions WHERE election_id = ?",
    )
      .bind(world.electionId)
      .first<{ total: number }>();

    const tooManyAccredited = await call(
      "POST",
      "/api/v1/results",
      world.officers.pu1!.token,
      resultBody(
        world.electionId,
        world.governorId,
        `bad-${crypto.randomUUID()}`,
        stats(10, 11, 8, 0),
        [
          { partyId: world.alpha, votes: 6 },
          { partyId: world.beta, votes: 2 },
        ],
      ),
    );
    expect(tooManyAccredited.status).toBe(400);

    const missingParty = await call(
      "POST",
      "/api/v1/results",
      world.officers.pu1!.token,
      resultBody(world.electionId, world.governorId, `miss-${crypto.randomUUID()}`, stats(10, 8, 8, 0), [
        { partyId: world.alpha, votes: 8 },
      ]),
    );
    expect(missingParty.status).toBe(400);

    const forgedUnit = await call("POST", "/api/v1/results", world.officers.pu1!.token, {
      ...resultBody(world.electionId, world.governorId, `forge-${crypto.randomUUID()}`, stats(10, 8, 8, 0), [
        { partyId: world.alpha, votes: 6 },
        { partyId: world.beta, votes: 2 },
      ]),
      pollingUnitId: GEO.pu3,
    });
    expect(forgedUnit.status).toBe(400);

    const outside = await call(
      "POST",
      "/api/v1/results",
      world.officers.pu6!.token,
      resultBody(world.electionId, world.governorId, `out-${crypto.randomUUID()}`, stats(10, 8, 8, 0), [
        { partyId: world.alpha, votes: 6 },
        { partyId: world.beta, votes: 2 },
      ]),
    );
    expect(outside.status).toBe(403);

    const after = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM result_submissions WHERE election_id = ?",
    )
      .bind(world.electionId)
      .first<{ total: number }>();
    expect(Number(after?.total ?? 0)).toBe(Number(before?.total ?? 0));
  }, 30_000);

  it("WF-LIFECYCLE-01 submits, corrects, publishes, and preserves attribution", async () => {
    const plans = [
      ["pu1", stats(10, 8, 8, 0), [
        { partyId: world.alpha, votes: 6 },
        { partyId: world.beta, votes: 2 },
      ]],
      ["pu3", stats(20, 5, 5, 1), [
        { partyId: world.alpha, votes: 0 },
        { partyId: world.beta, votes: 4 },
      ]],
      ["pu4", stats(100, 4, 4, 0), [
        { partyId: world.alpha, votes: 3 },
        { partyId: world.beta, votes: 1 },
      ]],
      ["pu7", stats(0, 0, 0, 0), [
        { partyId: world.alpha, votes: 0 },
        { partyId: world.beta, votes: 0 },
      ]],
    ] as const;

    for (const [key, voter, votes] of plans) {
      const idempotencyKey = `wf-${key}-${crypto.randomUUID()}`;
      const response = await call(
        "POST",
        "/api/v1/results",
        world.officers[key]!.token,
        resultBody(world.electionId, world.governorId, idempotencyKey, voter, [...votes]),
      );
      expect(response.status, await response.clone().text()).toBe(201);
      const body = await read<{ data: { id: string; totalValidVotes: number; status: string } }>(response);
      world.submissions[key] = { id: body.data.id, key: idempotencyKey };
      expect(body.data.status).toBe("SUBMITTED");
    }

    const replay = await call(
      "POST",
      "/api/v1/results",
      world.officers.pu1!.token,
      resultBody(world.electionId, world.governorId, world.submissions.pu1!.key, stats(10, 8, 8, 0), [
        { partyId: world.alpha, votes: 6 },
        { partyId: world.beta, votes: 2 },
      ]),
    );
    expect(replay.status).toBe(201);
    expect((await read<{ data: { id: string } }>(replay)).data.id).toBe(world.submissions.pu1!.id);
    const stored = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM result_submissions WHERE election_id = ? AND contest_id = ? AND polling_unit_id = ?",
    )
      .bind(world.electionId, world.governorId, GEO.pu1)
      .first<{ total: number }>();
    expect(Number(stored?.total ?? 0)).toBe(1);

    const reused = await call(
      "POST",
      "/api/v1/results",
      world.officers.pu1!.token,
      resultBody(world.electionId, world.governorId, world.submissions.pu1!.key, stats(10, 8, 8, 0), [
        { partyId: world.alpha, votes: 7 },
        { partyId: world.beta, votes: 1 },
      ]),
    );
    expect(reused.status).toBe(409);

    const senate = await call(
      "POST",
      "/api/v1/results",
      world.officers.pu1!.token,
      resultBody(world.electionId, world.senateId, `senate-${crypto.randomUUID()}`, stats(10, 4, 4, 0), [
        { partyId: world.gamma, votes: 4 },
      ]),
    );
    expect(senate.status).toBe(201);

    const scopes: Array<[Record<string, string>, string, unknown[], number, number]> = [
      [{ level: "ward", wardId: GEO.wardA1a }, "w.id = ?", [GEO.wardA1a], 3, 8],
      [{ level: "ward", wardId: GEO.wardA1b }, "w.id = ?", [GEO.wardA1b], 2, 8],
      [{ level: "lga", lgaId: GEO.lgaA1 }, "l.id = ?", [GEO.lgaA1], 5, 16],
      [{ level: "lga", lgaId: GEO.lgaA2 }, "l.id = ?", [GEO.lgaA2], 1, 0],
      [{ level: "state", stateId: GEO.stateA }, "l.state_id = ?", [GEO.stateA], 6, 16],
      [{ level: "state", stateId: GEO.stateB }, "l.state_id = ?", [GEO.stateB], 1, 0],
    ];
    for (const [query, sql, binds, expectedUnits, valid] of scopes) {
      const view = await summary(world.admin.token, world.governorId, query);
      const db = await dbGovernorTotals(sql, binds);
      expectMatchesDatabase(view, db, expectedUnits);
      expect(view.voterStatistics.totalValidVotes).toBe(valid);
      expect(view).not.toHaveProperty("items");
    }

    const state = await summary(world.admin.token, world.governorId, {
      level: "state",
      stateId: GEO.stateA,
    });
    expect(state.voterStatistics).toMatchObject({
      registeredVoters: 130,
      accreditedVoters: 17,
      rejectedBallots: 1,
      totalValidVotes: 16,
      totalVotesCast: 17,
    });
    expect(state.partyResults).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ partyId: world.alpha, votes: 9, percentage: 56.3 }),
        expect.objectContaining({ partyId: world.beta, votes: 7, percentage: 43.8 }),
      ]),
    );
    expect(state.partyResults.find((party) => party.partyId === world.gamma)).toBeUndefined();

    const senateView = await summary(world.admin.token, world.senateId, {
      level: "state",
      stateId: GEO.stateA,
    });
    expect(senateView.voterStatistics.totalValidVotes).toBe(4);
    expect(senateView.coverage.submittedPollingUnits).toBe(1);
    expect(senateView.partyResults).toEqual([
      expect.objectContaining({ partyId: world.gamma, votes: 4, percentage: 100 }),
    ]);

    const outstanding = await call(
      "GET",
      `/api/v1/collation/outstanding?electionId=${world.electionId}&contestId=${world.governorId}&stateId=${GEO.stateA}`,
      world.admin.token,
    );
    expect(outstanding.status).toBe(200);
    const outstandingBody = await read<{ data: { total: number; items: Array<{ id: string }> } }>(outstanding);
    expect(outstandingBody.data.total).toBe(2);
    expect(outstandingBody.data.items.map((item) => item.id).sort()).toEqual([GEO.pu2, GEO.pu5].sort());

    const wardList = await call(
      "GET",
      `/api/v1/results/admin?electionId=${world.electionId}&contestId=${world.governorId}`,
      world.ward.token,
    );
    expect(wardList.status).toBe(200);
    const wardItems = await read<{ data: { items: Array<{ pollingUnitId: string }> } }>(wardList);
    expect(wardItems.data.items.map((item) => item.pollingUnitId).sort()).toEqual(
      [GEO.pu1, GEO.pu7].sort(),
    );

    const otherWard = await call("GET", `/api/v1/results/${world.submissions.pu4!.id}`, world.ward.token);
    expect(otherWard.status).toBe(403);
    const peer = await call("GET", `/api/v1/results/${world.submissions.pu1!.id}`, world.officers.pu3!.token);
    expect(peer.status).toBe(403);
    const own = await call("GET", "/api/v1/results/my-submissions", world.officers.pu1!.token);
    const ownBody = await read<{ data: { items: Array<{ id: string }> } }>(own);
    expect(ownBody.data.items.map((item) => item.id)).toContain(world.submissions.pu1!.id);

    const wardCorrect = await call(
      "POST",
      `/api/v1/results/${world.submissions.pu1!.id}/correct`,
      world.ward.token,
      { reason: "Ward supervisor must not edit.", voterStatistics: stats(10, 8, 8, 0), partyVotes: [] },
    );
    expect(wardCorrect.status).toBe(403);

    const hidden = await call(
      "GET",
      `/api/v1/public/elections/${world.electionId}/contests/${world.governorId}/results`,
    );
    expect(hidden.status).toBe(404);

    const corrected = await call(
      "POST",
      `/api/v1/results/${world.submissions.pu1!.id}/correct`,
      world.admin.token,
      {
        reason: "EC8A recount moved one vote.",
        voterStatistics: stats(10, 8, 8, 0),
        partyVotes: [
          { partyId: world.alpha, votes: 5 },
          { partyId: world.beta, votes: 3 },
        ],
      },
    );
    expect(corrected.status, await corrected.clone().text()).toBe(200);
    const correctedState = await summary(world.admin.token, world.governorId, {
      level: "state",
      stateId: GEO.stateA,
    });
    const db = await dbGovernorTotals("l.state_id = ?", [GEO.stateA]);
    expectMatchesDatabase(correctedState, db, 6);
    expect(correctedState.voterStatistics.totalValidVotes).toBe(16);
    expect(correctedState.partyResults).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ partyId: world.alpha, votes: 8, percentage: 50 }),
        expect.objectContaining({ partyId: world.beta, votes: 8, percentage: 50 }),
      ]),
    );
    const ward = await summary(world.admin.token, world.governorId, {
      level: "ward",
      wardId: GEO.wardA1a,
    });
    expect(ward.voterStatistics.totalValidVotes).toBe(8);
    expect(ward.partyResults.find((party) => party.partyId === world.alpha)?.votes).toBe(5);

    const history = await call(
      "GET",
      `/api/v1/results/${world.submissions.pu1!.id}/history`,
      world.admin.token,
    );
    expect(history.status, await history.clone().text()).toBe(200);
    const historyBody = await read<{ data: { items?: unknown[]; events?: unknown[] } }>(history);
    const entries = historyBody.data.items ?? historyBody.data.events ?? [];
    expect(entries.length).toBeGreaterThan(0);

    const audit = await call(
      "GET",
      `/api/v1/audit?resourceId=${world.submissions.pu1!.id}&pageSize=20`,
      world.admin.token,
    );
    expect(audit.status).toBe(200);
    const auditBody = await read<{ data: { items: Array<{ action: string; actorUserId: string | null }> } }>(audit);
    expect(auditBody.data.items.some((event) => event.action === "result.corrected")).toBe(true);
    const wardAudit = await call("GET", "/api/v1/audit", world.ward.token);
    expect(wardAudit.status).toBe(403);

    const published = await call("POST", "/api/v1/publications", world.admin.token, {
      electionId: world.electionId,
      contestId: world.governorId,
      includeReportingProgress: true,
      includePublicEvidence: false,
    });
    expect(published.status, await published.clone().text()).toBe(201);
    const publication = await read<{ data: { id: string } }>(published);

    const levels = [
      "",
      `?level=state&stateId=${GEO.stateA}`,
      `?level=lga&lgaId=${GEO.lgaA1}`,
      `?level=ward&wardId=${GEO.wardA1a}`,
      `?level=polling_unit&pollingUnitId=${GEO.pu1}`,
    ];
    const expectedVotes = [16, 16, 16, 8, 8];
    for (let index = 0; index < levels.length; index += 1) {
      const response = await call(
        "GET",
        `/api/v1/public/elections/${world.electionId}/contests/${world.governorId}/results${levels[index]}`,
      );
      expect(response.status, levels[index]).toBe(200);
      const body = await read<{
        data: { voterStatistics: { totalValidVotes: number }; leadingParty: { partyName: string } | null };
      }>(response);
      expect(body.data.voterStatistics.totalValidVotes).toBe(expectedVotes[index]);
    }
    const tied = await call(
      "GET",
      `/api/v1/public/elections/${world.electionId}/contests/${world.governorId}/results?level=state&stateId=${GEO.stateA}`,
    );
    const tiedBody = await read<{ data: { leadingParty: unknown } }>(tied);
    expect(tiedBody.data.leadingParty).toBeNull();

    const missing = await call(
      "GET",
      `/api/v1/public/elections/${world.electionId}/contests/${world.governorId}/results?level=polling_unit&pollingUnitId=${GEO.pu2}`,
    );
    expect(missing.status).toBe(404);

    const senateHidden = await call(
      "GET",
      `/api/v1/public/elections/${world.electionId}/contests/${world.senateId}/results`,
    );
    expect(senateHidden.status).toBe(404);

    const withdrawn = await call(
      "POST",
      `/api/v1/publications/${publication.data.id}/withdraw`,
      world.admin.token,
      { reason: "Hold for a further check." },
    );
    expect(withdrawn.status).toBe(200);
    const gone = await call(
      "GET",
      `/api/v1/public/elections/${world.electionId}/contests/${world.governorId}/results`,
    );
    expect(gone.status).toBe(404);
    const stillThere = await summary(world.admin.token, world.governorId, {
      level: "state",
      stateId: GEO.stateA,
    });
    expect(stillThere.voterStatistics.totalValidVotes).toBe(16);

    const notices = await call("GET", "/api/v1/notifications?pageSize=20", world.officers.pu1!.token);
    expect(notices.status).toBe(200);
    const noticeBody = await read<{ data: { items: Array<{ type: string; entityId: string | null }> } }>(notices);
    const noticeSummary = noticeBody.data.items
      .map((item) => `${item.type}:${item.entityId ?? ""}`)
      .join(", ");
    expect(
      noticeBody.data.items.some(
        (item) => item.type === "result.submitted" && item.entityId === world.submissions.pu1!.id,
      ),
      noticeSummary,
    ).toBe(true);
    expect(noticeBody.data.items.some((item) => item.entityId === world.submissions.pu3!.id)).toBe(false);

    const marked = await call("POST", "/api/v1/notifications/read-all", world.officers.pu3!.token);
    expect(marked.status).toBe(200);
    const unread = await call("GET", "/api/v1/notifications/unread-count", world.officers.pu1!.token);
    const unreadBody = await read<{ data: { unread: number } }>(unread);
    expect(unreadBody.data.unread).toBeGreaterThan(0);

    const votesBeforeDeactivate = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM result_party_votes WHERE party_id = ?",
    )
      .bind(world.alpha)
      .first<{ total: number }>();
    const partyOff = await call("POST", `/api/v1/parties/${world.delta}/deactivate`, world.admin.token);
    expect(partyOff.status).toBe(200);
    const votesAfterDeactivate = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM result_party_votes WHERE party_id = ?",
    )
      .bind(world.alpha)
      .first<{ total: number }>();
    expect(Number(votesAfterDeactivate?.total ?? 0)).toBe(Number(votesBeforeDeactivate?.total ?? 0));
    expect(Number(votesAfterDeactivate?.total ?? 0)).toBeGreaterThan(0);

    const before = await summary(world.admin.token, world.governorId, {
      level: "state",
      stateId: GEO.stateA,
    });
    const deactivated = await call(
      "POST",
      `/api/v1/users/${world.officers.pu7!.userId}/deactivate`,
      world.stateA.token,
    );
    expect(deactivated.status).toBe(200);
    const loginAttempt = await call("POST", "/api/v1/auth/login", undefined, {
      email: world.officers.pu7!.email,
      password: NEXT_PASSWORD,
    });
    expect(loginAttempt.status).toBe(401);
    const row = await env.DB.prepare(
      "SELECT submitted_by_user_id, status FROM result_submissions WHERE id = ?",
    )
      .bind(world.submissions.pu7!.id)
      .first<{ submitted_by_user_id: string; status: string }>();
    expect(row?.submitted_by_user_id).toBe(world.officers.pu7!.userId);
    expect(row?.status).toBe("SUBMITTED");
    const afterClose = await summary(world.admin.token, world.governorId, {
      level: "state",
      stateId: GEO.stateA,
    });
    expect(afterClose.voterStatistics.totalValidVotes).toBe(before.voterStatistics.totalValidVotes);
    expect(afterClose.coverage.submittedPollingUnits).toBe(before.coverage.submittedPollingUnits);

    const removedUser = await call(
      "POST",
      `/api/v1/users/${world.officers.pu2!.userId}/delete`,
      world.ward.token,
    );
    expect(removedUser.status).toBe(200);
    const kept = await env.DB.prepare("SELECT account_status FROM users WHERE id = ?")
      .bind(world.officers.pu2!.userId)
      .first<{ account_status: string }>();
    expect(kept?.account_status).toBe("deleted");
  }, 60_000);

  it("WF-ELECTION-01 closes, reopens, and deletes only a draft", async () => {
    const created = await call("POST", "/api/v1/elections", world.admin.token, {
      name: `Workflow Side ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "State Assembly Election",
      electionDate: "2027-03-20",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.stateA }],
      contests: [
        {
          name: "Assembly",
          position: "Member",
          scopeLevel: "state",
          coverage: [{ geoType: "state", geoId: GEO.stateA }],
          partyIds: [world.alpha],
        },
      ],
    });
    expect(created.status).toBe(201);
    const election = await read<{ data: { id: string; contests: Array<{ id: string }> } }>(created);
    const opened = await call("POST", `/api/v1/elections/${election.data.id}/open`, world.admin.token);
    expect(opened.status).toBe(200);
    const closed = await call("POST", `/api/v1/elections/${election.data.id}/close`, world.admin.token);
    expect(closed.status).toBe(200);
    const blocked = await call(
      "POST",
      "/api/v1/results",
      world.officers.pu5!.token,
      resultBody(election.data.id, election.data.contests[0]!.id, `closed-${crypto.randomUUID()}`, stats(4, 1, 1, 0), [
        { partyId: world.alpha, votes: 1 },
      ]),
    );
    expect(blocked.status).toBe(409);
    const reopened = await call("POST", `/api/v1/elections/${election.data.id}/reopen`, world.admin.token, {
      reason: "Reopen for the remaining unit.",
    });
    expect(reopened.status).toBe(200);
    const accepted = await call(
      "POST",
      "/api/v1/results",
      world.officers.pu5!.token,
      resultBody(election.data.id, election.data.contests[0]!.id, `open-${crypto.randomUUID()}`, stats(4, 1, 1, 0), [
        { partyId: world.alpha, votes: 1 },
      ]),
    );
    expect(accepted.status).toBe(201);
    const removeOpen = await call("DELETE", `/api/v1/elections/${election.data.id}`, world.admin.token);
    expect(removeOpen.status).toBeGreaterThanOrEqual(400);

    const draft = await call("POST", "/api/v1/elections", world.admin.token, {
      name: `Workflow Draft ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "FCT Area Council Election",
      electionDate: "2027-04-01",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.stateA }],
      contests: [
        {
          name: "Bye",
          position: "Member",
          scopeLevel: "state",
          coverage: [{ geoType: "state", geoId: GEO.stateA }],
          partyIds: [world.beta],
        },
      ],
    });
    const draftBody = await read<{ data: { id: string } }>(draft);
    const removed = await call("DELETE", `/api/v1/elections/${draftBody.data.id}`, world.admin.token);
    expect(removed.status).toBe(200);
    const missing = await call("GET", `/api/v1/elections/${draftBody.data.id}`, world.admin.token);
    expect(missing.status).toBe(404);
  }, 30_000);

  it("WF-EXPORT-01 exports one state and answers health probes", async () => {
    const health = await call("GET", "/api/v1/health");
    expect(health.status).toBe(200);
    expect((await read<{ data: { status: string } }>(health)).data.status).toBe("ok");
    const ready = await call("GET", "/api/v1/ready");
    expect(ready.status).toBe(200);
    expect((await read<{ data: { status: string } }>(ready)).data.status).toBe("ready");

    const denied = await call("POST", "/api/v1/user-exports", world.stateA.token, {
      scope: "state",
      stateId: GEO.stateA,
      format: "csv",
      issueTemporaryPasswords: false,
    });
    expect(denied.status).toBe(403);

    const created = await call("POST", "/api/v1/user-exports", world.admin.token, {
      scope: "state",
      stateId: GEO.stateA,
      format: "csv",
      issueTemporaryPasswords: false,
      fileName: "workflow-state-a.csv",
    });
    expect(created.status).toBe(200);
    const job = await read<{ data: { id: string; status: string; userCount: number } }>(created);
    expect(job.data.status).toBe("completed");
    expect(job.data.userCount).toBeGreaterThan(0);
    const download = await call("GET", `/api/v1/user-exports/${job.data.id}/download`, world.admin.token);
    expect(download.status).toBe(200);
    const csv = await download.text();
    expect(csv).toContain(world.stateA.email);
    expect(csv).not.toContain(world.stateB.email);
    expect(csv.toLowerCase()).not.toContain("password_hash");
  }, 30_000);

  it("WF-COLLATION-02 counts a larger directory without returning every unit", async () => {
    const now = new Date().toISOString();
    for (let index = 0; index < 80; index += 1) {
      const code = String(index).padStart(3, "0");
      await env.DB.prepare(
        `INSERT INTO geo_polling_units (id, ward_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)`,
      )
        .bind(`wf-bulk-${code}`, GEO.wardB1a, `Bulk ${code}`, code, now)
        .run();
    }
    const created = await call("POST", "/api/v1/elections", world.admin.token, {
      name: `Workflow National ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Presidential Election",
      electionDate: "2027-02-25",
      coverageLevel: "national",
      coverage: [],
      contests: [
        {
          name: "President",
          position: "President",
          scopeLevel: "national",
          partyIds: [world.alpha, world.beta],
        },
      ],
    });
    expect(created.status).toBe(201);
    const election = await read<{ data: { id: string; contests: Array<{ id: string }> } }>(created);
    const opened = await call("POST", `/api/v1/elections/${election.data.id}/open`, world.admin.token);
    expect(opened.status).toBe(200);
    const directory = await env.DB.prepare("SELECT COUNT(*) AS total FROM geo_polling_units").first<{
      total: number;
    }>();
    const view = await call(
      "GET",
      `/api/v1/collation/summary?electionId=${election.data.id}&contestId=${election.data.contests[0]!.id}&level=national`,
      world.admin.token,
    );
    expect(view.status).toBe(200);
    const body = await read<{ data: Summary }>(view);
    expect(body.data.coverage.expectedPollingUnits).toBe(Number(directory?.total ?? 0));
    expect(body.data.coverage.expectedPollingUnits).toBeGreaterThan(80);
    expect(body.data).not.toHaveProperty("items");
  }, 30_000);

  it("WF-PARTY-01 keeps an inactive party out of a new election", async () => {
    const deactivated = await call("POST", `/api/v1/parties/${world.delta}/deactivate`, world.admin.token);
    expect(deactivated.status).toBe(200);
    const blocked = await call("POST", "/api/v1/elections", world.admin.token, {
      name: `Inactive Party ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Local Government Election",
      electionDate: "2027-05-01",
      coverageLevel: "state",
      coverage: [{ geoType: "state", geoId: GEO.stateA }],
      contests: [
        {
          name: "Chair",
          position: "Council Seat",
          scopeLevel: "state",
          coverage: [{ geoType: "state", geoId: GEO.stateA }],
          partyIds: [world.delta],
        },
      ],
    });
    expect(blocked.status, await blocked.clone().text()).toBe(409);
    const kept = await env.DB.prepare("SELECT id, status FROM political_parties WHERE id = ?")
      .bind(world.delta)
      .first<{ id: string; status: string }>();
    expect(kept?.id).toBe(world.delta);
    expect(kept?.status).toBe("INACTIVE");
  }, 20_000);

});
