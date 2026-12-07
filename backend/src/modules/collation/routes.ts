import { Hono } from "hono";
import { authentication } from "../../middleware/authentication";
import { requireRoles } from "../../middleware/authorization";
import { clampGeoFilterToActor } from "../../shared/jurisdiction-scope";
import { parseOrThrow } from "../../shared/validation";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { collationBreakdown, collationOutstanding, collationSummary } from "./service";
import {
  collationBreakdownSchema,
  collationOutstandingSchema,
  collationSummarySchema,
} from "./validation";

export const collationRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

collationRoutes.use(
  "*",
  authentication,
  requireRoles("SUPER_ADMIN", "STATE_ADMIN", "LGA_ADMIN", "WARD_SUPERVISOR"),
);

collationRoutes.get("/summary", async (c) => {
  const actor = c.get("user");
  const raw = parseOrThrow(collationSummarySchema, {
    electionId: c.req.query("electionId"),
    contestId: c.req.query("contestId"),
    level: c.req.query("level") ?? "national",
    regionId: c.req.query("regionId") || undefined,
    stateId: c.req.query("stateId") || undefined,
    lgaId: c.req.query("lgaId") || undefined,
    wardId: c.req.query("wardId") || undefined,
    pollingUnitId: c.req.query("pollingUnitId") || undefined,
  });
  const scoped = clampGeoFilterToActor(actor, raw);
  return ok(
    c,
    await collationSummary(c.env.DB, {
      electionId: raw.electionId,
      contestId: raw.contestId,
      level: scoped.level ?? raw.level,
      regionId: scoped.regionId,
      stateId: scoped.stateId,
      lgaId: scoped.lgaId,
      wardId: scoped.wardId,
      pollingUnitId: scoped.pollingUnitId,
    }),
  );
});

collationRoutes.get("/outstanding", async (c) => {
  const actor = c.get("user");
  const raw = parseOrThrow(collationOutstandingSchema, {
    electionId: c.req.query("electionId"),
    contestId: c.req.query("contestId"),
    stateId: c.req.query("stateId") || undefined,
    lgaId: c.req.query("lgaId") || undefined,
    wardId: c.req.query("wardId") || undefined,
    page: c.req.query("page") ?? "1",
    pageSize: c.req.query("pageSize") ?? "50",
  });
  const scoped = clampGeoFilterToActor(actor, raw);
  return ok(
    c,
    await collationOutstanding(c.env.DB, {
      electionId: raw.electionId,
      contestId: raw.contestId,
      stateId: scoped.stateId,
      lgaId: scoped.lgaId,
      wardId: scoped.wardId,
      page: raw.page,
      pageSize: raw.pageSize,
    }),
  );
});

collationRoutes.get("/breakdown", async (c) => {
  const actor = c.get("user");
  const raw = parseOrThrow(collationBreakdownSchema, {
    electionId: c.req.query("electionId"),
    contestId: c.req.query("contestId"),
    parentLevel: c.req.query("parentLevel"),
    stateId: c.req.query("stateId") || undefined,
    lgaId: c.req.query("lgaId") || undefined,
    wardId: c.req.query("wardId") || undefined,
    page: c.req.query("page") ?? "1",
    pageSize: c.req.query("pageSize") ?? "100",
  });
  const scoped = clampGeoFilterToActor(actor, raw);
  return ok(
    c,
    await collationBreakdown(c.env.DB, {
      electionId: raw.electionId,
      contestId: raw.contestId,
      parentLevel: raw.parentLevel,
      stateId: scoped.stateId,
      lgaId: scoped.lgaId,
      wardId: scoped.wardId,
      page: raw.page,
      pageSize: raw.pageSize,
    }),
  );
});
