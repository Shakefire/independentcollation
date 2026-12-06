import { Hono } from "hono";
import { authentication } from "../../middleware/authentication";
import { requireRoles } from "../../middleware/authorization";
import { parseOrThrow } from "../../shared/validation";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { collationOutstanding, collationSummary } from "./service";
import { collationOutstandingSchema, collationSummarySchema } from "./validation";

export const collationRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

collationRoutes.use("*", authentication, requireRoles("SUPER_ADMIN"));

collationRoutes.get("/summary", async (c) => {
  const query = parseOrThrow(collationSummarySchema, {
    electionId: c.req.query("electionId"),
    contestId: c.req.query("contestId"),
    level: c.req.query("level") ?? "national",
    regionId: c.req.query("regionId") || undefined,
    stateId: c.req.query("stateId") || undefined,
    lgaId: c.req.query("lgaId") || undefined,
    wardId: c.req.query("wardId") || undefined,
    pollingUnitId: c.req.query("pollingUnitId") || undefined,
  });
  return ok(c, await collationSummary(c.env.DB, query));
});

collationRoutes.get("/outstanding", async (c) => {
  const query = parseOrThrow(collationOutstandingSchema, {
    electionId: c.req.query("electionId"),
    contestId: c.req.query("contestId"),
    stateId: c.req.query("stateId") || undefined,
    lgaId: c.req.query("lgaId") || undefined,
    wardId: c.req.query("wardId") || undefined,
    page: c.req.query("page") ?? "1",
    pageSize: c.req.query("pageSize") ?? "50",
  });
  return ok(c, await collationOutstanding(c.env.DB, query));
});
