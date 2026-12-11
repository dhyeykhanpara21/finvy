import crypto from "node:crypto";
import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { financialAccounts, transactions } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { createAccountSchema, updateAccountSchema } from "../../shared/validators.js";
import { reconcileAccountBalance, recordTransactionWithBalance } from "../services/ledger.js";
import { writeAuditLog } from "../services/audit.js";
import { z } from "zod";

export const accountRoutes = new Hono<{ Variables: AppVariables }>();

accountRoutes.use("*", requireAuth);

accountRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const includeArchived = c.req.query("includeArchived") === "true";

  const rows = await db
    .select()
    .from(financialAccounts)
    .where(
      includeArchived
        ? eq(financialAccounts.userId, currentUser.id)
        : and(
            eq(financialAccounts.userId, currentUser.id),
            eq(financialAccounts.isArchived, false)
          )
    )
    .orderBy(desc(financialAccounts.createdAt));

  const totalBalanceMinor = rows
    .filter((a) => !a.isArchived)
    .reduce((acc, a) => acc + a.currentBalanceMinor, 0);

  return c.json({ accounts: rows, totalBalanceMinor });
});

accountRoutes.get("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [account] = await db
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, currentUser.id)))
    .limit(1);

  if (!account) {
    return c.json({ error: "Account not found" }, 404);
  }

  const history = await db
    .select()
    .from(transactions)
    .where(
      and(eq(transactions.accountId, id), eq(transactions.userId, currentUser.id))
    )
    .orderBy(desc(transactions.transactionDate))
    .limit(100);

  return c.json({ account, history });
});

accountRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();
  const parsed = createAccountSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid account data" }, 400);
  }

  const now = new Date().toISOString();
  const [created] = await db
    .insert(financialAccounts)
    .values({
      id: crypto.randomUUID(),
      userId: currentUser.id,
      name: parsed.data.name,
      type: parsed.data.type,
      institution: parsed.data.institution,
      openingBalanceMinor: parsed.data.openingBalanceMinor,
      currentBalanceMinor: parsed.data.openingBalanceMinor,
      currency: parsed.data.currency,
      color: parsed.data.color,
      icon: parsed.data.icon,
      notes: parsed.data.notes,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "account.create",
    entityType: "financial_account",
    entityId: created.id,
    metadata: { name: created.name, type: created.type },
  });

  return c.json({ account: created }, 201);
});

accountRoutes.patch("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const body = await c.req.json();
  const parsed = updateAccountSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid update" }, 400);
  }

  const [existing] = await db
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, currentUser.id)))
    .limit(1);

  if (!existing) {
    return c.json({ error: "Account not found" }, 404);
  }

  const now = new Date().toISOString();
  const updates: Record<string, unknown> = { updatedAt: now };

  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.type !== undefined) updates.type = parsed.data.type;
  if (parsed.data.institution !== undefined) updates.institution = parsed.data.institution;
  if (parsed.data.currency !== undefined) updates.currency = parsed.data.currency;
  if (parsed.data.color !== undefined) updates.color = parsed.data.color;
  if (parsed.data.icon !== undefined) updates.icon = parsed.data.icon;
  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes;
  if (parsed.data.isArchived !== undefined) updates.isArchived = parsed.data.isArchived;

  // If opening balance changes, shift current balance by the same delta to preserve ledger integrity
  if (
    parsed.data.openingBalanceMinor !== undefined &&
    parsed.data.openingBalanceMinor !== existing.openingBalanceMinor
  ) {
    const delta = parsed.data.openingBalanceMinor - existing.openingBalanceMinor;
    updates.openingBalanceMinor = parsed.data.openingBalanceMinor;
    updates.currentBalanceMinor = existing.currentBalanceMinor + delta;
  }

  const [updated] = await db
    .update(financialAccounts)
    .set(updates)
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, currentUser.id)))
    .returning();

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "account.update",
    entityType: "financial_account",
    entityId: id,
  });

  return c.json({ account: updated });
});

accountRoutes.post("/:id/reconcile", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const result = await reconcileAccountBalance(db, currentUser.id, id);
  return c.json(result);
});

accountRoutes.post("/:id/deposit-withdraw", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const body = await c.req.json();

  const schema = z.object({
    action: z.enum(["deposit", "withdrawal"]),
    amountMinor: z.number().int().positive(),
    date: z.string().optional(),
    notes: z.string().max(400).optional().default(""),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, 400);
  }

  const result = await recordTransactionWithBalance(db, {
    userId: currentUser.id,
    accountId: id,
    type: parsed.data.action === "deposit" ? "income" : "expense",
    amountMinor: parsed.data.amountMinor,
    merchant: parsed.data.action === "deposit" ? "Account Deposit" : "Cash Withdrawal",
    description: parsed.data.notes || (parsed.data.action === "deposit" ? "Deposit" : "Withdrawal"),
    transactionDate: parsed.data.date || new Date().toISOString(),
    paymentMethod: "cash",
    notes: parsed.data.notes,
  });

  return c.json(result, 201);
});

accountRoutes.delete("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [existing] = await db
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, currentUser.id)))
    .limit(1);

  if (!existing) {
    return c.json({ error: "Account not found" }, 404);
  }

  const txCount = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.accountId, id), eq(transactions.userId, currentUser.id)))
    .limit(1);

  // Preserve transaction history by archiving instead of hard-deleting when transactions exist
  if (txCount.length > 0) {
    const [archived] = await db
      .update(financialAccounts)
      .set({ isArchived: true, updatedAt: new Date().toISOString() })
      .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, currentUser.id)))
      .returning();
    return c.json({ archived: true, account: archived });
  }

  await db
    .delete(financialAccounts)
    .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, currentUser.id)));

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "account.delete",
    entityType: "financial_account",
    entityId: id,
  });

  return c.json({ deleted: true });
});
