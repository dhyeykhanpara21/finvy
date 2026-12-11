import crypto from "node:crypto";
import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { notifications, pushSubscriptions } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { refreshUserNotifications } from "../services/notifications.js";

export const notificationRoutes = new Hono<{ Variables: AppVariables }>();

notificationRoutes.use("*", requireAuth);

notificationRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  await refreshUserNotifications(db, currentUser.id);

  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, currentUser.id))
    .orderBy(desc(notifications.scheduledAt), desc(notifications.createdAt))
    .limit(50);

  const unreadCount = rows.filter((r) => !r.readAt).length;
  return c.json({ notifications: rows, unreadCount });
});

notificationRoutes.patch("/:id/read", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [updated] = await db
    .update(notifications)
    .set({ readAt: new Date().toISOString() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, currentUser.id)))
    .returning();

  if (!updated) return c.json({ error: "Notification not found" }, 404);
  return c.json({ notification: updated });
});

notificationRoutes.post("/read-all", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  await db
    .update(notifications)
    .set({ readAt: new Date().toISOString() })
    .where(eq(notifications.userId, currentUser.id));

  return c.json({ success: true });
});

notificationRoutes.post("/push-subscribe", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();

  const schema = z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid push subscription payload" }, 400);
  }

  await db
    .insert(pushSubscriptions)
    .values({
      id: crypto.randomUUID(),
      userId: currentUser.id,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      userAgent: c.req.header("user-agent") || "",
    })
    .onConflictDoNothing();

  return c.json({ subscribed: true }, 201);
});
