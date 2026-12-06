import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../../db/client";
import { notifications } from "../../db/schema";
import { AppError } from "../../shared/errors";

export type CreateNotificationInput = {
  userId: string;
  type: string;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
};

function mapNotification(row: typeof notifications.$inferSelect) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    entityType: row.entityType,
    entityId: row.entityId,
    readAt: row.readAt,
    createdAt: row.createdAt,
  };
}

export async function createNotification(database: D1Database, input: CreateNotificationInput) {
  const db = createDb(database);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await db.insert(notifications).values({
    id,
    userId: input.userId,
    type: input.type,
    title: input.title,
    body: input.body,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    readAt: null,
    createdAt,
  });
  return { id, createdAt };
}

export async function listNotifications(
  database: D1Database,
  userId: string,
  query: { page: number; pageSize: number; unreadOnly?: boolean },
) {
  const db = createDb(database);
  const filters = [eq(notifications.userId, userId)];
  if (query.unreadOnly) filters.push(isNull(notifications.readAt));
  const where = and(...filters);
  const totalRows = await db.select({ total: count() }).from(notifications).where(where);
  const rows = await db
    .select()
    .from(notifications)
    .where(where)
    .orderBy(desc(notifications.createdAt))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return {
    total: Number(totalRows[0]?.total ?? 0),
    page: query.page,
    pageSize: query.pageSize,
    items: rows.map(mapNotification),
  };
}

export async function unreadCount(database: D1Database, userId: string) {
  const db = createDb(database);
  const totalRows = await db
    .select({ total: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return { unread: Number(totalRows[0]?.total ?? 0) };
}

export async function getNotification(database: D1Database, userId: string, id: string) {
  const db = createDb(database);
  const [row] = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .limit(1);
  if (!row) throw new AppError(404, "NOT_FOUND", "Notification not found.");
  return mapNotification(row);
}

export async function markRead(database: D1Database, userId: string, id: string) {
  const db = createDb(database);
  const now = new Date().toISOString();
  await getNotification(database, userId, id);
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId), isNull(notifications.readAt)));
  return getNotification(database, userId, id);
}

export async function markAllRead(database: D1Database, userId: string) {
  const db = createDb(database);
  const before = await unreadCount(database, userId);
  const now = new Date().toISOString();
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return { marked: before.unread };
}

/** Deduplicate by type+entity within a short window when callers pass the same event twice. */
export async function createNotificationIfAbsent(
  database: D1Database,
  input: CreateNotificationInput & { dedupeMinutes?: number },
) {
  if (input.entityType && input.entityId) {
    const db = createDb(database);
    const since = new Date(Date.now() - (input.dedupeMinutes ?? 60) * 60_000).toISOString();
    const [existing] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, input.userId),
          eq(notifications.type, input.type),
          eq(notifications.entityType, input.entityType),
          eq(notifications.entityId, input.entityId),
          sql`${notifications.createdAt} >= ${since}`,
        ),
      )
      .limit(1);
    if (existing) return { id: existing.id, created: false as const };
  }
  const created = await createNotification(database, input);
  return { ...created, created: true as const };
}
