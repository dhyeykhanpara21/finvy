import crypto from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import {
  financialAccounts,
  financialTransfers,
  transactions,
  categories,
  receipts,
} from "../db/schema.js";
import type { AppDb } from "../db/index.js";
import { writeAuditLog } from "./audit.js";

export function getSignedLedgerDelta(type: string, amountMinor: number): number {
  switch (type) {
    case "income":
    case "transfer_in":
    case "card_payment":
    case "adjustment":
      return amountMinor;
    case "expense":
    case "transfer_out":
      return -amountMinor;
    default:
      throw new Error(`Unsupported transaction type: ${type}`);
  }
}

export async function recordTransactionWithBalance(
  db: AppDb,
  params: {
    userId: string;
    accountId: string;
    categoryId?: string | null;
    type: string;
    amountMinor: number;
    merchant?: string;
    description?: string;
    transactionDate: string;
    paymentMethod?: string;
    notes?: string;
    subcategory?: string;
    tags?: string[];
    receiptId?: string | null;
    idempotencyKey?: string;
  }
) {
  if (params.idempotencyKey) {
    const existing = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, params.userId),
          eq(transactions.idempotencyKey, params.idempotencyKey)
        )
      )
      .limit(1);
    if (existing.length > 0) {
      return { transaction: existing[0], deduplicated: true };
    }
  }

  const created = await db.transaction(async (tx) => {
    const acctRows = await tx
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, params.accountId),
          eq(financialAccounts.userId, params.userId)
        )
      )
      .limit(1);

    if (acctRows.length === 0) {
      throw Object.assign(new Error("Account not found"), { status: 404 });
    }
    const acct = acctRows[0];
    if (acct.isArchived) {
      throw Object.assign(new Error("Cannot record transactions on an archived account"), {
        status: 400,
      });
    }

    if (params.categoryId) {
      const catRows = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(eq(categories.id, params.categoryId), eq(categories.userId, params.userId))
        )
        .limit(1);
      if (catRows.length === 0) {
        throw Object.assign(new Error("Category not found"), { status: 404 });
      }
    }

    if (params.receiptId) {
      const recRows = await tx
        .select({ id: receipts.id })
        .from(receipts)
        .where(and(eq(receipts.id, params.receiptId), eq(receipts.userId, params.userId)))
        .limit(1);
      if (recRows.length === 0) {
        throw Object.assign(new Error("Receipt not found"), { status: 404 });
      }
    }

    const txId = crypto.randomUUID();
    const now = new Date().toISOString();
    const delta = getSignedLedgerDelta(params.type, params.amountMinor);

    const [inserted] = await tx
      .insert(transactions)
      .values({
        id: txId,
        userId: params.userId,
        accountId: params.accountId,
        categoryId: params.categoryId ?? null,
        type: params.type,
        amountMinor: params.amountMinor,
        merchant: params.merchant ?? "",
        description: params.description ?? "",
        transactionDate: params.transactionDate,
        paymentMethod: params.paymentMethod ?? "upi",
        notes: params.notes ?? "",
        subcategory: params.subcategory ?? "",
        tagsJson: JSON.stringify(params.tags ?? []),
        receiptId: params.receiptId ?? null,
        idempotencyKey: params.idempotencyKey || null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} + ${delta}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialAccounts.id, params.accountId),
          eq(financialAccounts.userId, params.userId)
        )
      );

    if (params.receiptId) {
      await tx
        .update(receipts)
        .set({ transactionId: txId })
        .where(and(eq(receipts.id, params.receiptId), eq(receipts.userId, params.userId)));
    }

    return inserted;
  });

  await writeAuditLog(db, {
    userId: params.userId,
    action: "transaction.create",
    entityType: "transaction",
    entityId: created.id,
    metadata: { type: created.type, amountMinor: created.amountMinor, accountId: created.accountId },
  });

  return { transaction: created, deduplicated: false };
}

