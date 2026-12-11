import { Hono } from "hono";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import {
  categories,
  emiInstallments,
  financialAccounts,
  profiles,
  transactions,
} from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { getInclusiveRangeBounds, getPeriodDateRange } from "../../shared/dates.js";
import { formatCurrency } from "../../shared/money.js";

export const reportRoutes = new Hono<{ Variables: AppVariables }>();

reportRoutes.use("*", requireAuth);

async function resolveBounds(
  db: AppVariables["db"],
  userId: string,
  query: Record<string, string | undefined>
) {
  const [profile] = await db
    .select({ timezone: profiles.timezone, currency: profiles.currency })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  const timezone = profile?.timezone || "Asia/Kolkata";
  const currency = profile?.currency || "INR";

  let startDate = query.startDate;
  let endDate = query.endDate;

  if (!startDate || !endDate) {
    const period = (query.period || "monthly") as
      | "daily"
      | "weekly"
      | "monthly"
      | "annual";
    const range = getPeriodDateRange(period, new Date(), timezone);
    startDate = startDate || range.startDate;
    endDate = endDate || range.endDate;
  }

  const { startIso, endIso } = getInclusiveRangeBounds(startDate, endDate, timezone);
  return { startDate, endDate, startIso, endIso, timezone, currency };
}

reportRoutes.get("/summary", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const { startDate, endDate, startIso, endIso, timezone, currency } = await resolveBounds(
    db,
    currentUser.id,
    c.req.query()
  );

  const txRows = await db
    .select({
      id: transactions.id,
      type: transactions.type,
      amountMinor: transactions.amountMinor,
      accountId: transactions.accountId,
      categoryId: transactions.categoryId,
      transactionDate: transactions.transactionDate,
      merchant: transactions.merchant,
      description: transactions.description,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, currentUser.id),
        gte(transactions.transactionDate, startIso),
        lte(transactions.transactionDate, endIso)
      )
    )
    .orderBy(desc(transactions.transactionDate));

  const emiPaidRows = await db
    .select({
      paidAmountMinor: emiInstallments.paidAmountMinor,
      principalMinor: emiInstallments.principalMinor,
      interestMinor: emiInstallments.interestMinor,
      paidAt: emiInstallments.paidAt,
    })
    .from(emiInstallments)
    .where(
      and(
        eq(emiInstallments.userId, currentUser.id),
        eq(emiInstallments.status, "paid"),
        gte(emiInstallments.paidAt, startIso),
        lte(emiInstallments.paidAt, endIso)
      )
    );

  // Exclude internal transfers and card_payment from income/expense totals
  let totalIncomeMinor = 0;
  let totalExpenseMinor = 0;
  for (const row of txRows) {
    if (row.type === "income") totalIncomeMinor += row.amountMinor;
    else if (row.type === "expense") totalExpenseMinor += row.amountMinor;
  }

  const emiPaidMinor = emiPaidRows.reduce((s, r) => s + r.paidAmountMinor, 0);
  const emiPrincipalPaidMinor = emiPaidRows.reduce((s, r) => s + r.principalMinor, 0);
  const emiInterestPaidMinor = emiPaidRows.reduce((s, r) => s + r.interestMinor, 0);

  const netCashFlowMinor = totalIncomeMinor - totalExpenseMinor;
  const savingsRatePct =
    totalIncomeMinor > 0
      ? Math.round(((totalIncomeMinor - totalExpenseMinor) / totalIncomeMinor) * 100)
      : 0;

  return c.json({
    range: { startDate, endDate, timezone, currency },
    totalIncomeMinor,
    totalExpenseMinor,
    netCashFlowMinor,
    emiPaidMinor,
    emiPrincipalPaidMinor,
    emiInterestPaidMinor,
    savingsRatePct,
    transactionCount: txRows.length,
  });
});

