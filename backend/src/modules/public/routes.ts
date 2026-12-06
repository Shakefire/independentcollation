import { Hono } from "hono";
import { AppError } from "../../shared/errors";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";
import { getPartyLogoBytes } from "../parties/service";
import {
  authorizePublicEvidenceDownload,
  getPublicAggregate,
  getPublicElection,
  listPublicContests,
  listPublicElections,
  listPublicEvidence,
  publicSearch,
} from "./service";
import {
  contestParamsSchema,
  electionIdParamSchema,
  pollingUnitParamsSchema,
  publicListQuerySchema,
  publicResultsQuerySchema,
  publicSearchQuerySchema,
} from "./validation";

export const publicRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function withCacheHeaders(
  c: { header: (name: string, value: string) => void },
  cacheControl: string,
  updatedAt: string,
) {
  c.header("Cache-Control", cacheControl);
  c.header("ETag", `"pub-${updatedAt}"`);
  c.header("Vary", "Accept-Encoding");
}

publicRoutes.get("/elections", async (c) => {
  const query = parseQuery(publicListQuerySchema, {
    search: c.req.query("search") ?? undefined,
    electionType: c.req.query("electionType") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  const data = await listPublicElections(c.env.DB, query);
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  return ok(c, data);
});

publicRoutes.get("/elections/:electionId", async (c) => {
  const { electionId } = parseOrThrow(electionIdParamSchema, {
    electionId: c.req.param("electionId"),
  });
  const data = await getPublicElection(c.env.DB, electionId);
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  return ok(c, data);
});

publicRoutes.get("/elections/:electionId/contests", async (c) => {
  const { electionId } = parseOrThrow(electionIdParamSchema, {
    electionId: c.req.param("electionId"),
  });
  const data = await listPublicContests(c.env.DB, electionId);
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  return ok(c, data);
});

publicRoutes.get("/elections/:electionId/contests/:contestId/results", async (c) => {
  const params = parseOrThrow(contestParamsSchema, {
    electionId: c.req.param("electionId"),
    contestId: c.req.param("contestId"),
  });
  const query = parseQuery(publicResultsQuerySchema, {
    level: c.req.query("level") ?? undefined,
    regionId: c.req.query("regionId") ?? undefined,
    stateId: c.req.query("stateId") ?? undefined,
    lgaId: c.req.query("lgaId") ?? undefined,
    wardId: c.req.query("wardId") ?? undefined,
    pollingUnitId: c.req.query("pollingUnitId") ?? undefined,
  });
  const data = await getPublicAggregate(c.env.DB, params.electionId, params.contestId, query);
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  return ok(c, data);
});

publicRoutes.get(
  "/elections/:electionId/contests/:contestId/polling-units/:pollingUnitId/evidence",
  async (c) => {
    const params = parseOrThrow(pollingUnitParamsSchema, {
      electionId: c.req.param("electionId"),
      contestId: c.req.param("contestId"),
      pollingUnitId: c.req.param("pollingUnitId"),
    });
    const data = await listPublicEvidence(
      c.env.DB,
      params.electionId,
      params.contestId,
      params.pollingUnitId,
    );
    withCacheHeaders(c, data.cacheControl, data.updatedAt);
    return ok(c, data);
  },
);

publicRoutes.get("/evidence/:evidenceId/download", async (c) => {
  const evidenceId = c.req.param("evidenceId");
  if (!evidenceId) throw new AppError(400, "VALIDATION_ERROR", "evidenceId is required.");
  const authz = await authorizePublicEvidenceDownload(c.env, evidenceId);
  if (authz.downloadUrl) {
    c.header("Cache-Control", "private, no-store");
    return ok(c, {
      evidenceId: authz.evidenceId,
      contentType: authz.contentType,
      byteSize: authz.byteSize,
      checksumSha256: authz.checksumSha256,
      downloadPath: authz.downloadPath,
      downloadUrl: authz.downloadUrl,
      expiresAt: authz.expiresAt,
    });
  }
  const { getEvidenceObject } = await import("../evidence/storage");
  const object = await getEvidenceObject(c.env.EVIDENCE_BUCKET, authz.storageKey);
  if (!object) throw new AppError(404, "NOT_FOUND", "Evidence object is missing.");
  const bytes = await object.arrayBuffer();
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": authz.contentType,
      "cache-control": "private, no-store",
      "x-request-id": c.get("requestId"),
    },
  });
});

publicRoutes.get("/parties/:partyId/logo", async (c) => {
  const partyId = c.req.param("partyId");
  const file = await getPartyLogoBytes(c.env, partyId);
  return new Response(file.bytes, {
    status: 200,
    headers: {
      "content-type": file.contentType,
      "cache-control": "public, max-age=300, s-maxage=600",
      "x-content-type-options": "nosniff",
    },
  });
});

publicRoutes.get("/search", async (c) => {
  const query = parseQuery(publicSearchQuerySchema, {
    q: c.req.query("q") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  const data = await publicSearch(c.env.DB, query);
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  return ok(c, data);
});
