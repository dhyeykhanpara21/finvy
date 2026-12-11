import crypto from "node:crypto";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import {
  budgets,
  emiInstallments,
  financialAccounts,
  loans,
  notifications,
  profiles,
  recurringTransactions,
  transactions,
} from "../db/schema.js";
import type { AppDb } from "../db/index.js";
import { getZonedTodayIso } from "../../shared/dates.js";
import { formatCurrency } from "../../shared/money.js";

export async function refreshUserNotifications(db: AppDb, userId: string): Promise<void> {
  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  if (!profile) return;

  let prefs = {
    upcomingEmi: true,
    overduePayments: true,
    budgetAlerts: true,
    recurringReminders: true,
    lowBalanceWarnings: true,
    lowBalanceThresholdMinor: 500000,
    pushEnabled: false,
  };
  try {
    prefs = { ...prefs, ...JSON.parse(profile.notificationPrefs) };
  } catch {
    // use defaults
  }

  const today = getZonedTodayIso(profile.timezone || "Asia/Kolkata");
  const soonDate = new Date();
  soonDate.setUTCDate(soonDate.getUTCDate() + 5);
  const soonIso = soonDate.toISOString().slice(0, 10);

  const existingNotifs = await db
    .select({ title: notifications.title, scheduledAt: notifications.scheduledAt })
    .from(notifications)
    .where(eq(notifications.userId, userId));

  const seenKeys = new Set(existingNotifs.map((n) => `${n.title}::${n.scheduledAt.slice(0, 10)}`));
  const toInsert: Array<{
    id: string;
    userId: string;
    title: string;
    message: string;
    type: string;
    scheduledAt: string;
  }> = [];

  // 1. Overdue & upcoming EMIs
  if (prefs.overduePayments || prefs.upcomingEmi) {
    const pendingEmis = await db
      .select({
        id: emiInstallments.id,
        dueDate: emiInstallments.dueDate,
        totalAmountMinor: emiInstallments.totalAmountMinor,
        installmentNumber: emiInstallments.installmentNumber,
        loanName: loans.name,
      })
      .from(emiInstallments)
      .innerJoin(loans, eq(emiInstallments.loanId, loans.id))
      .where(
        and(
          eq(emiInstallments.userId, userId),
          eq(emiInstallments.status, "pending"),
          lte(emiInstallments.dueDate, soonIso)
        )
      );

    for (const emi of pendingEmis) {
      const isOverdue = emi.dueDate < today;
      if (isOverdue && !prefs.overduePayments) continue;
      if (!isOverdue && !prefs.upcomingEmi) continue;

      const title = isOverdue
        ? `Overdue EMI: ${emi.loanName}`
        : `Upcoming EMI: ${emi.loanName}`;
      const key = `${title}::${emi.dueDate}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        toInsert.push({
          id: crypto.randomUUID(),
          userId,
          title,
          message: `Installment #${emi.installmentNumber} of ${formatCurrency(
            emi.totalAmountMinor,
            { currency: profile.currency }
          )} was due on ${emi.dueDate}.`,
          type: isOverdue ? "emi_overdue" : "emi_upcoming",
          scheduledAt: emi.dueDate,
        });
      }
    }
  }

  // 2. Budget alerts
  if (prefs.budgetAlerts) {
    const activeBudgets = await db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.userId, userId),
          lte(budgets.startDate, today),
          gte(budgets.endDate, today)
        )
      );

    for (const b of activeBudgets) {
      const [spentRow] = await db
        .select({
          total: sql<number>`coalesce(sum(${transactions.amountMinor}), 0)`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.type, "expense"),
            gte(transactions.transactionDate, `${b.startDate}T00:00:00`),
            lte(transactions.transactionDate, `${b.endDate}T23:59:59.999Z`)
          )
        );

      const spent = Number(spentRow?.total || 0);
      const pct = Math.round((spent / b.totalLimitMinor) * 100);
      if (pct >= b.alertThresholdPct) {
        const title = `Budget Alert: ${b.name} (${pct}%)`;
        const key = `${title}::${today}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          toInsert.push({
            id: crypto.randomUUID(),
            userId,
            title,
            message: `You have used ${formatCurrency(spent, {
              currency: profile.currency,
            })} of ${formatCurrency(b.totalLimitMinor, { currency: profile.currency })}.`,
            type: "budget_alert",
            scheduledAt: today,
          });
        }
      }
    }
  }

  // 3. Low balance warnings
  if (prefs.lowBalanceWarnings) {
    const accounts = await db
      .select()
      .from(financialAccounts)
      .where(and(eq(financialAccounts.userId, userId), eq(financialAccounts.isArchived, false)));

    for (const acct of accounts) {
      if (
        acct.type !== "credit_card" &&
        acct.currentBalanceMinor < prefs.lowBalanceThresholdMinor
      ) {
        const title = `Low Balance: ${acct.name}`;
        const key = `${title}::${today}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          toInsert.push({
            id: crypto.randomUUID(),
            userId,
            title,
            message: `${acct.name} balance is ${formatCurrency(acct.currentBalanceMinor, {
              currency: acct.currency,
            })}.`,
            type: "low_balance",
            scheduledAt: today,
          });
        }
      }
    }
  }

  // 4. Recurring reminders
  if (prefs.recurringReminders) {
    const upcomingRec = await db
      .select()
      .from(recurringTransactions)
      .where(
        and(
          eq(recurringTransactions.userId, userId),
          eq(recurringTransactions.isActive, true),
          lte(recurringTransactions.nextExecutionDate, soonIso)
        )
      );

    for (const rec of upcomingRec) {
      const label = rec.merchant || rec.description || "Recurring payment";
      const title = `Recurring Reminder: ${label}`;
      const key = `${title}::${rec.nextExecutionDate}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        toInsert.push({
          id: crypto.randomUUID(),
          userId,
          title,
          message: `${rec.transactionType === "income" ? "Expected credit" : "Scheduled debit"} of ${formatCurrency(
            rec.amountMinor,
            { currency: profile.currency }
          )} on ${rec.nextExecutionDate}.`,
          type: "recurring_reminder",
          scheduledAt: rec.nextExecutionDate,
        });
      }
    }
  }

  if (toInsert.length > 0) {
    await db.insert(notifications).values(toInsert);
  }
}
