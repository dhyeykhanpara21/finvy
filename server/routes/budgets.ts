import crypto from "node:crypto";
import { Hono } from "hono";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { budgetCategories, budgets, categories, transactions } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { createBudgetSchema } from "../../shared/validators.js";
import { writeAuditLog } from "../services/audit.js";

export const budgetRoutes = new Hono<{ Variables: AppVariables }>();

budgetRoutes.use("*", requireAuth);

budgetRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const budgetRows = await db
    .select()
    .from(budgets)
    .where(eq(budgets.userId, currentUser.id))
    .orderBy(desc(budgets.startDate));

  const catAllocations = await db
    .select({
      id: budgetCategories.id,
      budgetId: budgetCategories.budgetId,
      categoryId: budgetCategories.categoryId,
      limitMinor: budgetCategories.limitMinor,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
    })
    .from(budgetCategories)
    .innerJoin(categories, eq(budgetCategories.categoryId, categories.id))
    .where(eq(budgetCategories.userId, currentUser.id));

  const enriched = await Promise.all(
    budgetRows.map(async (b) => {
      const expenseRows = await db
        .select({
          categoryId: transactions.categoryId,
          amountMinor: transactions.amountMinor,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, currentUser.id),
            eq(transactions.type, "expense"),
            gte(transactions.transactionDate, `${b.startDate}T00:00:00`),
            lte(transactions.transactionDate, `${b.endDate}T23:59:59.999Z`)
          )
        );

      let spentMinor = 0;
      const byCat = new Map<string, number>();
      for (const tx of expenseRows) {
        spentMinor += tx.amountMinor;
        if (tx.categoryId) {
          byCat.set(tx.categoryId, (byCat.get(tx.categoryId) || 0) + tx.amountMinor);
        }
      }

      const cats = catAllocations
        .filter((ca) => ca.budgetId === b.id)
        .map((ca) => {
          const catSpent = byCat.get(ca.categoryId) || 0;
          return {
            ...ca,
            spentMinor: catSpent,
            remainingMinor: ca.limitMinor - catSpent,
            pctUsed: Math.round((catSpent / ca.limitMinor) * 100),
          };
        });

      const pctUsed = Math.round((spentMinor / b.totalLimitMinor) * 100);
      return {
        ...b,
        spentMinor,
        remainingMinor: b.totalLimitMinor - spentMinor,
        pctUsed,
        isAlertTriggered: pctUsed >= b.alertThresholdPct,
        categories: cats,
      };
    })
  );

  return c.json({ budgets: enriched });
});

budgetRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();
  const parsed = createBudgetSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid budget data" }, 400);
  }

  const budgetId = crypto.randomUUID();
  const now = new Date().toISOString();

  const created = await db.transaction(async (tx) => {
    const [b] = await tx
      .insert(budgets)
      .values({
        id: budgetId,
        userId: currentUser.id,
        name: parsed.data.name,
        totalLimitMinor: parsed.data.totalLimitMinor,
        period: parsed.data.period,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        alertThresholdPct: parsed.data.alertThresholdPct,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (parsed.data.categories.length > 0) {
      await tx.insert(budgetCategories).values(
        parsed.data.categories.map((cat) => ({
          id: crypto.randomUUID(),
          userId: currentUser.id,
          budgetId,
          categoryId: cat.categoryId,
          limitMinor: cat.limitMinor,
        }))
      );
    }

    return b;
  });

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "budget.create",
    entityType: "budget",
    entityId: budgetId,
  });

  return c.json({ budget: created }, 201);
});

budgetRoutes.delete("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [existing] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.id, id), eq(budgets.userId, currentUser.id)))
    .limit(1);

  if (!existing) return c.json({ error: "Budget not found" }, 404);

  await db
    .delete(budgets)
    .where(and(eq(budgets.id, id), eq(budgets.userId, currentUser.id)));

  return c.json({ deleted: true });
});
