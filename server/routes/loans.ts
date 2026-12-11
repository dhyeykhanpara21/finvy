import crypto from "node:crypto";
import { Hono } from "hono";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  categories,
  emiInstallments,
  financialAccounts,
  loans,
  transactions,
} from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { createLoanSchema, payEmiSchema, prepayLoanSchema } from "../../shared/validators.js";
import { calculateReducingBalanceEmi, generateEmiSchedule } from "../../shared/emi.js";
import { writeAuditLog } from "../services/audit.js";
import { getZonedTodayIso } from "../../shared/dates.js";

export const loanRoutes = new Hono<{ Variables: AppVariables }>();

loanRoutes.use("*", requireAuth);

loanRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const today = getZonedTodayIso();

  const loanRows = await db
    .select()
    .from(loans)
    .where(eq(loans.userId, currentUser.id))
    .orderBy(desc(loans.createdAt));

  const installmentRows = await db
    .select()
    .from(emiInstallments)
    .where(eq(emiInstallments.userId, currentUser.id))
    .orderBy(asc(emiInstallments.dueDate), asc(emiInstallments.installmentNumber));

  const byLoan = new Map<string, typeof installmentRows>();
  for (const inst of installmentRows) {
    const arr = byLoan.get(inst.loanId) || [];
    arr.push(inst);
    byLoan.set(inst.loanId, arr);
  }

  let totalOutstandingMinor = 0;
  let monthlyEmiMinor = 0;
  let activeCount = 0;

  const enriched = loanRows.map((loan) => {
    const rows = byLoan.get(loan.id) || [];
    const paidRows = rows.filter((r) => r.status === "paid");
    const totalInterestPaidMinor = paidRows.reduce((s, r) => s + r.interestMinor, 0);
    const totalPrincipalPaidMinor = loan.principalMinor - loan.outstandingPrincipalMinor;
    const remainingInstallments = rows.filter((r) => r.status !== "paid").length;
    const overdueCount = rows.filter(
      (r) => r.status === "pending" && r.dueDate < today
    ).length;

    if (loan.status === "active") {
      totalOutstandingMinor += loan.outstandingPrincipalMinor;
      monthlyEmiMinor += loan.emiMinor;
      activeCount += 1;
    }

    return {
      ...loan,
      remainingInstallments,
      paidInstallments: paidRows.length,
      totalInterestPaidMinor,
      totalPrincipalPaidMinor,
      overdueCount,
      progressPct: Math.min(
        100,
        Math.round(((loan.principalMinor - loan.outstandingPrincipalMinor) / loan.principalMinor) * 100)
      ),
      installments: rows.map((r) => ({
        ...r,
        effectiveStatus: r.status === "pending" && r.dueDate < today ? "overdue" : r.status,
      })),
    };
  });

  return c.json({
    loans: enriched,
    summary: {
      totalOutstandingMinor,
      monthlyEmiMinor,
      activeCount,
    },
  });
});

loanRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json();
  const parsed = createLoanSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid loan data" }, 400);
  }

  if (parsed.data.paymentAccountId) {
    const [acct] = await db
      .select({ id: financialAccounts.id })
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, parsed.data.paymentAccountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      )
      .limit(1);
    if (!acct) return c.json({ error: "Payment account not found" }, 404);
  }

  const emiMinor =
    parsed.data.emiMinor ||
    calculateReducingBalanceEmi(
      parsed.data.principalMinor,
      parsed.data.annualInterestRate,
      parsed.data.tenureMonths
    );

  const schedule = generateEmiSchedule({
    principalMinor: parsed.data.principalMinor,
    annualInterestRate: parsed.data.annualInterestRate,
    tenureMonths: parsed.data.tenureMonths,
    firstDueDate: parsed.data.dueDate,
    customEmiMinor: emiMinor,
  });

  const loanId = crypto.randomUUID();
  const now = new Date().toISOString();

  const createdLoan = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(loans)
      .values({
        id: loanId,
        userId: currentUser.id,
        name: parsed.data.name,
        lender: parsed.data.lender,
        loanType: parsed.data.loanType,
        principalMinor: parsed.data.principalMinor,
        annualInterestRate: parsed.data.annualInterestRate,
        tenureMonths: parsed.data.tenureMonths,
        emiMinor,
        startDate: parsed.data.startDate,
        nextDueDate: schedule[0]?.dueDate || parsed.data.dueDate,
        outstandingPrincipalMinor: parsed.data.principalMinor,
        paymentAccountId: parsed.data.paymentAccountId ?? null,
        status: "active",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (schedule.length > 0) {
      await tx.insert(emiInstallments).values(
        schedule.map((row) => ({
          id: crypto.randomUUID(),
          userId: currentUser.id,
          loanId,
          installmentNumber: row.installmentNumber,
          dueDate: row.dueDate,
          principalMinor: row.principalMinor,
          interestMinor: row.interestMinor,
          totalAmountMinor: row.totalAmountMinor,
          paidAmountMinor: 0,
          status: "pending",
          createdAt: now,
        }))
      );
    }

    return inserted;
  });

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "loan.create",
    entityType: "loan",
    entityId: loanId,
    metadata: { name: createdLoan.name, principalMinor: createdLoan.principalMinor },
  });

  return c.json({ loan: createdLoan }, 201);
});

loanRoutes.patch("/:id", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const body = await c.req.json();

  const [existing] = await db
    .select()
    .from(loans)
    .where(and(eq(loans.id, id), eq(loans.userId, currentUser.id)))
    .limit(1);

  if (!existing) return c.json({ error: "Loan not found" }, 404);

  const [updated] = await db
    .update(loans)
    .set({
      name: typeof body.name === "string" ? body.name.trim() || existing.name : existing.name,
      lender:
        typeof body.lender === "string" ? body.lender.trim() || existing.lender : existing.lender,
      paymentAccountId:
        body.paymentAccountId !== undefined ? body.paymentAccountId : existing.paymentAccountId,
      status:
        body.status === "active" || body.status === "completed" || body.status === "closed"
          ? body.status
          : existing.status,
      updatedAt: new Date().toISOString(),
    })
    .where(and(eq(loans.id, id), eq(loans.userId, currentUser.id)))
    .returning();

  return c.json({ loan: updated });
});

