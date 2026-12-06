import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { createDb } from "../../db/client";
import { users } from "../../db/schema";
import { authentication, requireRoles } from "../../middleware/authentication";
import { AppError } from "../../shared/errors";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { getUserExportStats } from "../users/query";
import {
  createUserExport,
  downloadUserExport,
  getExportRecord,
  listUserExports,
  previewUserExport,
  suggestFileName,
} from "./service";
import { createExportSchema, historyQuerySchema, previewQuerySchema } from "./validation";

export const userExportRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

userExportRoutes.use("*", authentication, requireRoles("SUPER_ADMIN"));

userExportRoutes.get("/stats", async (c) => {
  return ok(c, await getUserExportStats(c.env.DB));
});

userExportRoutes.get("/preview", async (c) => {
  const parsed = previewQuerySchema.safeParse({
    scope: c.req.query("scope"),
    stateId: c.req.query("stateId"),
    lgaId: c.req.query("lgaId"),
    wardId: c.req.query("wardId"),
    pollingUnitId: c.req.query("pollingUnitId"),
    roles: parseRolesQuery(c.req.query("roles")),
    accountStatus: c.req.query("accountStatus") ?? "all",
    search: c.req.query("search") ?? undefined,
    page: c.req.query("page"),
    pageSize: c.req.query("pageSize"),
  });
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION", parsed.error.issues[0]?.message ?? "Invalid preview filters.");
  }
  return ok(c, await previewUserExport(c.env.DB, parsed.data));
});

userExportRoutes.get("/suggest-filename", async (c) => {
  const scope = c.req.query("scope") ?? "all";
  const label = c.req.query("geographyLabel") ?? "national";
  const format = c.req.query("format") === "csv" ? "csv" : "xlsx";
  return ok(c, { fileName: suggestFileName(scope, label, format) });
});

userExportRoutes.get("/", async (c) => {
  const parsed = historyQuerySchema.safeParse({
    search: c.req.query("search") ?? undefined,
    scope: c.req.query("scope") ?? undefined,
    status: c.req.query("status") ?? undefined,
    page: c.req.query("page"),
    pageSize: c.req.query("pageSize"),
  });
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION", "Invalid export history filters.");
  }
  return ok(c, await listUserExports(c.env.DB, parsed.data));
});

userExportRoutes.get("/:id", async (c) => {
  const record = await getExportRecord(c.env.DB, c.req.param("id"));
  if (!record) throw new AppError(404, "NOT_FOUND", "Export not found.");
  return ok(c, record);
});

userExportRoutes.get("/:id/download", async (c) => {
  const file = await downloadUserExport(c.env, c.get("userId"), c.req.param("id"));
  return new Response(file.bytes, {
    status: 200,
    headers: {
      "content-type": file.contentType,
      "content-disposition": `attachment; filename="${file.fileName.replaceAll('"', "")}"`,
      "cache-control": "no-store",
    },
  });
});

userExportRoutes.post("/", async (c) => {
  const body = createExportSchema.safeParse(await c.req.json());
  if (!body.success) {
    throw new AppError(400, "VALIDATION", body.error.issues[0]?.message ?? "Invalid export request.");
  }
  const actorRows = await createDb(c.env.DB)
    .select()
    .from(users)
    .where(eq(users.id, c.get("userId")))
    .limit(1);
  const actor = actorRows[0];
  if (!actor) throw new AppError(401, "UNAUTHORIZED", "Authentication is required.");

  const record = await createUserExport(
    c.env,
    { id: actor.id, email: actor.email, passwordHash: actor.passwordHash },
    body.data,
  );
  return ok(c, record);
});

function parseRolesQuery(raw: string | undefined) {
  if (!raw || raw === "all") return "all" as const;
  return raw.split(",").map((item) => item.trim()).filter(Boolean);
}
