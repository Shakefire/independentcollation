import { and, count, desc, eq, gte, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { authentication, requireRoles } from "../../middleware/authentication";
import { createDb } from "../../db/client";
import { auditEvents, users } from "../../db/schema";
import { AppError } from "../../shared/errors";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";

export const auditRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

auditRoutes.use("*", authentication);
auditRoutes.use("*", requireRoles("SUPER_ADMIN"));

const listQuerySchema = z.object({
  action: z.string().trim().max(120).optional(),
  resourceType: z.string().trim().max(80).optional(),
  resourceId: z.string().trim().max(80).optional(),
  actorUserId: z.string().uuid().optional(),
  from: z.string().trim().min(10).max(40).optional(),
  to: z.string().trim().min(10).max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

auditRoutes.get("/", async (c) => {
  const query = parseQuery(listQuerySchema, {
    action: c.req.query("action") ?? undefined,
    resourceType: c.req.query("resourceType") ?? undefined,
    resourceId: c.req.query("resourceId") ?? undefined,
    actorUserId: c.req.query("actorUserId") ?? undefined,
    from: c.req.query("from") ?? undefined,
    to: c.req.query("to") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });

  const filters = [];
  if (query.action) filters.push(eq(auditEvents.action, query.action));
  if (query.resourceType) filters.push(eq(auditEvents.resourceType, query.resourceType));
  if (query.resourceId) filters.push(eq(auditEvents.resourceId, query.resourceId));
  if (query.actorUserId) filters.push(eq(auditEvents.actorUserId, query.actorUserId));
  if (query.from) filters.push(gte(auditEvents.createdAt, query.from));
  if (query.to) filters.push(lte(auditEvents.createdAt, query.to));
  const where = filters.length ? and(...filters) : undefined;

  const db = createDb(c.env.DB);
  const totalRow = await db.select({ value: count() }).from(auditEvents).where(where);
  const total = totalRow[0]?.value ?? 0;
  const rows = await db
    .select({
      id: auditEvents.id,
      actorUserId: auditEvents.actorUserId,
      actorName: users.fullName,
      action: auditEvents.action,
      resourceType: auditEvents.resourceType,
      resourceId: auditEvents.resourceId,
      scopeJson: auditEvents.scopeJson,
      outcome: auditEvents.outcome,
      detailJson: auditEvents.detailJson,
      createdAt: auditEvents.createdAt,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorUserId))
    .where(where)
    .orderBy(desc(auditEvents.createdAt))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);

  return ok(c, {
    total,
    page: query.page,
    pageSize: query.pageSize,
    items: rows.map((row) => ({
      id: row.id,
      actorUserId: row.actorUserId,
      actorName: row.actorName,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      scope: row.scopeJson ? JSON.parse(row.scopeJson) : null,
      outcome: row.outcome,
      detail: row.detailJson ? JSON.parse(row.detailJson) : null,
      createdAt: row.createdAt,
    })),
  });
});

auditRoutes.get("/:id", async (c) => {
  const { id } = parseOrThrow(z.object({ id: z.string().uuid() }), { id: c.req.param("id") });
  const db = createDb(c.env.DB);
  const rows = await db
    .select({
      id: auditEvents.id,
      actorUserId: auditEvents.actorUserId,
      actorName: users.fullName,
      action: auditEvents.action,
      resourceType: auditEvents.resourceType,
      resourceId: auditEvents.resourceId,
      scopeJson: auditEvents.scopeJson,
      outcome: auditEvents.outcome,
      detailJson: auditEvents.detailJson,
      createdAt: auditEvents.createdAt,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorUserId))
    .where(eq(auditEvents.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError(404, "NOT_FOUND", "Audit event not found.");
  return ok(c, {
    id: row.id,
    actorUserId: row.actorUserId,
    actorName: row.actorName,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    scope: row.scopeJson ? JSON.parse(row.scopeJson) : null,
    outcome: row.outcome,
    detail: row.detailJson ? JSON.parse(row.detailJson) : null,
    createdAt: row.createdAt,
  });
});
