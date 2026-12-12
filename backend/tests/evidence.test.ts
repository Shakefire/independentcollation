import { env } from "cloudflare:test";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/client";
import {
  auditEvents,
  geoLgas,
  geoPollingUnits,
  geoStates,
  geoWards,
  submissionEvidence,
  users,
} from "../src/db/schema";
import { app } from "../src/index";
import { createUser } from "../src/modules/auth/service";
import { sha256Bytes } from "../src/modules/evidence/checksum";
import { processEvidenceVerificationJob } from "../src/modules/evidence/verification";

const password = "Test1234";

const GEO = {
  bauchi: "st-05",
  katagum: "lga-05-12",
  madara: "ward-05-12-04",
  madaraPu: "pu-05-12-04-001",
  lagos: "st-24",
  ikeja: "lga-24-01",
} as const;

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

const MP4_BYTES = Uint8Array.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x00, 0x01,
  0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x31, 0x00, 0x00, 0x00, 0x08, 0x66, 0x72, 0x65, 0x65,
]);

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
  return { token: body.data.accessToken, userId: body.data.user.id };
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
    name: `Evidence Election ${crypto.randomUUID().slice(0, 6)}`,
    electionType: "Presidential Election",
    electionDate: "2027-02-25",
    coverageLevel: "national",
    contests: [
      { name: "President", position: "President", scopeLevel: "national", partyIds },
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

async function submitResult(puoToken: string, electionId: string, contestId: string, partyId: string) {
  const response = await authJson("POST", "/api/v1/results", puoToken, {
    electionId,
    contestId,
    idempotencyKey: `idem-${crypto.randomUUID()}`,
    voterStatistics: {
      registeredVoters: 500,
      accreditedVoters: 400,
      ballotPapersIssued: 390,
      unusedBallotPapers: 10,
      spoiltBallotPapers: 5,
      rejectedBallots: 5,
    },
    partyVotes: [{ partyId, votes: 100 }],
  });
  expect(response.status).toBe(201);
  return response.json<{
    data: { id: string; evidenceVerified: boolean; evidenceStatus: string };
  }>();
}

async function authorizeUpload(
  token: string,
  submissionId: string,
  evidenceType: "EC8A_IMAGE" | "DECLARATION_VIDEO" | "SUPPORTING_DOCUMENT",
  bytes: Uint8Array,
  mime: string,
  filename: string,
  replacesEvidenceId?: string,
) {
  const checksum = await sha256Bytes(bytes);
  const response = await authJson("POST", "/api/v1/evidence/uploads", token, {
    submissionId,
    evidenceType,
    originalFilename: filename,
    declaredMimeType: mime,
    expectedSizeBytes: bytes.byteLength,
    expectedChecksumSha256: checksum,
    replacesEvidenceId,
  });
  return { response, checksum };
}

async function simulatePut(
  token: string,
  uploadId: string,
  uploadToken: string,
  bytes: Uint8Array,
  partNumber?: number,
) {
  return app.request(
    `/api/v1/evidence/uploads/${uploadId}/simulate-binding`,
    {
      method: "PUT",
      headers: {
        authorization: `Bearer ${token}`,
        "x-upload-token": uploadToken,
        ...(partNumber !== undefined ? { "x-part-number": String(partNumber) } : {}),
      },
      body: bytes,
    },
    env,
  );
}

async function completeUpload(
  token: string,
  uploadId: string,
  uploadToken: string,
  body: Record<string, unknown> = {},
) {
  return app.request(
    `/api/v1/evidence/uploads/${uploadId}/complete`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "x-upload-token": uploadToken,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
    env,
  );
}

describe("evidence media (presigned control plane)", () => {
  beforeEach(async () => {
    await seedSampleGeography();
  });

  it("documents direct-to-R2 requirements and rejects unauthenticated uploads", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const authed = await authJson("GET", "/api/v1/evidence/requirements", admin);
    expect(authed.status).toBe(200);
    const body = await authed.json<{
      data: {
        categories: Array<{
          evidenceType: string;
          required: boolean;
          uploadMethod: string;
          maxBytes: number;
        }>;
        notes: string[];
        recommendedPartBytes: number;
      };
    }>();
    expect(body.data.notes.some((n) => n.toLowerCase().includes("presigned"))).toBe(true);
    expect(body.data.recommendedPartBytes).toBe(8 * 1024 * 1024);
    const videoCategory = body.data.categories.find(
      (c) => c.evidenceType === "DECLARATION_VIDEO",
    );
    expect(videoCategory?.uploadMethod).toBe("MULTIPART");
    expect(videoCategory?.maxBytes).toBe(300 * 1024 * 1024);

    const anon = await app.request(
      "/api/v1/evidence/uploads",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          submissionId: crypto.randomUUID(),
          evidenceType: "EC8A_IMAGE",
          originalFilename: "a.png",
          declaredMimeType: "image/png",
          expectedSizeBytes: 10,
        }),
      },
      env,
    );
    expect(anon.status).toBe(401);

    // Legacy Worker byte-proxy routes must not exist.
    const legacy = await app.request(
      "/api/v1/evidence/uploads/x/content",
      { method: "PUT", headers: { authorization: `Bearer ${admin}` } },
      env,
    );
    expect([404, 405]).toContain(legacy.status);
  });

  it("authorizes direct/multipart transfers, verifies async, and marks evidence complete", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createParty(admin, "EV");
    const { electionId, contestId } = await createOpenElection(admin, [partyId]);
    const { token: puo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    const submitted = await submitResult(puo, electionId, contestId, partyId);
    expect(submitted.data.evidenceStatus).toBe("PENDING");

    const authImage = await authorizeUpload(
      puo,
      submitted.data.id,
      "EC8A_IMAGE",
      PNG_BYTES,
      "image/png",
      "ec8a.png",
    );
    expect(authImage.response.status).toBe(201);
    const imageAuth = await authImage.response.json<{
      data: {
        uploadId: string;
        uploadToken: string;
        uploadMethod: string;
        presignedPutUrl: string;
        bindingUploadSimulation: boolean;
        contentUploadPath: null;
      };
    }>();
    expect(imageAuth.data.uploadMethod).toBe("DIRECT");
    expect(imageAuth.data.presignedPutUrl).toBeTruthy();
    expect(imageAuth.data.contentUploadPath).toBeNull();
    expect(imageAuth.data.bindingUploadSimulation).toBe(true);

    const resumed = await authorizeUpload(
      puo,
      submitted.data.id,
      "EC8A_IMAGE",
      PNG_BYTES,
      "image/png",
      "ec8a.png",
    );
    expect(resumed.response.status).toBe(201);
    const resumedBody = await resumed.response.json<{
      data: {
        uploadId: string;
        uploadToken: string;
        putHeaders: Record<string, string> | null;
      };
    }>();
    expect(resumedBody.data.uploadId).toBe(imageAuth.data.uploadId);
    expect(resumedBody.data.uploadToken).not.toBe(imageAuth.data.uploadToken);
    expect(resumedBody.data.putHeaders?.["content-length"]).toBe(String(PNG_BYTES.byteLength));

    expect(
      (await simulatePut(puo, resumedBody.data.uploadId, resumedBody.data.uploadToken, PNG_BYTES))
        .status,
    ).toBe(200);

    const completeImage = await completeUpload(
      puo,
      resumedBody.data.uploadId,
      resumedBody.data.uploadToken,
    );
    expect(completeImage.status).toBe(200);
    const imageBody = await completeImage.json<{
      data: {
        uploadStatus: string;
        verificationJobId: string;
      };
    }>();
    expect(imageBody.data.uploadStatus).toBe("VERIFYING");
    expect(imageBody.data.verificationJobId).toBeTruthy();
    const whileVerifying = await authorizeUpload(
      puo,
      submitted.data.id,
      "EC8A_IMAGE",
      PNG_BYTES,
      "image/png",
      "ec8a.png",
    );
    expect(whileVerifying.response.status).toBe(409);
    await processEvidenceVerificationJob(env, imageBody.data.verificationJobId);

    const mid = await authJson("GET", `/api/v1/results/${submitted.data.id}`, puo);
    const midBody = await mid.json<{ data: { evidenceVerified: boolean } }>();
    expect(midBody.data.evidenceVerified).toBe(false);

    const authVideo = await authorizeUpload(
      puo,
      submitted.data.id,
      "DECLARATION_VIDEO",
      MP4_BYTES,
      "video/mp4",
      "declaration.mp4",
    );
    expect(authVideo.response.status).toBe(201);
    const videoAuth = await authVideo.response.json<{
      data: {
        uploadId: string;
        uploadToken: string;
        multipartUploadId: string;
        uploadMethod: string;
      };
    }>();
    expect(videoAuth.data.uploadMethod).toBe("MULTIPART");
    expect(videoAuth.data.multipartUploadId).toBeTruthy();

    const partsAuth = await app.request(
      `/api/v1/evidence/uploads/${videoAuth.data.uploadId}/parts`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${puo}`,
          "x-upload-token": videoAuth.data.uploadToken,
          "content-type": "application/json",
        },
        body: JSON.stringify({ partNumbers: [1] }),
      },
      env,
    );
    expect(partsAuth.status).toBe(200);
    const partsBody = await partsAuth.json<{
      data: { parts: Array<{ partNumber: number; uploadUrl: string }> };
    }>();
    expect(partsBody.data.parts[0]?.uploadUrl).toContain("binding-simulate://");

    const partPut = await simulatePut(
      puo,
      videoAuth.data.uploadId,
      videoAuth.data.uploadToken,
      MP4_BYTES,
      1,
    );
    expect(partPut.status).toBe(200);
    const partPutBody = await partPut.json<{ data: { etag: string } }>();

    const completeVideo = await completeUpload(
      puo,
      videoAuth.data.uploadId,
      videoAuth.data.uploadToken,
      { parts: [{ partNumber: 1, etag: partPutBody.data.etag }] },
    );
    expect(completeVideo.status).toBe(200);
    const videoBody = await completeVideo.json<{ data: { verificationJobId: string } }>();
    await processEvidenceVerificationJob(env, videoBody.data.verificationJobId);

    const done = await authJson("GET", `/api/v1/results/${submitted.data.id}`, puo);
    const doneBody = await done.json<{
      data: { evidenceVerified: boolean; evidenceStatus: string };
    }>();
    expect(doneBody.data.evidenceVerified).toBe(true);
    expect(doneBody.data.evidenceStatus).toBe("COMPLETE");

    const audits = await createDb(env.DB)
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "evidence.verified"));
    expect(audits.length).toBeGreaterThanOrEqual(2);
  });

  it("enforces ownership, rejects bad types/sizes/checksums, and blocks PUO delete", async () => {
    const { token: admin } = await loginAs(["SUPER_ADMIN"]);
    const partyId = await createParty(admin, "OW");
    const { electionId, contestId } = await createOpenElection(admin, [partyId]);
    const { token: puo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    const { token: otherPuo } = await loginAs(["POLLING_UNIT_OFFICER"], {
      stateId: GEO.bauchi,
      lgaId: GEO.katagum,
      wardId: GEO.madara,
      pollingUnitId: GEO.madaraPu,
    });
    const submitted = await submitResult(puo, electionId, contestId, partyId);

    const cross = await authorizeUpload(
      otherPuo,
      submitted.data.id,
      "EC8A_IMAGE",
      PNG_BYTES,
      "image/png",
      "ec8a.png",
    );
    expect(cross.response.status).toBe(403);

    const badType = await authJson("POST", "/api/v1/evidence/uploads", puo, {
      submissionId: submitted.data.id,
      evidenceType: "EC8A_IMAGE",
      originalFilename: "ec8a.exe",
      declaredMimeType: "image/png",
      expectedSizeBytes: PNG_BYTES.byteLength,
    });
    expect(badType.status).toBe(400);

    const tooBig = await authJson("POST", "/api/v1/evidence/uploads", puo, {
      submissionId: submitted.data.id,
      evidenceType: "EC8A_IMAGE",
      originalFilename: "ec8a.png",
      declaredMimeType: "image/png",
      expectedSizeBytes: 20 * 1024 * 1024,
    });
    expect(tooBig.status).toBe(400);

    const videoTooBig = await authJson("POST", "/api/v1/evidence/uploads", puo, {
      submissionId: submitted.data.id,
      evidenceType: "DECLARATION_VIDEO",
      originalFilename: "decl.mp4",
      declaredMimeType: "video/mp4",
      expectedSizeBytes: 300 * 1024 * 1024 + 1,
    });
    expect(videoTooBig.status).toBe(400);

    const auth = await authorizeUpload(
      puo,
      submitted.data.id,
      "EC8A_IMAGE",
      JPEG_BYTES,
      "image/jpeg",
      "ec8a.jpg",
    );
    const authBody = await auth.response.json<{
      data: { uploadId: string; uploadToken: string; evidenceId: string };
    }>();
    await simulatePut(puo, authBody.data.uploadId, authBody.data.uploadToken, JPEG_BYTES);

    const badChecksum = await completeUpload(
      puo,
      authBody.data.uploadId,
      authBody.data.uploadToken,
      { checksumSha256: createHash("sha256").update("nope").digest("hex") },
    );
    expect(badChecksum.status).toBe(200);
    const badBody = await badChecksum.json<{ data: { verificationJobId: string } }>();
    const verifyResult = await processEvidenceVerificationJob(env, badBody.data.verificationJobId);
    expect(verifyResult.ok).toBe(false);
    expect(verifyResult.permanent).toBe(true);

    const failedRow = await createDb(env.DB)
      .select()
      .from(submissionEvidence)
      .where(eq(submissionEvidence.id, authBody.data.evidenceId));
    expect(failedRow[0]?.uploadStatus).toBe("FAILED");

    const retry = await authorizeUpload(
      puo,
      submitted.data.id,
      "EC8A_IMAGE",
      JPEG_BYTES,
      "image/jpeg",
      "ec8a-retry.jpg",
      authBody.data.evidenceId,
    );
    expect(retry.response.status).toBe(201);
    const retryBody = await retry.response.json<{
      data: { uploadId: string; uploadToken: string; evidenceId: string };
    }>();
    await simulatePut(puo, retryBody.data.uploadId, retryBody.data.uploadToken, JPEG_BYTES);
    const okComplete = await completeUpload(
      puo,
      retryBody.data.uploadId,
      retryBody.data.uploadToken,
    );
    const okBody = await okComplete.json<{ data: { verificationJobId: string } }>();
    await processEvidenceVerificationJob(env, okBody.data.verificationJobId);

    const puoDelete = await authJson(
      "POST",
      `/api/v1/evidence/${retryBody.data.evidenceId}/delete`,
      puo,
      { reason: "trying to delete verified" },
    );
    expect(puoDelete.status).toBe(403);

    const otherView = await authJson(
      "GET",
      `/api/v1/evidence/${retryBody.data.evidenceId}`,
      otherPuo,
    );
    expect(otherView.status).toBe(403);

    const download = await app.request(
      `/api/v1/evidence/${retryBody.data.evidenceId}/download`,
      { headers: { authorization: `Bearer ${puo}` } },
      env,
    );
    expect(download.status).toBe(200);
  });
});
