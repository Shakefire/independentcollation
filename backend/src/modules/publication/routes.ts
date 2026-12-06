import { Hono } from "hono";
import { authentication, requireRoles } from "../../middleware/authentication";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";
import {
  getPublication,
  getPublicationEligibility,
  listPublications,
  publishContest,
  updatePublication,
  withdrawPublication,
} from "./service";
import {
  createPublicationSchema,
  listPublicationsQuerySchema,
  publicationIdParamSchema,
  updatePublicationSchema,
  withdrawPublicationSchema,
} from "./validation";

export const publicationRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

publicationRoutes.use("*", authentication);
publicationRoutes.use("*", requireRoles("SUPER_ADMIN"));

publicationRoutes.get("/", async (c) => {
  const query = parseQuery(listPublicationsQuerySchema, {
    electionId: c.req.query("electionId") ?? undefined,
    contestId: c.req.query("contestId") ?? undefined,
    status: c.req.query("status") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  return ok(c, await listPublications(c.env.DB, c.get("user"), query));
});

publicationRoutes.get("/eligibility", async (c) => {
  const electionId = c.req.query("electionId");
  const contestId = c.req.query("contestId");
  if (!electionId || !contestId) {
    return ok(c, {
      eligible: false,
      blockers: ["electionId and contestId are required."],
    });
  }
  return ok(
    c,
    await getPublicationEligibility(c.env.DB, c.get("user"), electionId, contestId),
  );
});

publicationRoutes.get("/:id", async (c) => {
  const { id } = parseOrThrow(publicationIdParamSchema, { id: c.req.param("id") });
  return ok(c, await getPublication(c.env.DB, c.get("user"), id));
});

publicationRoutes.post("/", async (c) => {
  const body = parseOrThrow(createPublicationSchema, await c.req.json());
  return ok(c, await publishContest(c.env.DB, c.get("user"), body), 201);
});

publicationRoutes.post("/:id/update", async (c) => {
  const { id } = parseOrThrow(publicationIdParamSchema, { id: c.req.param("id") });
  const body = parseOrThrow(updatePublicationSchema, await c.req.json());
  return ok(c, await updatePublication(c.env.DB, c.get("user"), id, body));
});

publicationRoutes.post("/:id/withdraw", async (c) => {
  const { id } = parseOrThrow(publicationIdParamSchema, { id: c.req.param("id") });
  const body = parseOrThrow(withdrawPublicationSchema, await c.req.json());
  return ok(c, await withdrawPublication(c.env.DB, c.get("user"), id, body.reason));
});
