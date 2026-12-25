import { Hono } from "hono";
import { coalesce, readMemory, writeMemory } from "../../shared/coalesce";
import { AppError } from "../../shared/errors";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";
import { getPartyLogoBytes } from "../parties/service";
import {
  getLatestAndroidApkObject,
  readLatestAndroidManifest,
} from "../app-releases/service";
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

const PUBLIC_LIST_CACHE_TTL_MS = 20_000;
const PUBLIC_STAMP_CACHE_TTL_MS = 20_000;
const PUBLIC_RESULT_CACHE_TTL_MS = 60_000;

function isTransientD1Overload(err: unknown): boolean {
  if (err instanceof AppError) return false;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes("d1") ||
    msg.includes("overload") ||
    msg.includes("busy") ||
    msg.includes("locked") ||
    msg.includes("timeout") ||
    msg.includes("reset")
  );
}

async function withReadRetry<T>(load: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await load();
    } catch (err) {
      if (attempt >= maxRetries || !isTransientD1Overload(err)) {
        throw err;
      }
      attempt += 1;
      const delayMs = 80 * attempt + Math.floor(Math.random() * 120);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

function withCacheHeaders(
  c: { header: (name: string, value: string) => void },
  cacheControl: string,
  updatedAt: string,
) {
  c.header("Cache-Control", cacheControl);
  c.header("ETag", `"pub-${updatedAt}"`);
  c.header("Vary", "Accept-Encoding, Origin");
}

async function readPublishedContestStamp(
  database: D1Database,
  electionId: string,
  contestId: string,
): Promise<{ published: boolean; updatedAt: string; stamp: string }> {
  const row = await database
    .prepare(
      `SELECT
         p.updated_at AS pub_updated_at,
         (
           SELECT COUNT(*) || ':' || COALESCE(SUM(rs.version), 0) || ':' || COALESCE(MAX(rs.updated_at), '')
           FROM result_submissions rs
           WHERE rs.election_id = p.election_id
             AND rs.contest_id = p.contest_id
             AND rs.status IN ('SUBMITTED', 'CORRECTED')
         ) AS submission_stamp
       FROM result_publications p
       WHERE p.election_id = ? AND p.contest_id = ? AND p.status = 'PUBLISHED'
       LIMIT 1`,
    )
    .bind(electionId, contestId)
    .first<{ pub_updated_at: string; submission_stamp: string | null }>();
  if (!row) {
    return { published: false, updatedAt: "", stamp: "" };
  }
  return {
    published: true,
    updatedAt: row.pub_updated_at,
    stamp: row.submission_stamp ?? "0:0:",
  };
}

async function getCachedOrCoalesced<T>(
  edgeCache: boolean,
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<{ value: T; cacheState: "hit" | "miss" }> {
  if (!edgeCache) {
    return { value: await coalesce(key, load), cacheState: "miss" };
  }
  const hit = readMemory<T>(key);
  if (hit !== null) {
    return { value: hit, cacheState: "hit" };
  }
  const value = await coalesce(key, async () => {
    const again = readMemory<T>(key);
    if (again !== null) return again;
    const fresh = await withReadRetry(load);
    writeMemory(key, fresh, ttlMs);
    return fresh;
  });
  return { value, cacheState: "miss" };
}

publicRoutes.get("/elections", async (c) => {
  const query = parseQuery(publicListQuerySchema, {
    search: c.req.query("search") ?? undefined,
    electionType: c.req.query("electionType") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  const edgeCache = c.env.ENVIRONMENT === "production";
  const key = `public-elections|${query.search ?? ""}|${query.electionType ?? ""}|${query.page}|${query.pageSize}`;
  const { value: data, cacheState } = await getCachedOrCoalesced(
    edgeCache,
    key,
    PUBLIC_LIST_CACHE_TTL_MS,
    () => listPublicElections(c.env.DB, query, { edgeCache }),
  );
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  c.header("x-cache", cacheState);
  return ok(c, data);
});

publicRoutes.get("/elections/:electionId", async (c) => {
  const { electionId } = parseOrThrow(electionIdParamSchema, {
    electionId: c.req.param("electionId"),
  });
  const edgeCache = c.env.ENVIRONMENT === "production";
  const { value: data, cacheState } = await getCachedOrCoalesced(
    edgeCache,
    `public-election|${electionId}`,
    PUBLIC_LIST_CACHE_TTL_MS,
    () => getPublicElection(c.env.DB, electionId, { edgeCache }),
  );
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  c.header("x-cache", cacheState);
  return ok(c, data);
});

publicRoutes.get("/elections/:electionId/contests", async (c) => {
  const { electionId } = parseOrThrow(electionIdParamSchema, {
    electionId: c.req.param("electionId"),
  });
  const edgeCache = c.env.ENVIRONMENT === "production";
  const { value: data, cacheState } = await getCachedOrCoalesced(
    edgeCache,
    `public-contests|${electionId}`,
    PUBLIC_LIST_CACHE_TTL_MS,
    () => listPublicContests(c.env.DB, electionId, { edgeCache }),
  );
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  c.header("x-cache", cacheState);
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
  const edgeCache = c.env.ENVIRONMENT === "production";
  let cacheState: "hit" | "miss" = "miss";
  const data = edgeCache
    ? await (async () => {
        const stampKey = `pub-stamp|${params.electionId}|${params.contestId}`;
        const { value: stampInfo } = await getCachedOrCoalesced(
          true,
          stampKey,
          PUBLIC_STAMP_CACHE_TTL_MS,
          () => readPublishedContestStamp(c.env.DB, params.electionId, params.contestId),
        );
        if (!stampInfo.published) {
          throw new AppError(404, "NOT_PUBLISHED", "This contest is not publicly published.");
        }
        const key = [
          "public-results",
          params.electionId,
          params.contestId,
          query.level,
          query.regionId ?? "",
          query.stateId ?? "",
          query.lgaId ?? "",
          query.wardId ?? "",
          query.pollingUnitId ?? "",
          stampInfo.updatedAt,
          stampInfo.stamp,
        ].join("|");
        const hit = readMemory<Awaited<ReturnType<typeof getPublicAggregate>>>(key);
        if (hit) {
          cacheState = "hit";
          return hit;
        }
        return coalesce(key, async () => {
          const again = readMemory<Awaited<ReturnType<typeof getPublicAggregate>>>(key);
          if (again) {
            cacheState = "hit";
            return again;
          }
          const fresh = await withReadRetry(() =>
            getPublicAggregate(
              c.env.DB,
              params.electionId,
              params.contestId,
              query,
              { edgeCache: true },
            ),
          );
          writeMemory(key, fresh, PUBLIC_RESULT_CACHE_TTL_MS);
          return fresh;
        });
      })()
    : await getPublicAggregate(c.env.DB, params.electionId, params.contestId, query);
  withCacheHeaders(c, data.cacheControl, data.updatedAt);
  c.header("x-cache", cacheState);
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
  if (c.req.query("redirect") === "1" && authz.downloadUrl) {
    return new Response(null, {
      status: 302,
      headers: {
        location: authz.downloadUrl,
        "cache-control": "private, no-store",
        "access-control-allow-origin": "*",
        "x-request-id": c.get("requestId"),
      },
    });
  }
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

/** Metadata for the approved Android field APK (no binary). */
publicRoutes.get("/app/android/latest", async (c) => {
  const manifest = await readLatestAndroidManifest(c.env);
  c.header("Cache-Control", "public, max-age=60, must-revalidate");
  return ok(c, {
    ...manifest,
    downloadPath: "/api/v1/public/app/android/latest/download",
    downloadFileName: "Independent-Collation.apk",
    platformNote:
      "This APK is intended for Android phones. You can download it on desktop, then transfer it to an Android device.",
  });
});

/** Streams the approved Android field APK from private R2. */
publicRoutes.get("/app/android/latest/download", async (c) => {
  const manifest = await readLatestAndroidManifest(c.env);
  const object = await getLatestAndroidApkObject(c.env);
  const headers = new Headers();
  headers.set("content-type", "application/vnd.android.package-archive");
  headers.set(
    "content-disposition",
    'attachment; filename="Independent-Collation.apk"',
  );
  headers.set("cache-control", "public, max-age=300, must-revalidate");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-apk-package-id", manifest.packageId);
  headers.set("x-apk-version-name", manifest.versionName);
  headers.set("x-apk-sha256", manifest.sha256);
  headers.set("x-request-id", c.get("requestId"));
  if (typeof object.size === "number") {
    headers.set("content-length", String(object.size));
  }
  if (object.httpEtag) {
    headers.set("etag", object.httpEtag);
  }
  return new Response(object.body, { status: 200, headers });
});
