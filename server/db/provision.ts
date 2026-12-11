import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { categories, profiles } from "./schema.js";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "../../shared/constants.js";
import type { AppDb } from "./index.js";

export async function ensureUserProvisioned(
  db: AppDb,
  user: { id: string; name: string; email: string; image?: string | null }
): Promise<void> {
  const existingProfile = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1);

  if (existingProfile.length === 0) {
    await db
      .insert(profiles)
      .values({
        id: crypto.randomUUID(),
        userId: user.id,
        fullName: user.name || user.email.split("@")[0] || "FINVY User",
        email: user.email,
        avatarUrl: user.image || null,
        currency: "INR",
        timezone: "Asia/Kolkata",
        theme: "dark",
      })
      .onConflictDoNothing();
  }

  const existingCategories = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.userId, user.id))
    .limit(1);

  if (existingCategories.length === 0) {
    const rows = [
      ...DEFAULT_EXPENSE_CATEGORIES.map((c) => ({
        id: crypto.randomUUID(),
        userId: user.id,
        name: c.name,
        type: "expense" as const,
        icon: c.icon,
        color: c.color,
        isDefault: true,
      })),
      ...DEFAULT_INCOME_CATEGORIES.map((c) => ({
        id: crypto.randomUUID(),
        userId: user.id,
        name: c.name,
        type: "income" as const,
        icon: c.icon,
        color: c.color,
        isDefault: true,
      })),
    ];
    await db.insert(categories).values(rows).onConflictDoNothing();
  }
}
