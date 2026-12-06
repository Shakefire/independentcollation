import { Hono } from "hono";
import { authentication } from "../../middleware/authentication";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";
import {
  activateManagedUser,
  createManagedUser,
  deactivateManagedUser,
  deleteManagedUser,
  getManagedUser,
  getManagedUserStats,
  listManagedUsers,
  resetManagedUserPassword,
  restoreManagedUser,
  suspendManagedUser,
  undeleteManagedUser,
  updateManagedUser,
} from "./service";
import {
  createManagedUserSchema,
  listManagedUsersQuerySchema,
  updateManagedUserSchema,
  userIdParamSchema,
} from "./validation";

export const userAdminRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

userAdminRoutes.use("*", authentication);

userAdminRoutes.get("/", async (c) => {
  const query = parseQuery(listManagedUsersQuerySchema, {
    search: c.req.query("search") ?? undefined,
    role: c.req.query("role") ?? undefined,
    status: c.req.query("status") ?? undefined,
    stateId: c.req.query("stateId") ?? undefined,
    lgaId: c.req.query("lgaId") ?? undefined,
    wardId: c.req.query("wardId") ?? undefined,
    pollingUnitId: c.req.query("pollingUnitId") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  return ok(c, await listManagedUsers(c.env.DB, c.get("user"), query));
});

userAdminRoutes.get("/stats", async (c) => {
  return ok(c, await getManagedUserStats(c.env.DB, c.get("user")));
});

userAdminRoutes.get("/:id", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  return ok(c, await getManagedUser(c.env.DB, c.get("user"), id));
});

userAdminRoutes.post("/", async (c) => {
  const body = parseOrThrow(createManagedUserSchema, await c.req.json());
  const created = await createManagedUser(c.env.DB, c.get("user"), body);
  return ok(c, created, 201);
});

userAdminRoutes.patch("/:id", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  const body = parseOrThrow(updateManagedUserSchema, await c.req.json());
  return ok(c, await updateManagedUser(c.env.DB, c.get("user"), id, body));
});

userAdminRoutes.post("/:id/activate", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  return ok(c, await activateManagedUser(c.env.DB, c.get("user"), id));
});

userAdminRoutes.post("/:id/deactivate", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  return ok(c, await deactivateManagedUser(c.env.DB, c.get("user"), id));
});

userAdminRoutes.post("/:id/suspend", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  return ok(c, await suspendManagedUser(c.env.DB, c.get("user"), id));
});

userAdminRoutes.post("/:id/restore", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  return ok(c, await restoreManagedUser(c.env.DB, c.get("user"), id));
});

userAdminRoutes.post("/:id/delete", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  return ok(c, await deleteManagedUser(c.env.DB, c.get("user"), id));
});

userAdminRoutes.post("/:id/undelete", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  return ok(c, await undeleteManagedUser(c.env.DB, c.get("user"), id));
});

userAdminRoutes.post("/:id/reset-password", async (c) => {
  const { id } = parseOrThrow(userIdParamSchema, { id: c.req.param("id") });
  return ok(c, await resetManagedUserPassword(c.env.DB, c.get("user"), id));
});
