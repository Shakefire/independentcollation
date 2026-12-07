import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import {
  auditEvents,
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  resultPartyVotes,
  resultSubmissions,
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
  roles: Array<"SUPER_ADMIN" | "STATE_ADMIN" | "POLLING_UNIT_OFFICER">,
  jurisdiction?: {
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    pollingUnitId?: string;
  },
) {
  const email = `${roles[0]!.toLowerCase()}-${crypto.randomUUID()}@example.com`;
  const userId = await createUser(env.DB, {
    fullName: "Test User",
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

async function createOpenElection(adminToken: string, partyIds: string[]) {
  const created = await authJson("POST", "/api/v1/elections", adminToken, {
    name: `Result Election ${crypto.randomUUID().slice(0, 6)}`,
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

function validPayload(
  electionId: string,
  contestId: string,
  partyIds: string[],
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
    partyVotes: partyIds.map((partyId, index) => ({
      partyId,
      votes: index === 0 ? 200 : 180,
    })),
  };
}

describe("result submissions", () => {
  beforeEach(async () => {
    await seedSampleGeography();
  });

  it("allows PUO to submit for open national contest and returns receipt", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const p1 = await createParty(admin, "A");
    const p2 = await createParty(admin, "B");
    const { electionId, contestId } = await createOpenElection(admin, [p1, p2]);
    const { token: puo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });

    const key = `idem-${crypto.randomUUID()}`;
    const response = await authJson(
      "POST",
      "/api/v1/results",
      puo,
      validPayload(electionId, contestId, [p1, p2], key),
    );
    expect(response.status).toBe(201);
    const body = await response.json<{
      data: {
        submissionReference: string;
        totalValidVotes: number;
        totalVotesCast: number;
        evidenceRequired: boolean;
        evidenceVerified: boolean;
        status: string;
      };
    }>();
    expect(body.data.status).toBe("SUBMITTED");
    expect(body.data.totalValidVotes).toBe(380);
    expect(body.data.totalVotesCast).toBe(385);
    expect(body.data.submissionReference).toMatch(/^RS-/);
    expect(body.data.evidenceRequired).toBe(true);
    expect(body.data.evidenceVerified).toBe(false);
    expect(
      (body.data as { evidenceStatus?: string }).evidenceStatus ?? "PENDING",
    ).toBe("PENDING");

    const audits = await createDb(env.DB)
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "result.submitted"));
    expect(audits.length).toBeGreaterThan(0);
  });

  it("rejects unauthenticated, non-PUO, and cross-PU submissions", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const p1 = await createParty(admin, "C");
    const { electionId, contestId } = await createOpenElection(admin, [p1]);

    const anon = await app.request(
      "/api/v1/results",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(validPayload(electionId, contestId, [p1], "x".repeat(10))),
      },
      env,
    );
    expect(anon.status).toBe(401);

    const { token: state } = await loginAs(["STATE_ADMIN"], { stateId: GEO.bauchi });
    const denied = await authJson(
      "POST",
      "/api/v1/results",
      state,
      validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
    );
    expect(denied.status).toBe(403);

    const { token: puo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    const withPu = await authJson("POST", "/api/v1/results", puo, {
      ...validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
      pollingUnitId: "fake-pu",
    });
    expect(withPu.status).toBe(400);
  });

  it("rejects draft elections and invalid voter/party payloads", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const p1 = await createParty(admin, "D");
    const p2 = await createParty(admin, "E");
    const draft = await authJson("POST", "/api/v1/elections", admin, {
      name: `Draft ${crypto.randomUUID().slice(0, 6)}`,
      electionType: "Presidential Election",
      electionDate: "2027-02-25",
      coverageLevel: "national",
      contests: [
        { name: "President", position: "President", scopeLevel: "national", partyIds: [p1, p2] },
      ],
    });
    const draftBody = await draft.json<{
      data: { id: string; contests: Array<{ id: string }> };
    }>();
    const { token: puo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });

    const onDraft = await authJson(
      "POST",
      "/api/v1/results",
      puo,
      validPayload(
        draftBody.data.id,
        draftBody.data.contests[0]!.id,
        [p1, p2],
        `idem-${crypto.randomUUID()}`,
      ),
    );
    expect(onDraft.status).toBe(409);

    await authJson("POST", `/api/v1/elections/${draftBody.data.id}/open`, admin);
    const badStats = await authJson("POST", "/api/v1/results", puo, {
      ...validPayload(
        draftBody.data.id,
        draftBody.data.contests[0]!.id,
        [p1, p2],
        `idem-${crypto.randomUUID()}`,
      ),
      voterStatistics: {
        registeredVoters: 100,
        accreditedVoters: 150,
        ballotPapersIssued: 90,
        unusedBallotPapers: 5,
        spoiltBallotPapers: 1,
        rejectedBallots: 1,
      },
    });
    expect(badStats.status).toBe(400);

    const missingParty = await authJson("POST", "/api/v1/results", puo, {
      electionId: draftBody.data.id,
      contestId: draftBody.data.contests[0]!.id,
      idempotencyKey: `idem-${crypto.randomUUID()}`,
      voterStatistics: {
        registeredVoters: 100,
        accreditedVoters: 80,
        ballotPapersIssued: 70,
        unusedBallotPapers: 5,
        spoiltBallotPapers: 1,
        rejectedBallots: 1,
      },
      partyVotes: [{ partyId: p1, votes: 50 }],
    });
    expect(missingParty.status).toBe(400);

    const foreignParty = await authJson("POST", "/api/v1/results", puo, {
      electionId: draftBody.data.id,
      contestId: draftBody.data.contests[0]!.id,
      idempotencyKey: `idem-${crypto.randomUUID()}`,
      voterStatistics: {
        registeredVoters: 100,
        accreditedVoters: 80,
        ballotPapersIssued: 70,
        unusedBallotPapers: 5,
        spoiltBallotPapers: 1,
        rejectedBallots: 1,
      },
      partyVotes: [
        { partyId: p1, votes: 40 },
        { partyId: p2, votes: 30 },
        { partyId: crypto.randomUUID(), votes: 1 },
      ],
    });
    expect(foreignParty.status).toBe(400);
  });

  it("prevents duplicates and replays idempotent requests", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const p1 = await createParty(admin, "F");
    const { electionId, contestId } = await createOpenElection(admin, [p1]);
    const { token: puo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    const key = `idem-${crypto.randomUUID()}`;
    const payload = validPayload(electionId, contestId, [p1], key);
    payload.partyVotes = [{ partyId: p1, votes: 100 }];

    const first = await authJson("POST", "/api/v1/results", puo, payload);
    expect(first.status).toBe(201);
    const firstBody = await first.json<{ data: { id: string; submissionReference: string } }>();

    const replay = await authJson("POST", "/api/v1/results", puo, payload);
    expect(replay.status).toBe(201);
    const replayBody = await replay.json<{ data: { id: string; submissionReference: string } }>();
    expect(replayBody.data.id).toBe(firstBody.data.id);
    expect(replayBody.data.submissionReference).toBe(firstBody.data.submissionReference);

    const reused = await authJson("POST", "/api/v1/results", puo, {
      ...payload,
      voterStatistics: { ...payload.voterStatistics, accreditedVoters: 399 },
    });
    expect(reused.status).toBe(409);

    const secondKey = await authJson(
      "POST",
      "/api/v1/results",
      puo,
      validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
    );
    expect(secondKey.status).toBe(409);

    const [a, b] = await Promise.all([
      authJson(
        "POST",
        "/api/v1/results",
        puo,
        validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
      ),
      authJson(
        "POST",
        "/api/v1/results",
        puo,
        validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
      ),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([409, 409]);

    const countRows = await createDb(env.DB)
      .select()
      .from(resultSubmissions)
      .where(eq(resultSubmissions.contestId, contestId));
    expect(countRows.filter((r) => r.status !== "DELETED")).toHaveLength(1);
  });

  it("lists my submissions and blocks PUO edit/delete; Super Admin can correct", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const p1 = await createParty(admin, "G");
    const { electionId, contestId } = await createOpenElection(admin, [p1]);
    const { token: puo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    const created = await authJson(
      "POST",
      "/api/v1/results",
      puo,
      {
        ...validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
        partyVotes: [{ partyId: p1, votes: 120 }],
      },
    );
    const createdBody = await created.json<{ data: { id: string } }>();

    const mine = await authJson("GET", "/api/v1/results/my-submissions", puo);
    expect(mine.status).toBe(200);
    const mineBody = await mine.json<{ data: { total: number } }>();
    expect(mineBody.data.total).toBeGreaterThanOrEqual(1);

    const puoCorrect = await authJson(
      "POST",
      `/api/v1/results/${createdBody.data.id}/correct`,
      puo,
      {
        reason: "Trying to edit my own result",
        voterStatistics: {
          registeredVoters: 500,
          accreditedVoters: 400,
          ballotPapersIssued: 390,
          unusedBallotPapers: 10,
          spoiltBallotPapers: 5,
          rejectedBallots: 5,
        },
        partyVotes: [{ partyId: p1, votes: 99 }],
      },
    );
    expect(puoCorrect.status).toBe(403);

    const corrected = await authJson(
      "POST",
      `/api/v1/results/${createdBody.data.id}/correct`,
      admin,
      {
        reason: "Official recount adjustment",
        voterStatistics: {
          registeredVoters: 500,
          accreditedVoters: 400,
          ballotPapersIssued: 390,
          unusedBallotPapers: 10,
          spoiltBallotPapers: 5,
          rejectedBallots: 5,
        },
        partyVotes: [{ partyId: p1, votes: 125 }],
      },
    );
    expect(corrected.status).toBe(200);
    const correctedBody = await corrected.json<{
      data: { status: string; totalValidVotes: number; version: number };
    }>();
    expect(correctedBody.data.status).toBe("CORRECTED");
    expect(correctedBody.data.totalValidVotes).toBe(125);
    expect(correctedBody.data.version).toBeGreaterThan(1);

    const votes = await createDb(env.DB)
      .select()
      .from(resultPartyVotes)
      .where(eq(resultPartyVotes.submissionId, createdBody.data.id));
    expect(votes[0]?.votes).toBe(125);
  });

  it("returns eligible elections and context for the assigned PU", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const p1 = await createParty(admin, "H");
    const { electionId, contestId } = await createOpenElection(admin, [p1]);
    const { token: puo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });

    const eligible = await authJson("GET", "/api/v1/results/eligible-elections", puo);
    expect(eligible.status).toBe(200);
    const eligibleBody = await eligible.json<{ data: { items: Array<{ id: string }> } }>();
    expect(eligibleBody.data.items.some((e) => e.id === electionId)).toBe(true);

    const context = await authJson(
      "GET",
      `/api/v1/results/elections/${electionId}/contests/${contestId}/context`,
      puo,
    );
    expect(context.status).toBe(200);
    const contextBody = await context.json<{
      data: { pollingUnit: { id: string }; parties: unknown[]; evidenceRequired: boolean };
    }>();
    expect(contextBody.data.pollingUnit.id).toBe(GEO.madaraPu);
    expect(contextBody.data.parties).toHaveLength(1);
    expect(contextBody.data.evidenceRequired).toBe(true);
  });

  it("rejects closed elections and ignores client evidence URLs; Super Admin can soft-delete", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const p1 = await createParty(admin, "I");
    const { electionId, contestId } = await createOpenElection(admin, [p1]);
    const { token: puo, userId: puoId } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });

    const withUrls = await authJson("POST", "/api/v1/results", puo, {
      ...validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
      partyVotes: [{ partyId: p1, votes: 90 }],
      evidenceUrls: ["https://example.com/fake-ec8a.jpg"],
      declarationVideoUrl: "https://example.com/fake.mp4",
    });
    expect(withUrls.status).toBe(201);
    const withUrlsBody = await withUrls.json<{
      data: { id: string; evidenceVerified: boolean; submittedByUserId: string };
    }>();
    expect(withUrlsBody.data.evidenceVerified).toBe(false);
    expect(withUrlsBody.data.submittedByUserId).toBe(puoId);

    const closed = await authJson("POST", `/api/v1/elections/${electionId}/close`, admin);
    expect(closed.status).toBe(200);

    const { token: puo2 } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    // Soft-delete frees the unique slot so a closed-election rejection is observable.
    const deleted = await authJson(
      "POST",
      `/api/v1/results/${withUrlsBody.data.id}/delete`,
      admin,
      { reason: "Erroneous test submission for closed-election check" },
    );
    expect(deleted.status).toBe(200);

    const onClosed = await authJson(
      "POST",
      "/api/v1/results",
      puo2,
      validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
    );
    expect(onClosed.status).toBe(409);

    const puoDelete = await authJson(
      "POST",
      `/api/v1/results/${withUrlsBody.data.id}/delete`,
      puo,
      { reason: "PUO attempting delete" },
    );
    expect(puoDelete.status).toBe(403);

    const deleteAudits = await createDb(env.DB)
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "result.deleted"));
    expect(deleteAudits.length).toBeGreaterThan(0);
  });

  it("isolates submissions between same-named PUOs by immutable user id", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const p1 = await createParty(admin, "Iso");
    const { electionId, contestId } = await createOpenElection(admin, [p1]);

    const now = new Date().toISOString();
    const secondPu = "pu-05-12-04-002";
    const existingPu = await createDb(env.DB)
      .select({ id: geoPollingUnits.id })
      .from(geoPollingUnits)
      .where(eq(geoPollingUnits.id, secondPu))
      .limit(1);
    if (existingPu.length === 0) {
      await createDb(env.DB).insert(geoPollingUnits).values({
        id: secondPu,
        wardId: GEO.madara,
        name: "Madara Primary School",
        code: "002",
        createdAt: now,
      });
    }

    const emailA = `same-name-a-${crypto.randomUUID()}@example.com`;
    const emailB = `same-name-b-${crypto.randomUUID()}@example.com`;
    const idA = await createUser(env.DB, {
      fullName: "Aisha Bello",
      email: emailA,
      password,
      roles: ["POLLING_UNIT_OFFICER"],
    });
    const idB = await createUser(env.DB, {
      fullName: "Aisha Bello",
      email: emailB,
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
      .where(eq(users.id, idA));
    await createDb(env.DB)
      .update(users)
      .set({
        stateId: GEO.bauchi,
        lgaId: GEO.katagum,
        wardId: GEO.madara,
        pollingUnitId: secondPu,
      })
      .where(eq(users.id, idB));

    async function login(email: string) {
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
      return body.data;
    }

    const sessionA = await login(emailA);
    const sessionB = await login(emailB);
    expect(sessionA.user.id).not.toBe(sessionB.user.id);

    const submitA = await authJson(
      "POST",
      "/api/v1/results",
      sessionA.accessToken,
      {
        ...validPayload(electionId, contestId, [p1], `idem-${crypto.randomUUID()}`),
        partyVotes: [{ partyId: p1, votes: 370 }],
      },
    );
    expect(submitA.status).toBe(201);
    const bodyA = await submitA.json<{ data: { id: string; submittedByUserId: string } }>();
    expect(bodyA.data.submittedByUserId).toBe(idA);

    const forbidden = await authJson(
      "GET",
      `/api/v1/results/${bodyA.data.id}`,
      sessionB.accessToken,
    );
    expect(forbidden.status).toBe(403);

    const mineB = await authJson(
      "GET",
      "/api/v1/results/my-submissions",
      sessionB.accessToken,
    );
    expect(mineB.status).toBe(200);
    const mineBody = await mineB.json<{ data: { items: Array<{ id: string }> } }>();
    expect(mineBody.data.items.find((item) => item.id === bodyA.data.id)).toBeUndefined();
  });
});
