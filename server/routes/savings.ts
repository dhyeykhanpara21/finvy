import crypto from "node:crypto";
import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { financialAccounts, savingsContributions, savingsGoals } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { createSavingsGoalSchema, savingsContributionSchema } from "../../shared/validators.js";
import { writeAuditLog } from "../services/audit.js";

export const savingsRoutes = new Hono<{ Variables: AppVariables }>();

savingsRoutes.use("*", requireAuth);

savingsRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const goals = await db
    .select()
    .from(savingsGoals)
    .where(eq(savingsGoals.userId, currentUser.id))
    .orderBy(desc(savingsGoals.createdAt));

  const contribs = await db
    .select()
    .from(savingsContributions)
    .where(eq(savingsContributions.userId, currentUser.id))
    .orderBy(desc(savingsContributions.contributionDate));

  const byGoal = new Map<string, typeof contribs>();
  for (const ch of contribs) {
    const arr = byGoal.get(ch.goalId) || [];
    arr.push(ch);
    byGoal.set(ch.goalId, arr);
  }

  const totalSavedMinor = goals.reduce((s, g) => s + g.currentAmountMinor, 0);

  return c.json({
    goals: goals.map((g) => ({
      ...g,
      progressPct: Math.min(100, Math.round((g.currentAmountMinor / g.targetAmountMinor) * 100)),
      history: (byGoal.get(g.id) || []).slice(0, 20),
    })),
    totalSavedMinor,
  });
});

savingsRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();
  const parsed = createSavingsGoalSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid goal data" }, 400);
  }

  if (parsed.data.associatedAccountId) {
    const [acct] = await db
      .select({ id: financialAccounts.id })
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, parsed.data.associatedAccountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      )
      .limit(1);
    if (!acct) return c.json({ error: "Associated account not found" }, 404);
  }

  const now = new Date().toISOString();
  const status =
    parsed.data.currentAmountMinor >= parsed.data.targetAmountMinor ? "completed" : "active";

  const [created] = await db
    .insert(savingsGoals)
    .values({
      id: crypto.randomUUID(),
      userId: currentUser.id,
      name: parsed.data.name,
      targetAmountMinor: parsed.data.targetAmountMinor,
      currentAmountMinor: parsed.data.currentAmountMinor,
      targetDate: parsed.data.targetDate ?? null,
      associatedAccountId: parsed.data.associatedAccountId ?? null,
      icon: parsed.data.icon,
      color: parsed.data.color,
      status,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "savings_goal.create",
    entityType: "savings_goal",
    entityId: created.id,
  });

  return c.json({ goal: created }, 201);
});

savingsRoutes.post("/:id/contributions", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const goalId = c.req.param("id");
  const body = await c.req.json();
  const parsed = savingsContributionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid contribution" }, 400);
  }

  // Note: Saving allocations do NOT count as income or expense unless external cash flow occurs.
  const result = await db.transaction(async (tx) => {
    const [goal] = await tx
      .select()
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, goalId), eq(savingsGoals.userId, currentUser.id)))
      .limit(1);

    if (!goal) throw Object.assign(new Error("Savings goal not found"), { status: 404 });

    const delta =
      parsed.data.type === "withdraw" ? -parsed.data.amountMinor : parsed.data.amountMinor;
    const nextAmount = goal.currentAmountMinor + delta;
    if (nextAmount < 0) {
      throw Object.assign(new Error("Insufficient savings goal balance to withdraw"), {
        status: 400,
      });
    }

    const now = new Date().toISOString();
    const [contrib] = await tx
      .insert(savingsContributions)
      .values({
        id: crypto.randomUUID(),
        userId: currentUser.id,
        goalId: goal.id,
        type: parsed.data.type,
        amountMinor: parsed.data.amountMinor,
        contributionDate: parsed.data.contributionDate || now,
        accountId: parsed.data.accountId ?? goal.associatedAccountId ?? null,
        notes: parsed.data.notes,
        createdAt: now,
      })
      .returning();

    const [updatedGoal] = await tx
      .update(savingsGoals)
      .set({
        currentAmountMinor: nextAmount,
        status: nextAmount >= goal.targetAmountMinor ? "completed" : "active",
        updatedAt: now,
      })
      .where(and(eq(savingsGoals.id, goal.id), eq(savingsGoals.userId, currentUser.id)))
      .returning();

    return { goal: updatedGoal, contribution: contrib };
  });

  return c.json(result, 201);
});

savingsRoutes.delete("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [existing] = await db
    .select()
    .from(savingsGoals)
    .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, currentUser.id)))
    .limit(1);

  if (!existing) return c.json({ error: "Savings goal not found" }, 404);

  await db
    .delete(savingsGoals)
    .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, currentUser.id)));

  return c.json({ deleted: true });
});
