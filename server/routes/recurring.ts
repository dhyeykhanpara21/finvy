import crypto from "node:crypto";
import { Hono } from "hono";
import { and, asc, eq } from "drizzle-orm";
import { categories, financialAccounts, recurringTransactions } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { createRecurringSchema } from "../../shared/validators.js";
import { recordTransactionWithBalance } from "../services/ledger.js";
import { addMonthsIsoDate } from "../../shared/emi.js";

export const recurringRoutes = new Hono<{ Variables: AppVariables }>();

recurringRoutes.use("*", requireAuth);

function computeNextDate(dateStr: string, freq: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (freq === "daily") {
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  if (freq === "weekly") {
    d.setUTCDate(d.getUTCDate() + 7);
    return d.toISOString().slice(0, 10);
  }
  if (freq === "monthly") return addMonthsIsoDate(dateStr, 1);
  if (freq === "quarterly") return addMonthsIsoDate(dateStr, 3);
  return addMonthsIsoDate(dateStr, 12);
}

recurringRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const rows = await db
    .select({
      id: recurringTransactions.id,
      accountId: recurringTransactions.accountId,
      categoryId: recurringTransactions.categoryId,
      transactionType: recurringTransactions.transactionType,
      amountMinor: recurringTransactions.amountMinor,
      merchant: recurringTransactions.merchant,
      description: recurringTransactions.description,
      frequency: recurringTransactions.frequency,
      nextExecutionDate: recurringTransactions.nextExecutionDate,
      endDate: recurringTransactions.endDate,
      isActive: recurringTransactions.isActive,
      accountName: financialAccounts.name,
      categoryName: categories.name,
    })
    .from(recurringTransactions)
    .leftJoin(financialAccounts, eq(recurringTransactions.accountId, financialAccounts.id))
    .leftJoin(categories, eq(recurringTransactions.categoryId, categories.id))
    .where(eq(recurringTransactions.userId, currentUser.id))
    .orderBy(asc(recurringTransactions.nextExecutionDate));

  return c.json({ recurring: rows });
});

recurringRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();
  const parsed = createRecurringSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid recurring rule" }, 400);
  }

  const [acct] = await db
    .select({ id: financialAccounts.id })
    .from(financialAccounts)
    .where(
      and(
        eq(financialAccounts.id, parsed.data.accountId),
        eq(financialAccounts.userId, currentUser.id)
      )
    )
    .limit(1);
  if (!acct) return c.json({ error: "Account not found" }, 404);

  const now = new Date().toISOString();
  const [created] = await db
    .insert(recurringTransactions)
    .values({
      id: crypto.randomUUID(),
      userId: currentUser.id,
      accountId: parsed.data.accountId,
      categoryId: parsed.data.categoryId ?? null,
      transactionType: parsed.data.transactionType,
      amountMinor: parsed.data.amountMinor,
      merchant: parsed.data.merchant,
      description: parsed.data.description,
      frequency: parsed.data.frequency,
      nextExecutionDate: parsed.data.nextExecutionDate,
      endDate: parsed.data.endDate ?? null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return c.json({ recurring: created }, 201);
});

recurringRoutes.post("/:id/execute", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [rule] = await db
    .select()
    .from(recurringTransactions)
    .where(and(eq(recurringTransactions.id, id), eq(recurringTransactions.userId, currentUser.id)))
    .limit(1);

  if (!rule) return c.json({ error: "Recurring transaction not found" }, 404);

  const txRes = await recordTransactionWithBalance(db, {
    userId: currentUser.id,
    accountId: rule.accountId,
    categoryId: rule.categoryId,
    type: rule.transactionType,
    amountMinor: rule.amountMinor,
    merchant: rule.merchant,
    description: rule.description || `Recurring ${rule.frequency}`,
    transactionDate: `${rule.nextExecutionDate}T09:00:00.000Z`,
    paymentMethod: "auto_debit",
  });

  const nextDate = computeNextDate(rule.nextExecutionDate, rule.frequency);
  const shouldDisable = Boolean(rule.endDate && nextDate > rule.endDate);

  const [updated] = await db
    .update(recurringTransactions)
    .set({
      nextExecutionDate: nextDate,
      isActive: !shouldDisable,
      updatedAt: new Date().toISOString(),
    })
    .where(and(eq(recurringTransactions.id, id), eq(recurringTransactions.userId, currentUser.id)))
    .returning();

  return c.json({ transaction: txRes.transaction, recurring: updated });
});

recurringRoutes.delete("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  await db
    .delete(recurringTransactions)
    .where(
      and(eq(recurringTransactions.id, id), eq(recurringTransactions.userId, currentUser.id))
    );

  return c.json({ deleted: true });
});
