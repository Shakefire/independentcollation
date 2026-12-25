import { describe, expect, it } from "vitest";
import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import { geoLgas, geoPollingUnits, geoStates, geoWards, users } from "../src/db/schema";
import { app } from "../src/index";
import { createUser } from "../src/modules/auth/service";

const password = "Test1234";

const GEO = {
  state: "st-37",
  lga: "lga-37-01",
  ward: "ward-37-01-01",
  puA: "pu-37-01-01-001",
  puB: "pu-37-01-01-002",
} as const;

async function seedFctGeography() {
  const db = createDb(env.DB);
  const now = new Date().toISOString();
  await db
    .insert(geoStates)
    .values({ id: GEO.state, name: "FCT", code: "37", regionId: "north-central", createdAt: now })
    .onConflictDoNothing();
  await db
    .insert(geoLgas)
    .values({ id: GEO.lga, stateId: GEO.state, name: "Abaji", code: "01", createdAt: now })
    .onConflictDoNothing();
  await db
    .insert(geoWards)
    .values({ id: GEO.ward, lgaId: GEO.lga, name: "Abaji Central", code: "01", createdAt: now })
    .onConflictDoNothing();
  await db
    .insert(geoPollingUnits)
    .values([
      { id: GEO.puA, wardId: GEO.ward, name: "Ung. Maikano I", code: "001", createdAt: now },
      { id: GEO.puB, wardId: GEO.ward, name: "Ung. Liman II", code: "002", createdAt: now },
    ])
    .onConflictDoNothing();
}

async function login(email: string, pwd = password): Promise<string> {
  const res = await app.request(
    "/api/v1/auth/login",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: pwd }),
    },
    env,
  );
  const json = (await res.json()) as { data: { accessToken: string } };
  return json.data.accessToken;
}

