import { Hono } from "hono";
import { and, asc, desc, eq, gte, like, lte, or, sql } from "drizzle-orm";
import { categories, financialAccounts, receipts, transactions } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { createTransactionSchema, updateTransactionSchema } from "../../shared/validators.js";
import { getSignedLedgerDelta, recordTransactionWithBalance } from "../services/ledger.js";
import { getSignedReadUrl } from "../services/storage.js";
import { writeAuditLog } from "../services/audit.js";

export const transactionRoutes = new Hono<{ Variables: AppVariables }>();

transactionRoutes.use("*", requireAuth);

transactionRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const page = Math.max(1, Number(c.req.query("page") || 1));
  const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") || 25)));
  const offset = (page - 1) * limit;

  const type = c.req.query("type");
  const accountId = c.req.query("accountId");
  const categoryId = c.req.query("categoryId");
  const startDate = c.req.query("startDate");
  const endDate = c.req.query("endDate");
  const search = c.req.query("search")?.trim();
  const sortBy = c.req.query("sortBy") === "amount" ? "amount" : "date";
  const sortDir = c.req.query("sortDir") === "asc" ? "asc" : "desc";

  const conditions = [eq(transactions.userId, currentUser.id)];

  if (type && type !== "all") {
    if (type === "transfer") {
      conditions.push(
        or(
          eq(transactions.type, "transfer_in"),
          eq(transactions.type, "transfer_out"),
          eq(transactions.type, "card_payment")
        )!
      );
    } else {
      conditions.push(eq(transactions.type, type));
    }
  }
  if (accountId) conditions.push(eq(transactions.accountId, accountId));
  if (categoryId) conditions.push(eq(transactions.categoryId, categoryId));
  if (startDate) conditions.push(gte(transactions.transactionDate, `${startDate}T00:00:00`));
  if (endDate) conditions.push(lte(transactions.transactionDate, `${endDate}T23:59:59.999Z`));
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      or(
        like(transactions.merchant, pattern),
        like(transactions.description, pattern),
        like(transactions.notes, pattern)
      )!
    );
  }

  const whereClause = and(...conditions);
  const orderCol =
    sortBy === "amount" ? transactions.amountMinor : transactions.transactionDate;
  const orderExpr = sortDir === "asc" ? asc(orderCol) : desc(orderCol);

  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        categoryId: transactions.categoryId,
        type: transactions.type,
        amountMinor: transactions.amountMinor,
        merchant: transactions.merchant,
        description: transactions.description,
        transactionDate: transactions.transactionDate,
        paymentMethod: transactions.paymentMethod,
        notes: transactions.notes,
        subcategory: transactions.subcategory,
        tagsJson: transactions.tagsJson,
        receiptId: transactions.receiptId,
        createdAt: transactions.createdAt,
        updatedAt: transactions.updatedAt,
        accountName: financialAccounts.name,
        accountColor: financialAccounts.color,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
      })
      .from(transactions)
      .leftJoin(financialAccounts, eq(transactions.accountId, financialAccounts.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(whereClause)
      .orderBy(orderExpr, desc(transactions.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)` })
      .from(transactions)
      .where(whereClause),
  ]);

  const total = Number(countRows[0]?.count || 0);

  return c.json({
    transactions: rows.map((r) => ({
      ...r,
      tags: (() => {
        try {
          return JSON.parse(r.tagsJson);
        } catch {
          return [];
        }
      })(),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

transactionRoutes.get("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [row] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, currentUser.id)))
    .limit(1);

  if (!row) {
    return c.json({ error: "Transaction not found" }, 404);
  }

  let receiptSignedUrl: string | null = null;
  if (row.receiptId) {
    const [rec] = await db
      .select()
      .from(receipts)
      .where(and(eq(receipts.id, row.receiptId), eq(receipts.userId, currentUser.id)))
      .limit(1);
    if (rec) {
      receiptSignedUrl = await getSignedReadUrl({
        storageKey: rec.storageKey,
        userId: currentUser.id,
      });
    }
  }

  return c.json({
    transaction: {
      ...row,
      tags: JSON.parse(row.tagsJson || "[]"),
      receiptSignedUrl,
    },
  });
});

transactionRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();
  const parsed = createTransactionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid transaction" }, 400);
  }

  const result = await recordTransactionWithBalance(db, {
    userId: currentUser.id,
    ...parsed.data,
  });

  return c.json(result, result.deduplicated ? 200 : 201);
});

transactionRoutes.patch("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const body = await c.req.json();
  const parsed = updateTransactionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid update" }, 400);
  }

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, currentUser.id)))
      .limit(1);

    if (!existing) {
      throw Object.assign(new Error("Transaction not found"), { status: 404 });
    }

    if (
      existing.type === "transfer_in" ||
      existing.type === "transfer_out" ||
      existing.type === "card_payment"
    ) {
      throw Object.assign(
        new Error("Linked transfer entries must be modified via transfers"),
        { status: 400 }
      );
    }

    // Conflict detection for offline sync
    if (parsed.data.baseUpdatedAt && parsed.data.baseUpdatedAt !== existing.updatedAt) {
      throw Object.assign(new Error("Conflict: server has a newer version"), {
        status: 409,
        serverRecord: existing,
      });
    }

    const nextAccountId = parsed.data.accountId ?? existing.accountId;
    const nextType = parsed.data.type ?? existing.type;
    const nextAmount = parsed.data.amountMinor ?? existing.amountMinor;

    // Validate new account ownership if changed
    if (nextAccountId !== existing.accountId) {
      const [acct] = await tx
        .select({ id: financialAccounts.id })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, nextAccountId),
            eq(financialAccounts.userId, currentUser.id)
          )
        )
        .limit(1);
      if (!acct) {
        throw Object.assign(new Error("Target account not found"), { status: 404 });
      }
    }

    const oldDelta = getSignedLedgerDelta(existing.type, existing.amountMinor);
    const newDelta = getSignedLedgerDelta(nextType, nextAmount);
    const now = new Date().toISOString();

    // Reverse old delta on old account and apply new delta on target account
    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} - ${oldDelta}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialAccounts.id, existing.accountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      );

    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} + ${newDelta}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialAccounts.id, nextAccountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      );

    const [saved] = await tx
      .update(transactions)
      .set({
        accountId: nextAccountId,
        categoryId:
          parsed.data.categoryId !== undefined ? parsed.data.categoryId : existing.categoryId,
        type: nextType,
        amountMinor: nextAmount,
        merchant: parsed.data.merchant ?? existing.merchant,
        description: parsed.data.description ?? existing.description,
        transactionDate: parsed.data.transactionDate ?? existing.transactionDate,
        paymentMethod: parsed.data.paymentMethod ?? existing.paymentMethod,
        notes: parsed.data.notes ?? existing.notes,
        subcategory: parsed.data.subcategory ?? existing.subcategory,
        tagsJson:
          parsed.data.tags !== undefined ? JSON.stringify(parsed.data.tags) : existing.tagsJson,
        updatedAt: now,
      })
      .where(and(eq(transactions.id, id), eq(transactions.userId, currentUser.id)))
      .returning();

    return saved;
  });

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "transaction.update",
    entityType: "transaction",
    entityId: id,
  });

  return c.json({ transaction: updated });
});

transactionRoutes.delete("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, currentUser.id)))
      .limit(1);

    if (!existing) {
      throw Object.assign(new Error("Transaction not found"), { status: 404 });
    }

    if (
      existing.type === "transfer_in" ||
      existing.type === "transfer_out" ||
      existing.type === "card_payment"
    ) {
      throw Object.assign(
        new Error("Cannot delete one side of an internal transfer directly"),
        { status: 400 }
      );
    }

    const oldDelta = getSignedLedgerDelta(existing.type, existing.amountMinor);
    const now = new Date().toISOString();

    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} - ${oldDelta}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialAccounts.id, existing.accountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      );

    await tx
      .delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, currentUser.id)));
  });

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "transaction.delete",
    entityType: "transaction",
    entityId: id,
  });

  return c.json({ deleted: true });
});
