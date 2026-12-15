import crypto from "node:crypto";
import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { profiles, user as userTable } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { updateProfileSchema } from "../../shared/validators.js";
import { getSignedReadUrl, putPrivateObject } from "../services/storage.js";
import { writeAuditLog } from "../services/audit.js";

function parseNotificationPrefs(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export const profileRoutes = new Hono<{ Variables: AppVariables }>();

profileRoutes.use("*", requireAuth);

profileRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, currentUser.id))
    .limit(1);

  if (!profile) {
    return c.json({ error: "Profile not found" }, 404);
  }

  let avatarSignedUrl: string | null = profile.avatarUrl;
  if (profile.avatarUrl && profile.avatarUrl.startsWith("avatars/")) {
    avatarSignedUrl = await getSignedReadUrl({
      storageKey: profile.avatarUrl,
      userId: currentUser.id,
      expiresInSeconds: 3600,
    });
  }

  const notificationPrefs = parseNotificationPrefs(profile.notificationPrefs);

  return c.json({
    profile: {
      ...profile,
      avatarSignedUrl,
      notificationPrefs,
      emailVerified: currentUser.emailVerified,
    },
  });
});

profileRoutes.patch("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, 400);
  }

  const now = new Date().toISOString();
  const updates: Record<string, unknown> = { updatedAt: now };

  if (parsed.data.fullName !== undefined) {
    updates.fullName = parsed.data.fullName;
    await db
      .update(userTable)
      .set({ name: parsed.data.fullName, updatedAt: new Date() })
      .where(eq(userTable.id, currentUser.id));
  }
  if (parsed.data.currency !== undefined) updates.currency = parsed.data.currency;
  if (parsed.data.timezone !== undefined) updates.timezone = parsed.data.timezone;
  if (parsed.data.theme !== undefined) updates.theme = parsed.data.theme;
  if (parsed.data.notificationPrefs !== undefined) {
    updates.notificationPrefs = JSON.stringify(parsed.data.notificationPrefs);
  }

  const [updated] = await db
    .update(profiles)
    .set(updates)
    .where(eq(profiles.userId, currentUser.id))
    .returning();

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "profile.update",
    entityType: "profile",
    entityId: updated.id,
  });

  return c.json({
    profile: {
      ...updated,
      notificationPrefs: parseNotificationPrefs(updated.notificationPrefs),
    },
  });
});

profileRoutes.post("/avatar", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const formData = await c.req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return c.json({ error: "Image file is required" }, 400);
  }

  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedTypes.includes(file.type)) {
    return c.json({ error: "Only JPEG, PNG, or WebP avatars are allowed" }, 400);
  }
  if (file.size > 5 * 1024 * 1024) {
    return c.json({ error: "Avatar must be smaller than 5MB" }, 400);
  }

  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const storageKey = `avatars/${currentUser.id}/${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  await putPrivateObject({ storageKey, body: buffer, mimeType: file.type });

  const now = new Date().toISOString();
  await db
    .update(profiles)
    .set({ avatarUrl: storageKey, updatedAt: now })
    .where(eq(profiles.userId, currentUser.id));

  const avatarSignedUrl = await getSignedReadUrl({
    storageKey,
    userId: currentUser.id,
    expiresInSeconds: 3600,
  });

  return c.json({ avatarUrl: storageKey, avatarSignedUrl });
});

profileRoutes.get("/sessions", async (c) => {
  const auth = c.get("auth");
  const currentSession = c.get("session");
  try {
    const list = await auth.api.listSessions({ headers: c.req.raw.headers });
    return c.json({
      sessions: (Array.isArray(list) ? list : []).map((s) => ({
        ...s,
        isCurrent: s.id === currentSession.id,
      })),
    });
  } catch {
    return c.json({ sessions: [] });
  }
});

profileRoutes.delete("/sessions/:token", async (c) => {
  const auth = c.get("auth");
  const token = c.req.param("token");
  await auth.api.revokeSession({
    headers: c.req.raw.headers,
    body: { token },
  });
  return c.json({ success: true });
});

profileRoutes.post("/delete-account", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as { confirmText?: string };
  if (body.confirmText !== "DELETE") {
    return c.json({ error: 'Type "DELETE" to confirm account deletion' }, 400);
  }

  // Cascade deletes all user financial data via foreign keys
  await db.delete(userTable).where(and(eq(userTable.id, currentUser.id)));
  return c.json({ success: true });
});
