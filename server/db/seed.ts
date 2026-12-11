import "dotenv/config";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "./index.js";
import { runMigrations } from "./migrate.js";
import { auth } from "../auth.js";
import {
  budgets,
  categories,
  emiInstallments,
  financialAccounts,
  loans,
  recurringTransactions,
  savingsGoals,
  user as userTable,
} from "./schema.js";
import { ensureUserProvisioned } from "./provision.js";
import { executeAtomicTransfer, recordTransactionWithBalance } from "../services/ledger.js";
import { calculateReducingBalanceEmi, generateEmiSchedule } from "../../shared/emi.js";
import { getMonthDateRange, getZonedMonthKey } from "../../shared/dates.js";

async function seedDemo() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Demo seeding is strictly disabled in production");
  }

  await runMigrations();

  const demoEmail = "demo@finvy.app";
  const demoPassword = "FinvyDemoUser@2026";

  let [demoUser] = await db
    .select()
    .from(userTable)
    .where(eq(userTable.email, demoEmail))
    .limit(1);

  if (!demoUser) {
    await auth.api.signUpEmail({
      body: {
        name: "Aarav Mehta",
        email: demoEmail,
        password: demoPassword,
      },
    });
    [demoUser] = await db
      .select()
      .from(userTable)
      .where(eq(userTable.email, demoEmail))
      .limit(1);
  }

  await ensureUserProvisioned(db, demoUser);

  const existingAccts = await db
    .select()
    .from(financialAccounts)
    .where(eq(financialAccounts.userId, demoUser.id));

  if (existingAccts.length > 0) {
    console.log("[seed] Demo user already seeded:", demoEmail, "/", demoPassword);
    return;
  }

  const now = new Date().toISOString();
  const acctIds = {
    hdfc: crypto.randomUUID(),
    icici: crypto.randomUUID(),
    cash: crypto.randomUUID(),
    phonepe: crypto.randomUUID(),
    sbiCard: crypto.randomUUID(),
  };

  await db.insert(financialAccounts).values([
    {
      id: acctIds.hdfc,
      userId: demoUser.id,
      name: "HDFC Savings",
      type: "savings",
      institution: "HDFC Bank",
      openingBalanceMinor: 42500000,
      currentBalanceMinor: 42500000,
      currency: "INR",
      color: "#168BFF",
      icon: "Landmark",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: acctIds.icici,
      userId: demoUser.id,
      name: "ICICI Current",
      type: "current",
      institution: "ICICI Bank",
      openingBalanceMinor: 15000000,
      currentBalanceMinor: 15000000,
      currency: "INR",
      color: "#782BFF",
      icon: "Building2",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: acctIds.cash,
      userId: demoUser.id,
      name: "Cash in Hand",
      type: "cash",
      institution: "Wallet",
      openingBalanceMinor: 2560000,
      currentBalanceMinor: 2560000,
      currency: "INR",
      color: "#21C77A",
      icon: "Banknote",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: acctIds.phonepe,
      userId: demoUser.id,
      name: "PhonePe Wallet",
      type: "upi",
      institution: "PhonePe",
      openingBalanceMinor: 1800000,
      currentBalanceMinor: 1800000,
      currency: "INR",
      color: "#24D5F5",
      icon: "Smartphone",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: acctIds.sbiCard,
      userId: demoUser.id,
      name: "SBI Credit Card",
      type: "credit_card",
      institution: "SBI Card",
      openingBalanceMinor: -6500000,
      currentBalanceMinor: -6500000,
      currency: "INR",
      color: "#FF5B70",
      icon: "CreditCard",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const cats = await db
    .select()
    .from(categories)
    .where(eq(categories.userId, demoUser.id));
  const catByName = new Map(cats.map((c) => [`${c.type}:${c.name}`, c.id]));

  const today = new Date();
  const isoDaysAgo = (days: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - days);
    return d.toISOString();
  };

  await recordTransactionWithBalance(db, {
    userId: demoUser.id,
    accountId: acctIds.hdfc,
    categoryId: catByName.get("income:Salary"),
    type: "income",
    amountMinor: 28000000,
    merchant: "TechCorp India Pvt Ltd",
    description: "Monthly Salary",
    transactionDate: isoDaysAgo(2),
    paymentMethod: "bank_transfer",
  });

  await recordTransactionWithBalance(db, {
    userId: demoUser.id,
    accountId: acctIds.phonepe,
    categoryId: catByName.get("expense:Food"),
    type: "expense",
    amountMinor: 42000,
    merchant: "Swiggy",
    description: "Lunch order",
    transactionDate: isoDaysAgo(0),
    paymentMethod: "upi",
  });

  await recordTransactionWithBalance(db, {
    userId: demoUser.id,
    accountId: acctIds.hdfc,
    categoryId: catByName.get("expense:Subscriptions"),
    type: "expense",
    amountMinor: 64900,
    merchant: "Netflix",
    description: "Monthly UHD Plan",
    transactionDate: isoDaysAgo(0),
    paymentMethod: "card",
  });

  await recordTransactionWithBalance(db, {
    userId: demoUser.id,
    accountId: acctIds.sbiCard,
    categoryId: catByName.get("expense:Shopping"),
    type: "expense",
    amountMinor: 329900,
    merchant: "Amazon",
    description: "USB-C Hub & Accessories",
    transactionDate: isoDaysAgo(1),
    paymentMethod: "card",
  });

  await recordTransactionWithBalance(db, {
    userId: demoUser.id,
    accountId: acctIds.hdfc,
    categoryId: catByName.get("expense:Bills"),
    type: "expense",
    amountMinor: 29900,
    merchant: "Jio Mobile Recharge",
    description: "Monthly 5G Plan",
    transactionDate: isoDaysAgo(1),
    paymentMethod: "upi",
  });

  await executeAtomicTransfer(db, {
    userId: demoUser.id,
    sourceAccountId: acctIds.hdfc,
    destinationAccountId: acctIds.phonepe,
    amountMinor: 500000,
    transferDate: isoDaysAgo(3),
    notes: "UPI Wallet Top-up",
  });

  // Demo Loan
  const homeLoanId = crypto.randomUUID();
  const emiMinor = calculateReducingBalanceEmi(85000000, 8.5, 60);
  const startStr = today.toISOString().slice(0, 10);
  const schedule = generateEmiSchedule({
    principalMinor: 85000000,
    annualInterestRate: 8.5,
    tenureMonths: 12,
    firstDueDate: startStr,
    customEmiMinor: emiMinor,
  });

  await db.insert(loans).values({
    id: homeLoanId,
    userId: demoUser.id,
    name: "Home Loan",
    lender: "HDFC Ltd",
    loanType: "Home Loan",
    principalMinor: 85000000,
    annualInterestRate: 8.5,
    tenureMonths: 12,
    emiMinor,
    startDate: startStr,
    nextDueDate: schedule[0].dueDate,
    outstandingPrincipalMinor: 85000000,
    paymentAccountId: acctIds.hdfc,
    status: "active",
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(emiInstallments).values(
    schedule.map((row) => ({
      id: crypto.randomUUID(),
      userId: demoUser.id,
      loanId: homeLoanId,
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

  // Demo Budget
  const monthKey = getZonedMonthKey();
  const { startDate, endDate } = getMonthDateRange(monthKey);
  await db.insert(budgets).values({
    id: crypto.randomUUID(),
    userId: demoUser.id,
    name: "Monthly Budget",
    totalLimitMinor: 5000000,
    period: "monthly",
    startDate,
    endDate,
    alertThresholdPct: 80,
    createdAt: now,
    updatedAt: now,
  });

  // Demo Savings Goals
  await db.insert(savingsGoals).values([
    {
      id: crypto.randomUUID(),
      userId: demoUser.id,
      name: "Emergency Fund",
      targetAmountMinor: 50000000,
      currentAmountMinor: 25000000,
      associatedAccountId: acctIds.hdfc,
      icon: "ShieldCheck",
      color: "#21C77A",
      status: "active",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      userId: demoUser.id,
      name: "New Laptop",
      targetAmountMinor: 15000000,
      currentAmountMinor: 9000000,
      associatedAccountId: acctIds.hdfc,
      icon: "Laptop",
      color: "#168BFF",
      status: "active",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  // Demo Recurring
  await db.insert(recurringTransactions).values({
    id: crypto.randomUUID(),
    userId: demoUser.id,
    accountId: acctIds.hdfc,
    categoryId: catByName.get("expense:Subscriptions"),
    transactionType: "expense",
    amountMinor: 64900,
    merchant: "Netflix",
    description: "Netflix Subscription Renewal",
    frequency: "monthly",
    nextExecutionDate: startStr,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  console.log("[seed] Demo data seeded! Login:", demoEmail, "Password:", demoPassword);
}

seedDemo()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[seed] failed:", err);
    process.exit(1);
  });
