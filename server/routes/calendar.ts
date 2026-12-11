import { Hono } from "hono";
import { and, eq, gte, lte } from "drizzle-orm";
import { emiInstallments, loans, recurringTransactions } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import { getMonthDateRange, getZonedMonthKey } from "../../shared/dates.js";

export const calendarRoutes = new Hono<{ Variables: AppVariables }>();

calendarRoutes.use("*", requireAuth);

calendarRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const month = c.req.query("month") || getZonedMonthKey();
  const { startDate, endDate } = getMonthDateRange(month);

  const [emis, recurrings] = await Promise.all([
    db
      .select({
        id: emiInstallments.id,
        dueDate: emiInstallments.dueDate,
        totalAmountMinor: emiInstallments.totalAmountMinor,
        status: emiInstallments.status,
        installmentNumber: emiInstallments.installmentNumber,
        loanName: loans.name,
        lender: loans.lender,
      })
      .from(emiInstallments)
      .innerJoin(loans, eq(emiInstallments.loanId, loans.id))
      .where(
        and(
          eq(emiInstallments.userId, currentUser.id),
          gte(emiInstallments.dueDate, startDate),
          lte(emiInstallments.dueDate, endDate)
        )
      ),
    db
      .select()
      .from(recurringTransactions)
      .where(
        and(
          eq(recurringTransactions.userId, currentUser.id),
          eq(recurringTransactions.isActive, true)
        )
      ),
  ]);

  const events: Array<{
    id: string;
    date: string;
    title: string;
    subtitle: string;
    amountMinor: number;
    kind: "emi" | "salary" | "subscription" | "bill" | "recurring";
    status?: string;
  }> = [];

  for (const e of emis) {
    events.push({
      id: `emi-${e.id}`,
      date: e.dueDate,
      title: `${e.loanName} EMI #${e.installmentNumber}`,
      subtitle: e.lender,
      amountMinor: e.totalAmountMinor,
      kind: "emi",
      status: e.status,
    });
  }

  for (const r of recurrings) {
    if (r.nextExecutionDate >= startDate && r.nextExecutionDate <= endDate) {
      const text = `${r.merchant} ${r.description}`.toLowerCase();
      const kind =
        r.transactionType === "income"
          ? "salary"
          : /netflix|spotify|prime|youtube|subscription/.test(text)
          ? "subscription"
          : /electricity|water|broadband|bill|rent|recharge/.test(text)
          ? "bill"
          : "recurring";

      events.push({
        id: `rec-${r.id}`,
        date: r.nextExecutionDate,
        title: r.merchant || r.description || "Recurring Transaction",
        subtitle: `${r.frequency} • ${r.transactionType}`,
        amountMinor: r.amountMinor,
        kind,
        status: "scheduled",
      });
    }
  }

  events.sort((a, b) => a.date.localeCompare(b.date));

  return c.json({ month, startDate, endDate, events });
});