export async function executeAtomicTransfer(
  db: AppDb,
  params: {
    userId: string;
    sourceAccountId: string;
    destinationAccountId: string;
    amountMinor: number;
    transferDate: string;
    notes?: string;
    isCardPayment?: boolean;
    idempotencyKey?: string;
  }
) {
  if (params.sourceAccountId === params.destinationAccountId) {
    throw Object.assign(new Error("Source and destination accounts must be different"), {
      status: 400,
    });
  }

  if (params.idempotencyKey) {
    const existing = await db
      .select()
      .from(financialTransfers)
      .where(
        and(
          eq(financialTransfers.userId, params.userId),
          eq(financialTransfers.idempotencyKey, params.idempotencyKey)
        )
      )
      .limit(1);
    if (existing.length > 0) {
      return { transfer: existing[0], deduplicated: true };
    }
  }

  const transfer = await db.transaction(async (tx) => {
    const [srcRows, dstRows] = await Promise.all([
      tx
        .select()
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, params.sourceAccountId),
            eq(financialAccounts.userId, params.userId)
          )
        )
        .limit(1),
      tx
        .select()
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, params.destinationAccountId),
            eq(financialAccounts.userId, params.userId)
          )
        )
        .limit(1),
    ]);

    if (srcRows.length === 0 || dstRows.length === 0) {
      throw Object.assign(new Error("Source or destination account not found"), { status: 404 });
    }

    const src = srcRows[0];
    const dst = dstRows[0];

    if (src.isArchived || dst.isArchived) {
      throw Object.assign(new Error("Cannot transfer using an archived account"), { status: 400 });
    }

    // Enforce sufficient balance for non-credit-card source accounts
    if (src.type !== "credit_card" && src.currentBalanceMinor < params.amountMinor) {
      throw Object.assign(
        new Error(`Insufficient balance in ${src.name}`),
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const outTxId = crypto.randomUUID();
    const inTxId = crypto.randomUUID();
    const transferId = crypto.randomUUID();
    const isCardPay = Boolean(params.isCardPayment || dst.type === "credit_card");

    await tx.insert(transactions).values([
      {
        id: outTxId,
        userId: params.userId,
        accountId: src.id,
        categoryId: null,
        type: "transfer_out",
        amountMinor: params.amountMinor,
        merchant: dst.name,
        description: isCardPay ? `Card Payment to ${dst.name}` : `Transfer to ${dst.name}`,
        transactionDate: params.transferDate,
        paymentMethod: "bank_transfer",
        notes: params.notes ?? "",
        subcategory: "",
        tagsJson: "[]",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: inTxId,
        userId: params.userId,
        accountId: dst.id,
        categoryId: null,
        type: isCardPay ? "card_payment" : "transfer_in",
        amountMinor: params.amountMinor,
        merchant: src.name,
        description: isCardPay ? `Card Payment from ${src.name}` : `Transfer from ${src.name}`,
        transactionDate: params.transferDate,
        paymentMethod: "bank_transfer",
        notes: params.notes ?? "",
        subcategory: "",
        tagsJson: "[]",
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const [createdTransfer] = await tx
      .insert(financialTransfers)
      .values({
        id: transferId,
        userId: params.userId,
        sourceAccountId: src.id,
        destinationAccountId: dst.id,
        amountMinor: params.amountMinor,
        outgoingTransactionId: outTxId,
        incomingTransactionId: inTxId,
        transferDate: params.transferDate,
        notes: params.notes ?? "",
        isCardPayment: isCardPay,
        idempotencyKey: params.idempotencyKey || null,
        createdAt: now,
      })
      .returning();

    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} - ${params.amountMinor}`,
        updatedAt: now,
      })
      .where(and(eq(financialAccounts.id, src.id), eq(financialAccounts.userId, params.userId)));

    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} + ${params.amountMinor}`,
        updatedAt: now,
      })
      .where(and(eq(financialAccounts.id, dst.id), eq(financialAccounts.userId, params.userId)));

    return createdTransfer;
  });

  await writeAuditLog(db, {
    userId: params.userId,
    action: "transfer.create",
    entityType: "financial_transfer",
    entityId: transfer.id,
    metadata: {
      sourceAccountId: transfer.sourceAccountId,
      destinationAccountId: transfer.destinationAccountId,
      amountMinor: transfer.amountMinor,
    },
  });

  return { transfer, deduplicated: false };
}

export async function reconcileAccountBalance(
  db: AppDb,
  userId: string,
  accountId: string
): Promise<{
  accountId: string;
  openingBalanceMinor: number;
  computedBalanceMinor: number;
  cachedBalanceMinor: number;
  discrepancyMinor: number;
  reconciled: boolean;
}> {
  const acctRows = await db
    .select()
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, accountId), eq(financialAccounts.userId, userId)))
    .limit(1);

  if (acctRows.length === 0) {
    throw Object.assign(new Error("Account not found"), { status: 404 });
  }
  const acct = acctRows[0];

  const txRows = await db
    .select({ type: transactions.type, amountMinor: transactions.amountMinor })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.userId, userId)));

  let ledgerSum = 0;
  for (const row of txRows) {
    ledgerSum += getSignedLedgerDelta(row.type, row.amountMinor);
  }

  const computedBalanceMinor = acct.openingBalanceMinor + ledgerSum;
  const discrepancyMinor = acct.currentBalanceMinor - computedBalanceMinor;

  if (discrepancyMinor !== 0) {
    await db
      .update(financialAccounts)
      .set({
        currentBalanceMinor: computedBalanceMinor,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(financialAccounts.id, accountId), eq(financialAccounts.userId, userId)));
  }

  return {
    accountId,
    openingBalanceMinor: acct.openingBalanceMinor,
    computedBalanceMinor,
    cachedBalanceMinor: acct.currentBalanceMinor,
    discrepancyMinor,
    reconciled: discrepancyMinor === 0,
  };
}
