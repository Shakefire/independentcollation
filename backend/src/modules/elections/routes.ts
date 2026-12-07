import { Hono } from "hono";
import { authentication, requireRoles } from "../../middleware/authentication";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";
import {
  addContest,
  closeElection,
  createElection,
  deleteContest,
  deleteDraftElection,
  getElection,
  listElections,
  openElection,
  reopenElection,
  replaceContestCoverage,
  replaceContestParties,
  replaceElectionCoverage,
  updateContest,
  updateElection,
} from "./service";
import {
  contestIdParamSchema,
  createContestSchema,
  createElectionSchema,
  electionIdParamSchema,
  listElectionsQuerySchema,
  reopenElectionSchema,
  replaceContestCoverageSchema,
  replaceContestPartiesSchema,
  replaceCoverageSchema,
  updateContestSchema,
  updateElectionSchema,
} from "./validation";

export const electionRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

electionRoutes.use("*", authentication);

electionRoutes.get("/", async (c) => {
  const query = parseQuery(listElectionsQuerySchema, {
    search: c.req.query("search") ?? undefined,
    status: c.req.query("status") ?? undefined,
    electionType: c.req.query("electionType") ?? undefined,
    year: c.req.query("year") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  return ok(c, await listElections(c.env.DB, query, c.get("user")));
});

electionRoutes.get("/:id", async (c) => {
  const { id } = parseOrThrow(electionIdParamSchema, { id: c.req.param("id") });
  return ok(c, await getElection(c.env.DB, id, c.get("user")));
});

electionRoutes.post("/", requireRoles("SUPER_ADMIN"), async (c) => {
  const body = parseOrThrow(createElectionSchema, await c.req.json());
  const election = await createElection(c.env.DB, c.get("userId"), body);
  return ok(c, election, 201);
});

electionRoutes.patch("/:id", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(electionIdParamSchema, { id: c.req.param("id") });
  const body = parseOrThrow(updateElectionSchema, await c.req.json());
  return ok(c, await updateElection(c.env.DB, c.get("userId"), id, body));
});

electionRoutes.put("/:id/coverage", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(electionIdParamSchema, { id: c.req.param("id") });
  const body = parseOrThrow(replaceCoverageSchema, await c.req.json());
  return ok(c, await replaceElectionCoverage(c.env.DB, c.get("userId"), id, body));
});

electionRoutes.post("/:id/contests", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(electionIdParamSchema, { id: c.req.param("id") });
  const body = parseOrThrow(createContestSchema, await c.req.json());
  const contest = await addContest(c.env.DB, c.get("userId"), id, body);
  return ok(c, contest, 201);
});

electionRoutes.patch("/:id/contests/:contestId", requireRoles("SUPER_ADMIN"), async (c) => {
  const params = parseOrThrow(contestIdParamSchema, {
    id: c.req.param("id"),
    contestId: c.req.param("contestId"),
  });
  const body = parseOrThrow(updateContestSchema, await c.req.json());
  return ok(
    c,
    await updateContest(c.env.DB, c.get("userId"), params.id, params.contestId, body),
  );
});

electionRoutes.put("/:id/contests/:contestId/coverage", requireRoles("SUPER_ADMIN"), async (c) => {
  const params = parseOrThrow(contestIdParamSchema, {
    id: c.req.param("id"),
    contestId: c.req.param("contestId"),
  });
  const body = parseOrThrow(replaceContestCoverageSchema, await c.req.json());
  return ok(
    c,
    await replaceContestCoverage(
      c.env.DB,
      c.get("userId"),
      params.id,
      params.contestId,
      body.coverage,
    ),
  );
});

electionRoutes.put("/:id/contests/:contestId/parties", requireRoles("SUPER_ADMIN"), async (c) => {
  const params = parseOrThrow(contestIdParamSchema, {
    id: c.req.param("id"),
    contestId: c.req.param("contestId"),
  });
  const body = parseOrThrow(replaceContestPartiesSchema, await c.req.json());
  return ok(
    c,
    await replaceContestParties(
      c.env.DB,
      c.get("userId"),
      params.id,
      params.contestId,
      body.partyIds,
    ),
  );
});

electionRoutes.delete("/:id/contests/:contestId", requireRoles("SUPER_ADMIN"), async (c) => {
  const params = parseOrThrow(contestIdParamSchema, {
    id: c.req.param("id"),
    contestId: c.req.param("contestId"),
  });
  await deleteContest(c.env.DB, c.get("userId"), params.id, params.contestId);
  return ok(c, { deleted: true });
});

electionRoutes.post("/:id/open", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(electionIdParamSchema, { id: c.req.param("id") });
  return ok(c, await openElection(c.env.DB, c.get("userId"), id));
});

electionRoutes.post("/:id/close", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(electionIdParamSchema, { id: c.req.param("id") });
  return ok(c, await closeElection(c.env.DB, c.get("userId"), id));
});

electionRoutes.post("/:id/reopen", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(electionIdParamSchema, { id: c.req.param("id") });
  const body = parseOrThrow(reopenElectionSchema, await c.req.json());
  return ok(c, await reopenElection(c.env.DB, c.get("userId"), id, body.reason));
});

electionRoutes.delete("/:id", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(electionIdParamSchema, { id: c.req.param("id") });
  await deleteDraftElection(c.env.DB, c.get("userId"), id);
  return ok(c, { deleted: true });
});
