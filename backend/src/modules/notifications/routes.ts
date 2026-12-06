import { Hono } from "hono";
import { authentication } from "../../middleware/authentication";
import { parseOrThrow } from "../../shared/validation";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import {
  getNotification,
  listNotifications,
  markAllRead,
  markRead,
  unreadCount,
} from "./service";
import { listNotificationsSchema } from "./validation";

export const notificationRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

notificationRoutes.use("*", authentication);

notificationRoutes.get("/", async (c) => {
  const query = parseOrThrow(listNotificationsSchema, {
    page: c.req.query("page") ?? "1",
    pageSize: c.req.query("pageSize") ?? "20",
    unreadOnly: c.req.query("unreadOnly"),
  });
  return ok(c, await listNotifications(c.env.DB, c.get("userId"), query));
});

notificationRoutes.get("/unread-count", async (c) => {
  return ok(c, await unreadCount(c.env.DB, c.get("userId")));
});

notificationRoutes.get("/:id", async (c) => {
  return ok(c, await getNotification(c.env.DB, c.get("userId"), c.req.param("id")));
});

notificationRoutes.post("/:id/read", async (c) => {
  return ok(c, await markRead(c.env.DB, c.get("userId"), c.req.param("id")));
});

notificationRoutes.post("/read-all", async (c) => {
  return ok(c, await markAllRead(c.env.DB, c.get("userId")));
});
