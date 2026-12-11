import crypto from "node:crypto";
import { Hono } from "hono";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { categories } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";

export const categoryRoutes = new Hono<{ Variables: AppVariables }>();

categoryRoutes.use("*", requireAuth);

categoryRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const type = c.req.query("type");

  const rows = await db
    .select()
    .from(categories)
    .where(
      type && (type === "expense" || type === "income")
        ? and(eq(categories.userId, currentUser.id), eq(categories.type, type))
        : eq(categories.userId, currentUser.id)
    )
    .orderBy(asc(categories.name));

  return c.json({ categories: rows });
});

categoryRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();

  const schema = z.object({
    name: z.string().trim().min(1).max(50),
    type: z.enum(["expense", "income"]),
    icon: z.string().trim().max(40).default("Tag"),
    color: z.string().trim().max(20).default("#168BFF"),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid category" }, 400);
  }

  const [created] = await db
    .insert(categories)
    .values({
      id: crypto.randomUUID(),
      userId: currentUser.id,
      name: parsed.data.name,
      type: parsed.data.type,
      icon: parsed.data.icon,
      color: parsed.data.color,
      isDefault: false,
    })
    .returning();

  return c.json({ category: created }, 201);
});

categoryRoutes.delete("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [existing] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), eq(categories.userId, currentUser.id)))
    .limit(1);

  if (!existing) {
    return c.json({ error: "Category not found" }, 404);
  }
  if (existing.isDefault) {
    return c.json({ error: "Default categories cannot be deleted" }, 400);
  }

  await db
    .delete(categories)
    .where(and(eq(categories.id, id), eq(categories.userId, currentUser.id)));

  return c.json({ deleted: true });
});
