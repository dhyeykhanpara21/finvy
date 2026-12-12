import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { categories, profiles } from "./schema.js";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "../../shared/constants.js";
import type { AppDb } from "./index.js";

const provisionedByDb = new WeakMap<AppDb, Set<string>>();

export async function ensureUserProvisioned(
  db: AppDb,
  user: { id: string; name: string; email: string; image?: string | null }
): Promise<void> {
  let seenUsers = provisionedByDb.get(db);
  if (seenUsers?.has(user.id)) {
    return;
  }

  const [existingProfile, existingCategories] = await Promise.all([
    db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1),
    db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.userId, user.id))
      .limit(1),
  ]);

  const tasks: Promise<unknown>[] = [];

  if (existingProfile.length === 0) {
    tasks.push(
      db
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
        .onConflictDoNothing()
    );
  }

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
    tasks.push(db.insert(categories).values(rows).onConflictDoNothing());
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }

  if (!seenUsers) {
    seenUsers = new Set<string>();
    provisionedByDb.set(db, seenUsers);
  }
  seenUsers.add(user.id);
}