reportRoutes.get("/categories", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const type = c.req.query("type") === "income" ? "income" : "expense";
  const { startIso, endIso } = await resolveBounds(db, currentUser.id, c.req.query());

  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      amountMinor: transactions.amountMinor,
      categoryName: categories.name,
      categoryColor: categories.color,
      categoryIcon: categories.icon,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(
      and(
        eq(transactions.userId, currentUser.id),
        eq(transactions.type, type),
        gte(transactions.transactionDate, startIso),
        lte(transactions.transactionDate, endIso)
      )
    );

  const grouped = new Map<
    string,
    { categoryId: string; name: string; color: string; icon: string; amountMinor: number }
  >();
  let totalMinor = 0;

  for (const r of rows) {
    totalMinor += r.amountMinor;
    const key = r.categoryId || "uncategorized";
    const prev = grouped.get(key) || {
      categoryId: key,
      name: r.categoryName || "Others",
      color: r.categoryColor || "#64748B",
      icon: r.categoryIcon || "Tag",
      amountMinor: 0,
    };
    prev.amountMinor += r.amountMinor;
    grouped.set(key, prev);
  }

  const breakdown = [...grouped.values()]
    .sort((a, b) => b.amountMinor - a.amountMinor)
    .map((item) => ({
      ...item,
      percentage: totalMinor > 0 ? Math.round((item.amountMinor / totalMinor) * 100) : 0,
    }));

  return c.json({ totalMinor, breakdown });
});

reportRoutes.get("/cashflow", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const monthsBack = Math.min(12, Math.max(1, Number(c.req.query("months") || 6)));

  const now = new Date();
  const startMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (monthsBack - 1), 1));
  const startIso = startMonth.toISOString();

  const rows = await db
    .select({
      type: transactions.type,
      amountMinor: transactions.amountMinor,
      transactionDate: transactions.transactionDate,
      accountId: transactions.accountId,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, currentUser.id), gte(transactions.transactionDate, startIso)));

  const monthBuckets = new Map<
    string,
    { month: string; label: string; incomeMinor: number; expenseMinor: number }
  >();

  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    monthBuckets.set(key, { month: key, label, incomeMinor: 0, expenseMinor: 0 });
  }

  for (const r of rows) {
    const key = r.transactionDate.slice(0, 7);
    const bucket = monthBuckets.get(key);
    if (!bucket) continue;
    if (r.type === "income") bucket.incomeMinor += r.amountMinor;
    else if (r.type === "expense") bucket.expenseMinor += r.amountMinor;
  }

  const accts = await db
    .select({
      id: financialAccounts.id,
      name: financialAccounts.name,
      type: financialAccounts.type,
      currentBalanceMinor: financialAccounts.currentBalanceMinor,
      color: financialAccounts.color,
    })
    .from(financialAccounts)
    .where(and(eq(financialAccounts.userId, currentUser.id), eq(financialAccounts.isArchived, false)));

  return c.json({
    monthlyTrend: [...monthBuckets.values()],
    accountBreakdown: accts,
  });
});

reportRoutes.get("/export", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const format = c.req.query("format") || "csv";
  const { startDate, endDate, startIso, endIso, currency } = await resolveBounds(
    db,
    currentUser.id,
    c.req.query()
  );

  const rows = await db
    .select({
      id: transactions.id,
      transactionDate: transactions.transactionDate,
      type: transactions.type,
      amountMinor: transactions.amountMinor,
      merchant: transactions.merchant,
      description: transactions.description,
      paymentMethod: transactions.paymentMethod,
      notes: transactions.notes,
      accountName: financialAccounts.name,
      categoryName: categories.name,
    })
    .from(transactions)
    .leftJoin(financialAccounts, eq(transactions.accountId, financialAccounts.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(
      and(
        eq(transactions.userId, currentUser.id),
        gte(transactions.transactionDate, startIso),
        lte(transactions.transactionDate, endIso)
      )
    )
    .orderBy(desc(transactions.transactionDate));

  if (format === "json") {
    return c.json({ startDate, endDate, currency, rows });
  }

  const escapeCsv = (val: string) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const headers = [
    "Date",
    "Type",
    "Category",
    "Merchant",
    "Description",
    "Account",
    "Payment Method",
    `Amount (${currency})`,
    "Formatted Amount",
    "Notes",
  ];

  const csvLines = [
    headers.map(escapeCsv).join(","),
    ...rows.map((r) =>
      [
        r.transactionDate.slice(0, 10),
        r.type,
        r.categoryName || "-",
        r.merchant || "-",
        r.description || "-",
        r.accountName || "-",
        r.paymentMethod,
        (r.amountMinor / 100).toFixed(2),
        formatCurrency(r.amountMinor, { currency, showDecimals: true }),
        r.notes || "",
      ]
        .map(escapeCsv)
        .join(",")
    ),
  ];

  // UTF-8 BOM ensures Excel opens ₹ symbols cleanly
  const content = "\uFEFF" + csvLines.join("\r\n");
  const ext = format === "excel" ? "xls.csv" : "csv";
  return new Response(content, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="finvy-report-${startDate}-to-${endDate}.${ext}"`,
    },
  });
});
