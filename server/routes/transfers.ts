import { Hono } from "hono";
import { and, desc, eq, sql } from "drizzle-orm";
import { financialAccounts, financialTransfers, transactions } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { createTransferSchema } from "../../shared/validators.js";
import { executeAtomicTransfer } from "../services/ledger.js";
import { writeAuditLog } from "../services/audit.js";

export const transferRoutes = new Hono<{ Variables: AppVariables }>();

transferRoutes.use("*", requireAuth);

transferRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const rows = await db
    .select()
    .from(financialTransfers)
    .where(eq(financialTransfers.userId, currentUser.id))
    .orderBy(desc(financialTransfers.transferDate))
    .limit(50);

  return c.json({ transfers: rows });
});

transferRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();
  const parsed = createTransferSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid transfer" }, 400);
  }

  const result = await executeAtomicTransfer(db, {
    userId: currentUser.id,
    ...parsed.data,
  });

  return c.json(result, result.deduplicated ? 200 : 201);
});

transferRoutes.delete("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  await db.transaction(async (tx) => {
    const [transfer] = await tx
      .select()
      .from(financialTransfers)
      .where(and(eq(financialTransfers.id, id), eq(financialTransfers.userId, currentUser.id)))
      .limit(1);

    if (!transfer) {
      throw Object.assign(new Error("Transfer not found"), { status: 404 });
    }

    const now = new Date().toISOString();
    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} + ${transfer.amountMinor}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialAccounts.id, transfer.sourceAccountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      );

    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} - ${transfer.amountMinor}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialAccounts.id, transfer.destinationAccountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      );

    await tx
      .delete(financialTransfers)
      .where(and(eq(financialTransfers.id, id), eq(financialTransfers.userId, currentUser.id)));

    await tx
      .delete(transactions)
      .where(
        and(
          eq(transactions.id, transfer.outgoingTransactionId),
          eq(transactions.userId, currentUser.id)
        )
      );
    await tx
      .delete(transactions)
      .where(
        and(
          eq(transactions.id, transfer.incomingTransactionId),
          eq(transactions.userId, currentUser.id)
        )
      );
  });

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "transfer.delete",
    entityType: "financial_transfer",
    entityId: id,
  });

  return c.json({ deleted: true });
});
