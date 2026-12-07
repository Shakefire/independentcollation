import type { SubmitResultRequest } from "@election/api-contracts";
import { Hono } from "hono";
import { authentication, requireRoles } from "../../middleware/authentication";
import { AppError } from "../../shared/errors";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";
import {
  correctSubmission,
  deleteSubmission,
  getSubmission,
  getSubmissionContext,
  listAdminSubmissions,
  listEligibleContests,
  listEligibleElections,
  listMySubmissions,
  listSubmissionHistory,
  submitResult,
} from "./service";
import {
  contestParamsSchema,
  correctResultSchema,
  deleteResultSchema,
  electionIdParamSchema,
  listAdminSubmissionsQuerySchema,
  listMySubmissionsQuerySchema,
  submissionIdParamSchema,
  submitResultSchema,
} from "./validation";

export const resultRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

resultRoutes.use("*", authentication);

resultRoutes.get("/eligible-elections", async (c) => {
  return ok(c, await listEligibleElections(c.env.DB, c.get("user")));
});

resultRoutes.get("/elections/:electionId/contests", async (c) => {
  const { electionId } = parseOrThrow(electionIdParamSchema, {
    electionId: c.req.param("electionId"),
  });
  return ok(c, await listEligibleContests(c.env.DB, c.get("user"), electionId));
});

resultRoutes.get("/elections/:electionId/contests/:contestId/context", async (c) => {
  const params = parseOrThrow(contestParamsSchema, {
    electionId: c.req.param("electionId"),
    contestId: c.req.param("contestId"),
  });
  return ok(
    c,
    await getSubmissionContext(c.env.DB, c.get("user"), params.electionId, params.contestId),
  );
});

resultRoutes.post("/", async (c) => {
  const raw = (await c.req.json()) as Record<string, unknown>;
  if (raw.pollingUnitId !== undefined) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Polling unit is derived from the authenticated officer; do not send pollingUnitId.",
    );
  }
  const body = parseOrThrow(submitResultSchema, raw) as SubmitResultRequest;
  const created = await submitResult(c.env.DB, c.get("user"), body);
  return ok(c, created, 201);
});

resultRoutes.get("/my-submissions", async (c) => {
  const query = parseQuery(listMySubmissionsQuerySchema, {
    electionId: c.req.query("electionId") ?? undefined,
    contestId: c.req.query("contestId") ?? undefined,
    status: c.req.query("status") ?? undefined,
    from: c.req.query("from") ?? undefined,
    to: c.req.query("to") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  return ok(c, await listMySubmissions(c.env.DB, c.get("user"), query));
});

resultRoutes.get(
  "/admin",
  requireRoles("SUPER_ADMIN", "STATE_ADMIN", "LGA_ADMIN", "WARD_SUPERVISOR"),
  async (c) => {
  const query = parseQuery(listAdminSubmissionsQuerySchema, {
    electionId: c.req.query("electionId") ?? undefined,
    contestId: c.req.query("contestId") ?? undefined,
    stateId: c.req.query("stateId") ?? undefined,
    lgaId: c.req.query("lgaId") ?? undefined,
    wardId: c.req.query("wardId") ?? undefined,
    pollingUnitId: c.req.query("pollingUnitId") ?? undefined,
    status: c.req.query("status") ?? undefined,
    search: c.req.query("search") ?? undefined,
    from: c.req.query("from") ?? undefined,
    to: c.req.query("to") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  return ok(c, await listAdminSubmissions(c.env.DB, c.get("user"), query));
  },
);

resultRoutes.get("/:submissionId/history", requireRoles("SUPER_ADMIN"), async (c) => {
  const { submissionId } = parseOrThrow(submissionIdParamSchema, {
    submissionId: c.req.param("submissionId"),
  });
  return ok(c, await listSubmissionHistory(c.env.DB, c.get("user"), submissionId));
});

resultRoutes.get("/:submissionId", async (c) => {
  const { submissionId } = parseOrThrow(submissionIdParamSchema, {
    submissionId: c.req.param("submissionId"),
  });
  return ok(c, await getSubmission(c.env.DB, c.get("user"), submissionId));
});

resultRoutes.post("/:submissionId/correct", requireRoles("SUPER_ADMIN"), async (c) => {
  const { submissionId } = parseOrThrow(submissionIdParamSchema, {
    submissionId: c.req.param("submissionId"),
  });
  const body = parseOrThrow(correctResultSchema, await c.req.json());
  return ok(c, await correctSubmission(c.env.DB, c.get("user"), submissionId, body));
});

resultRoutes.post("/:submissionId/delete", requireRoles("SUPER_ADMIN"), async (c) => {
  const { submissionId } = parseOrThrow(submissionIdParamSchema, {
    submissionId: c.req.param("submissionId"),
  });
  const body = parseOrThrow(deleteResultSchema, await c.req.json());
  return ok(c, await deleteSubmission(c.env.DB, c.get("user"), submissionId, body.reason));
});