describe("public portal classification, summaries, and search", () => {
  it("classifies ward councillor accurately, respects FCT Area Council naming, populates summary + defaultLocation, and searches published PUs without leaking unpublished ones", async () => {
    await seedFctGeography();
    const saEmail = "sa-classify@test.local";
    const puoEmail = "puo-classify@test.local";
    await createUser(env.DB, {
      fullName: "Super Admin",
      email: saEmail,
      password,
      roles: ["SUPER_ADMIN"],
    });
    const puoId = await createUser(env.DB, {
      fullName: "Abaji Officer",
      email: puoEmail,
      password,
      roles: ["POLLING_UNIT_OFFICER"],
    });
    await createDb(env.DB)
      .update(users)
      .set({
        stateId: GEO.state,
        lgaId: GEO.lga,
        wardId: GEO.ward,
        pollingUnitId: GEO.puA,
      })
      .where(eq(users.id, puoId));

    const saToken = await login(saEmail);
    const puoToken = await login(puoEmail);

    const partyRes = await app.request(
      "/api/v1/parties",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${saToken}` },
        body: JSON.stringify({ name: "Civic Action Party", acronym: "CAP" }),
      },
      env,
    );
    expect(partyRes.status).toBe(201);
    const partyId = ((await partyRes.json()) as { data: { id: string } }).data.id;

    // Ward-scoped Councillor election stored under Local Government Election (DB CHECK constraint)
    const createEl = await app.request(
      "/api/v1/elections",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${saToken}` },
        body: JSON.stringify({
          name: "[SYNTHETIC TEST] 2026 Abaji Central Ward Councillor",
          electionType: "Local Government Election",
          electionDate: "2026-12-12",
          description: "Synthetic test ward councillor election",
          coverageLevel: "ward",
          coverage: [{ geoType: "ward", geoId: GEO.ward }],
          contests: [
            {
              name: "Abaji Central Ward Councillor",
              position: "Councillor",
              scopeLevel: "ward",
              partyIds: [partyId],
            },
          ],
        }),
      },
      env,
    );
    expect(createEl.status).toBe(201);
    const elData = ((await createEl.json()) as {
      data: { id: string; contests: Array<{ id: string }> };
    }).data;
    const contestId = elData.contests[0]!.id;

    await app.request(
      `/api/v1/elections/${elData.id}/open`,
      { method: "POST", headers: { authorization: `Bearer ${saToken}` } },
      env,
    );

    const submitRes = await app.request(
      "/api/v1/results",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${puoToken}` },
        body: JSON.stringify({
          electionId: elData.id,
          contestId,
          idempotencyKey: "abaji-ward-submit-1",
          voterStatistics: {
            registeredVoters: 400,
            accreditedVoters: 250,
            ballotPapersIssued: 240,
            unusedBallotPapers: 90,
            spoiltBallotPapers: 5,
            rejectedBallots: 5,
          },
          partyVotes: [{ partyId, votes: 140 }],
        }),
      },
      env,
    );
    expect(submitRes.status).toBe(201);

    // Before publication: search must not expose the polling unit
    const searchBefore = await app.request("/api/v1/public/search?q=Maikano", {}, env);
    const beforeBody = (await searchBefore.json()) as { data: { geography: unknown[] } };
    expect(beforeBody.data.geography).toHaveLength(0);

    // Publish contest
    const pubRes = await app.request(
      "/api/v1/publications",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${saToken}` },
        body: JSON.stringify({
          electionId: elData.id,
          contestId,
          includeReportingProgress: true,
          includePublicEvidence: false,
        }),
      },
      env,
    );
    expect(pubRes.status).toBe(201);

    // Verify public list classification, FCT Area Council naming, coverage, votes & defaultLocation
    const listRes = await app.request("/api/v1/public/elections?page=1&pageSize=20", {}, env);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      data: {
        portalStats: {
          publishedElections: number;
          publishedContests: number;
          distinctPublishedPollingUnits: number;
          publishedSubmissions: number;
          totalValidVotes: number;
        };
        items: Array<{
          id: string;
          summary: {
            electionCategory: string;
            scopeLabel: string;
            jurisdictionLabel: string;
            publishedPollingUnits: number;
            expectedPollingUnits: number;
            unpublishedPollingUnits: number;
            totalValidVotes: number;
            isSynthetic: boolean;
            defaultLocation: { level: string; wardId?: string | null };
          };
        }>;
      };
    };
    expect(listJson.data.portalStats.publishedElections).toBeGreaterThanOrEqual(1);
    expect(listJson.data.portalStats.distinctPublishedPollingUnits).toBeGreaterThanOrEqual(1);
    const item = listJson.data.items.find((e) => e.id === elData.id);
    expect(item).toBeTruthy();
    expect(item!.summary.electionCategory).toBe("Councillorship Election");
    expect(item!.summary.scopeLabel).toBe("Ward");
    expect(item!.summary.jurisdictionLabel).toContain("Area Council, FCT");
    expect(item!.summary.publishedPollingUnits).toBe(1);
    expect(item!.summary.expectedPollingUnits).toBe(2);
    expect(item!.summary.unpublishedPollingUnits).toBe(1);
    expect(item!.summary.totalValidVotes).toBe(140);
    expect(item!.summary.isSynthetic).toBe(true);
    expect(item!.summary.defaultLocation.level).toBe("ward");
    expect(item!.summary.defaultLocation.wardId).toBe(GEO.ward);

    // Search after publication finds published puA and NEVER leaks unpublished puB
    const searchAfter = await app.request("/api/v1/public/search?q=Ung.", {}, env);
    const afterBody = (await searchAfter.json()) as {
      data: { geography: Array<{ level: string; id: string; electionId: string; parentLabel?: string }> };
    };
    expect(
      afterBody.data.geography.some(
        (g) => g.level === "polling_unit" && g.id === GEO.puA && g.electionId === elData.id,
      ),
    ).toBe(true);
    expect(afterBody.data.geography.some((g) => g.id === GEO.puB)).toBe(false);
  });
});
