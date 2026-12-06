import { Hono } from "hono";
import { authentication, requireRoles } from "../../middleware/authentication";
import { AppError } from "../../shared/errors";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";
import {
  createLga,
  createPollingUnit,
  createState,
  createWard,
  exportGeography,
  listLgas,
  listPollingUnits,
  listStates,
  listWards,
  updateLga,
  updatePollingUnit,
  updateState,
  updateWard,
} from "./service";
import {
  createLgaSchema,
  createPollingUnitSchema,
  createStateSchema,
  createWardSchema,
  geographyExportQuerySchema,
  geoIdSchema,
  updateLgaSchema,
  updatePollingUnitSchema,
  updateStateSchema,
  updateWardSchema,
} from "./validation";

export const geographyRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

geographyRoutes.use("*", authentication);

geographyRoutes.get("/export", requireRoles("SUPER_ADMIN"), async (c) => {
  const query = parseQuery(geographyExportQuerySchema, {
    format: c.req.query("format") ?? undefined,
    level: c.req.query("level") ?? undefined,
    parentId: c.req.query("parentId") ?? undefined,
  });
  const file = await exportGeography(c.env.DB, query);
  return new Response(file.body, {
    status: 200,
    headers: {
      "content-type": file.contentType,
      "content-disposition": `attachment; filename="${file.filename}"`,
      "cache-control": "no-store",
    },
  });
});

geographyRoutes.get("/states", async (c) => {
  const items = await listStates(c.env.DB, c.get("user"));
  return ok(c, { items });
});

geographyRoutes.post("/states", requireRoles("SUPER_ADMIN"), async (c) => {
  const body = parseOrThrow(createStateSchema, await c.req.json());
  return ok(c, await createState(c.env.DB, c.get("userId"), body), 201);
});

geographyRoutes.patch("/states/:id", requireRoles("SUPER_ADMIN"), async (c) => {
  const id = parseOrThrow(geoIdSchema, c.req.param("id"));
  const body = parseOrThrow(updateStateSchema, await c.req.json());
  return ok(c, await updateState(c.env.DB, c.get("userId"), id, body));
});

geographyRoutes.get("/lgas", async (c) => {
  const stateId = c.req.query("stateId");
  if (!stateId) throw new AppError(400, "STATE_REQUIRED", "stateId is required to list LGAs.");
  const items = await listLgas(c.env.DB, c.get("user"), stateId);
  return ok(c, { items });
});

geographyRoutes.post("/lgas", requireRoles("SUPER_ADMIN"), async (c) => {
  const body = parseOrThrow(createLgaSchema, await c.req.json());
  return ok(c, await createLga(c.env.DB, c.get("userId"), body), 201);
});

geographyRoutes.patch("/lgas/:id", requireRoles("SUPER_ADMIN"), async (c) => {
  const id = parseOrThrow(geoIdSchema, c.req.param("id"));
  const body = parseOrThrow(updateLgaSchema, await c.req.json());
  return ok(c, await updateLga(c.env.DB, c.get("userId"), id, body));
});

geographyRoutes.get("/wards", async (c) => {
  const lgaId = c.req.query("lgaId");
  if (!lgaId) throw new AppError(400, "LGA_REQUIRED", "lgaId is required to list wards.");
  const items = await listWards(c.env.DB, c.get("user"), lgaId);
  return ok(c, { items });
});

geographyRoutes.post("/wards", requireRoles("SUPER_ADMIN"), async (c) => {
  const body = parseOrThrow(createWardSchema, await c.req.json());
  return ok(c, await createWard(c.env.DB, c.get("userId"), body), 201);
});

geographyRoutes.patch("/wards/:id", requireRoles("SUPER_ADMIN"), async (c) => {
  const id = parseOrThrow(geoIdSchema, c.req.param("id"));
  const body = parseOrThrow(updateWardSchema, await c.req.json());
  return ok(c, await updateWard(c.env.DB, c.get("userId"), id, body));
});

geographyRoutes.get("/polling-units", async (c) => {
  const wardId = c.req.query("wardId");
  if (!wardId) {
    throw new AppError(
      400,
      "WARD_REQUIRED",
      "wardId is required to list polling units. National dumps are not permitted.",
    );
  }
  const items = await listPollingUnits(c.env.DB, c.get("user"), wardId);
  return ok(c, { items });
});

geographyRoutes.post("/polling-units", requireRoles("SUPER_ADMIN"), async (c) => {
  const body = parseOrThrow(createPollingUnitSchema, await c.req.json());
  return ok(c, await createPollingUnit(c.env.DB, c.get("userId"), body), 201);
});

geographyRoutes.patch("/polling-units/:id", requireRoles("SUPER_ADMIN"), async (c) => {
  const id = parseOrThrow(geoIdSchema, c.req.param("id"));
  const body = parseOrThrow(updatePollingUnitSchema, await c.req.json());
  return ok(c, await updatePollingUnit(c.env.DB, c.get("userId"), id, body));
});
