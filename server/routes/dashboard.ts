import { Hono } from "hono";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import {
  budgets,
  categories,
  emiInstallments,
  financialAccounts,
  loans,
  profiles,
  savingsGoals,
  transactions,
} from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import {
  getInclusiveRangeBounds,
  getMonthDateRange,
  getZonedMonthKey,
  getZonedTodayIso,
} from "../../shared/dates.js";

export const dashboardRoutes = new Hono<{ Variables: AppVariables }>();

dashboardRoutes.use("*", requireAuth);

/**
 * Fast first-screen dashboard summary endpoint.
 * Fetches strictly the summary metrics, upcoming EMI, budget progress, and 5 recent transactions.
 */
dashboardRoutes.get("/summary", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, currentUser.id))
    .limit(1);

  const timezone = profile?.timezone || "Asia/Kolkata";
  const currency = profile?.currency || "INR";

  const monthParam = c.req.query("month") || getZonedMonthKey(new Date(), timezone);
  const customStart = c.req.query("startDate");
  const customEnd = c.req.query("endDate");

  const { startDate, endDate } =
    customStart && customEnd
      ? { startDate: customStart, endDate: customEnd }
      : getMonthDateRange(monthParam);

  const { startIso, endIso } = getInclusiveRangeBounds(startDate, endDate, timezone);

  // Previous month range for % comparison
  const [py, pm] = monthParam.split("-").map(Number);
  const prevDate = new Date(Date.UTC(py, pm - 2, 1));
  const prevMonthKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, "0")}`;
  const prevRange = getMonthDateRange(prevMonthKey);
  const prevBounds = getInclusiveRangeBounds(prevRange.startDate, prevRange.endDate, timezone);

  const [
    accountRows,
    currentPeriodTx,
    prevPeriodTx,
    goalRows,
    loanRows,
    upcomingEmiRows,
    activeBudgets,
    recentTx,
  ] = await Promise.all([
    db
      .select()
      .from(financialAccounts)
      .where(
        and(eq(financialAccounts.userId, currentUser.id), eq(financialAccounts.isArchived, false))
      ),
    db
      .select({ type: transactions.type, amountMinor: transactions.amountMinor })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, currentUser.id),
          gte(transactions.transactionDate, startIso),
          lte(transactions.transactionDate, endIso)
        )
      ),
    db
      .select({ type: transactions.type, amountMinor: transactions.amountMinor })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, currentUser.id),
          gte(transactions.transactionDate, prevBounds.startIso),
          lte(transactions.transactionDate, prevBounds.endIso)
        )
      ),
    db
      .select({ currentAmountMinor: savingsGoals.currentAmountMinor })
      .from(savingsGoals)
      .where(eq(savingsGoals.userId, currentUser.id)),
    db
      .select({
        outstandingPrincipalMinor: loans.outstandingPrincipalMinor,
        emiMinor: loans.emiMinor,
        status: loans.status,
      })
      .from(loans)
      .where(and(eq(loans.userId, currentUser.id), eq(loans.status, "active"))),
    db
      .select({
        id: emiInstallments.id,
        dueDate: emiInstallments.dueDate,
        totalAmountMinor: emiInstallments.totalAmountMinor,
        installmentNumber: emiInstallments.installmentNumber,
        loanName: loans.name,
        loanId: loans.id,
      })
      .from(emiInstallments)
      .innerJoin(loans, eq(emiInstallments.loanId, loans.id))
      .where(
        and(eq(emiInstallments.userId, currentUser.id), eq(emiInstallments.status, "pending"))
      )
      .orderBy(asc(emiInstallments.dueDate))
      .limit(1),
    db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.userId, currentUser.id),
          lte(budgets.startDate, endDate),
          gte(budgets.endDate, startDate)
        )
      )
      .limit(1),
    db
      .select({
        id: transactions.id,
        type: transactions.type,
        amountMinor: transactions.amountMinor,
        merchant: transactions.merchant,
        description: transactions.description,
        transactionDate: transactions.transactionDate,
        accountName: financialAccounts.name,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
      })
      .from(transactions)
      .leftJoin(financialAccounts, eq(transactions.accountId, financialAccounts.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(eq(transactions.userId, currentUser.id))
      .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt))
      .limit(5),
  ]);

  let totalBalanceMinor = 0;
  let availableBalanceMinor = 0;
  for (const a of accountRows) {
    totalBalanceMinor += a.currentBalanceMinor;
    if (a.type !== "credit_card") availableBalanceMinor += a.currentBalanceMinor;
  }

  let monthlyIncomeMinor = 0;
  let monthlyExpenseMinor = 0;
  for (const t of currentPeriodTx) {
    if (t.type === "income") monthlyIncomeMinor += t.amountMinor;
    else if (t.type === "expense") monthlyExpenseMinor += t.amountMinor;
  }

  let prevNet = 0;
  for (const t of prevPeriodTx) {
    if (t.type === "income") prevNet += t.amountMinor;
    else if (t.type === "expense") prevNet -= t.amountMinor;
  }
  const currNet = monthlyIncomeMinor - monthlyExpenseMinor;
  const netDeltaPct =
    prevNet !== 0 ? Math.round(((currNet - prevNet) / Math.abs(prevNet)) * 100) : 0;

  const totalSavingsMinor = goalRows.reduce((s, g) => s + g.currentAmountMinor, 0);
  const outstandingLoanMinor = loanRows.reduce((s, l) => s + l.outstandingPrincipalMinor, 0);
  const monthlyEmiDueMinor = loanRows.reduce((s, l) => s + l.emiMinor, 0);

  const primaryBudget = activeBudgets[0];
  const budgetProgress = primaryBudget
    ? {
        id: primaryBudget.id,
        name: primaryBudget.name,
        limitMinor: primaryBudget.totalLimitMinor,
        spentMinor: monthlyExpenseMinor,
        pctUsed: Math.round((monthlyExpenseMinor / primaryBudget.totalLimitMinor) * 100),
      }
    : null;

  const today = getZonedTodayIso(timezone);
  const upcomingEmi = upcomingEmiRows[0]
    ? {
        ...upcomingEmiRows[0],
        isOverdue: upcomingEmiRows[0].dueDate < today,
      }
    : null;

  return c.json({
    period: { month: monthParam, startDate, endDate, timezone, currency },
    totalBalanceMinor,
    availableBalanceMinor,
    monthlyIncomeMinor,
    monthlyExpenseMinor,
    netDeltaPct,
    totalSavingsMinor,
    outstandingLoanMinor,
    monthlyEmiDueMinor,
    upcomingEmi,
    budgetProgress,
    recentTransactions: recentTx,
  });
});