loanRoutes.post("/:id/prepay", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const body = await c.req.json();
  const parsed = prepayLoanSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid prepayment" }, 400);
  }

  const result = await db.transaction(async (tx) => {
    const [loan] = await tx
      .select()
      .from(loans)
      .where(and(eq(loans.id, id), eq(loans.userId, currentUser.id)))
      .limit(1);

    if (!loan) throw Object.assign(new Error("Loan not found"), { status: 404 });
    if (loan.status !== "active") {
      throw Object.assign(new Error("Loan is already closed or completed"), { status: 400 });
    }

    const [acct] = await tx
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, parsed.data.accountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      )
      .limit(1);

    if (!acct) throw Object.assign(new Error("Payment account not found"), { status: 404 });

    const payMinor = Math.min(parsed.data.amountMinor, loan.outstandingPrincipalMinor);
    if (payMinor <= 0) {
      throw Object.assign(new Error("Nothing left to prepay"), { status: 400 });
    }

    const [emiCat] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.userId, currentUser.id), eq(categories.name, "EMI")))
      .limit(1);

    const now = new Date().toISOString();
    const paidIso = parsed.data.paymentDate || now;
    const txId = crypto.randomUUID();

    await tx.insert(transactions).values({
      id: txId,
      userId: currentUser.id,
      accountId: acct.id,
      categoryId: emiCat?.id ?? null,
      type: "expense",
      amountMinor: payMinor,
      merchant: loan.lender,
      description: `Loan Prepayment - ${loan.name}`,
      transactionDate: paidIso,
      paymentMethod: "bank_transfer",
      notes: parsed.data.notes || `Principal prepayment for ${loan.name}`,
      subcategory: "Prepayment",
      tagsJson: JSON.stringify(["loan-prepayment"]),
      idempotencyKey: parsed.data.idempotencyKey || null,
      createdAt: now,
      updatedAt: now,
    });

    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} - ${payMinor}`,
        updatedAt: now,
      })
      .where(and(eq(financialAccounts.id, acct.id), eq(financialAccounts.userId, currentUser.id)));

    const newOutstanding = Math.max(0, loan.outstandingPrincipalMinor - payMinor);
    const nextStatus = newOutstanding === 0 ? "completed" : "active";

    // Regenerate remaining unpaid installments for reduced principal
    const unpaid = await tx
      .select()
      .from(emiInstallments)
      .where(
        and(
          eq(emiInstallments.loanId, loan.id),
          eq(emiInstallments.userId, currentUser.id),
          eq(emiInstallments.status, "pending")
        )
      )
      .orderBy(asc(emiInstallments.installmentNumber));

    await tx
      .delete(emiInstallments)
      .where(
        and(
          eq(emiInstallments.loanId, loan.id),
          eq(emiInstallments.userId, currentUser.id),
          eq(emiInstallments.status, "pending")
        )
      );

    let nextDueDate = loan.nextDueDate;
    if (newOutstanding > 0 && unpaid.length > 0) {
      const startInstNum = unpaid[0].installmentNumber;
      const newSchedule = generateEmiSchedule({
        principalMinor: newOutstanding,
        annualInterestRate: loan.annualInterestRate,
        tenureMonths: unpaid.length,
        firstDueDate: unpaid[0].dueDate,
        customEmiMinor: loan.emiMinor,
      });

      if (newSchedule.length > 0) {
        nextDueDate = newSchedule[0].dueDate;
        await tx.insert(emiInstallments).values(
          newSchedule.map((row, idx) => ({
            id: crypto.randomUUID(),
            userId: currentUser.id,
            loanId: loan.id,
            installmentNumber: startInstNum + idx,
            dueDate: row.dueDate,
            principalMinor: row.principalMinor,
            interestMinor: row.interestMinor,
            totalAmountMinor: row.totalAmountMinor,
            paidAmountMinor: 0,
            status: "pending",
            createdAt: now,
          }))
        );
      }
    }

    const [updatedLoan] = await tx
      .update(loans)
      .set({
        outstandingPrincipalMinor: newOutstanding,
        status: nextStatus,
        nextDueDate,
        updatedAt: now,
      })
      .where(and(eq(loans.id, loan.id), eq(loans.userId, currentUser.id)))
      .returning();

    return { loan: updatedLoan, transactionId: txId };
  });

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "loan.prepay",
    entityType: "loan",
    entityId: id,
  });

  return c.json(result);
});

export const emiRoutes = new Hono<{ Variables: AppVariables }>();

emiRoutes.use("*", requireAuth);

emiRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const statusFilter = c.req.query("status");
  const today = getZonedTodayIso();

  const rows = await db
    .select({
      id: emiInstallments.id,
      loanId: emiInstallments.loanId,
      installmentNumber: emiInstallments.installmentNumber,
      dueDate: emiInstallments.dueDate,
      principalMinor: emiInstallments.principalMinor,
      interestMinor: emiInstallments.interestMinor,
      totalAmountMinor: emiInstallments.totalAmountMinor,
      paidAmountMinor: emiInstallments.paidAmountMinor,
      status: emiInstallments.status,
      paidAt: emiInstallments.paidAt,
      transactionId: emiInstallments.transactionId,
      loanName: loans.name,
      lender: loans.lender,
      loanType: loans.loanType,
      paymentAccountId: loans.paymentAccountId,
    })
    .from(emiInstallments)
    .innerJoin(loans, eq(emiInstallments.loanId, loans.id))
    .where(eq(emiInstallments.userId, currentUser.id))
    .orderBy(asc(emiInstallments.dueDate), asc(emiInstallments.installmentNumber));

  const mapped = rows.map((r) => ({
    ...r,
    effectiveStatus: r.status === "pending" && r.dueDate < today ? "overdue" : r.status,
  }));

  const filtered =
    statusFilter && statusFilter !== "all"
      ? mapped.filter((r) => r.effectiveStatus === statusFilter)
      : mapped;

  return c.json({ installments: filtered });
});

emiRoutes.post("/:id/pay", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const installmentId = c.req.param("id");
  const body = await c.req.json();
  const parsed = payEmiSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid EMI payment" }, 400);
  }

  const result = await db.transaction(async (tx) => {
    const [inst] = await tx
      .select()
      .from(emiInstallments)
      .where(
        and(
          eq(emiInstallments.id, installmentId),
          eq(emiInstallments.userId, currentUser.id)
        )
      )
      .limit(1);

    if (!inst) throw Object.assign(new Error("Installment not found"), { status: 404 });
    if (inst.status === "paid") {
      throw Object.assign(new Error("This EMI installment is already paid"), { status: 400 });
    }

    const [loan] = await tx
      .select()
      .from(loans)
      .where(and(eq(loans.id, inst.loanId), eq(loans.userId, currentUser.id)))
      .limit(1);

    if (!loan) throw Object.assign(new Error("Loan not found"), { status: 404 });

    const [acct] = await tx
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, parsed.data.accountId),
          eq(financialAccounts.userId, currentUser.id)
        )
      )
      .limit(1);

    if (!acct) throw Object.assign(new Error("Payment account not found"), { status: 404 });
    if (acct.isArchived) {
      throw Object.assign(new Error("Cannot pay EMI from an archived account"), { status: 400 });
    }

    const payMinor = parsed.data.amountMinor ?? inst.totalAmountMinor;
    const now = new Date().toISOString();
    const paidAt = parsed.data.paidDate || now;

    const [emiCat] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.userId, currentUser.id), eq(categories.name, "EMI")))
      .limit(1);

    const txId = crypto.randomUUID();
    await tx.insert(transactions).values({
      id: txId,
      userId: currentUser.id,
      accountId: acct.id,
      categoryId: emiCat?.id ?? null,
      type: "expense",
      amountMinor: payMinor,
      merchant: loan.lender,
      description: `${loan.name} - EMI #${inst.installmentNumber}`,
      transactionDate: paidAt,
      paymentMethod: "auto_debit",
      notes:
        parsed.data.notes ||
        `Principal: ${inst.principalMinor}, Interest: ${inst.interestMinor}`,
      subcategory: "EMI",
      tagsJson: JSON.stringify(["emi", `loan:${loan.id}`]),
      idempotencyKey: parsed.data.idempotencyKey || null,
      createdAt: now,
      updatedAt: now,
    });

    await tx
      .update(financialAccounts)
      .set({
        currentBalanceMinor: sql`${financialAccounts.currentBalanceMinor} - ${payMinor}`,
        updatedAt: now,
      })
      .where(and(eq(financialAccounts.id, acct.id), eq(financialAccounts.userId, currentUser.id)));

    const [updatedInst] = await tx
      .update(emiInstallments)
      .set({
        paidAmountMinor: payMinor,
        status: "paid",
        paidAt,
        transactionId: txId,
      })
      .where(and(eq(emiInstallments.id, inst.id), eq(emiInstallments.userId, currentUser.id)))
      .returning();

    const nextPending = await tx
      .select()
      .from(emiInstallments)
      .where(
        and(
          eq(emiInstallments.loanId, loan.id),
          eq(emiInstallments.userId, currentUser.id),
          eq(emiInstallments.status, "pending")
        )
      )
      .orderBy(asc(emiInstallments.dueDate))
      .limit(1);

    const newOutstanding = Math.max(0, loan.outstandingPrincipalMinor - inst.principalMinor);
    const [updatedLoan] = await tx
      .update(loans)
      .set({
        outstandingPrincipalMinor: newOutstanding,
        nextDueDate: nextPending[0]?.dueDate || loan.nextDueDate,
        status: newOutstanding === 0 || nextPending.length === 0 ? "completed" : "active",
        updatedAt: now,
      })
      .where(and(eq(loans.id, loan.id), eq(loans.userId, currentUser.id)))
      .returning();

    return { installment: updatedInst, loan: updatedLoan, transactionId: txId };
  });

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "emi.pay",
    entityType: "emi_installment",
    entityId: installmentId,
    metadata: { accountId: parsed.data.accountId },
  });

  return c.json(result);
});
