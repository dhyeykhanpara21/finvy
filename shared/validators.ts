import { z } from "zod";
import {
  ACCOUNT_TYPES,
  PAYMENT_METHODS,
  RECURRING_FREQUENCIES,
  TRANSACTION_TYPES,
} from "./constants.js";

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, "Account name is required").max(80),
  type: z.enum(ACCOUNT_TYPES),
  institution: z.string().trim().max(80).optional().default(""),
  openingBalanceMinor: z.number().int(),
  currency: z.string().trim().min(3).max(5).default("INR"),
  color: z.string().trim().max(20).default("#168BFF"),
  icon: z.string().trim().max(40).default("Landmark"),
  notes: z.string().trim().max(500).optional().default(""),
});

export const updateAccountSchema = createAccountSchema.partial().extend({
  isArchived: z.boolean().optional(),
});

export const createTransactionSchema = z.object({
  accountId: z.string().uuid("Valid account is required"),
  categoryId: z.string().uuid().nullable().optional(),
  type: z.enum(TRANSACTION_TYPES),
  amountMinor: z.number().int().positive("Amount must be greater than zero"),
  merchant: z.string().trim().max(120).optional().default(""),
  description: z.string().trim().max(240).optional().default(""),
  transactionDate: z.string().min(1, "Date is required"),
  paymentMethod: z.enum(PAYMENT_METHODS).default("upi"),
  notes: z.string().trim().max(1000).optional().default(""),
  tags: z.array(z.string().trim().max(32)).max(10).optional().default([]),
  subcategory: z.string().trim().max(60).optional().default(""),
  receiptId: z.string().uuid().nullable().optional(),
  idempotencyKey: z.string().trim().max(128).optional(),
  baseUpdatedAt: z.string().optional(),
});

export const updateTransactionSchema = createTransactionSchema.partial().extend({
  baseUpdatedAt: z.string().optional(),
});

export const createTransferSchema = z
  .object({
    sourceAccountId: z.string().uuid("Valid source account is required"),
    destinationAccountId: z.string().uuid("Valid destination account is required"),
    amountMinor: z.number().int().positive("Amount must be greater than zero"),
    transferDate: z.string().min(1, "Transfer date is required"),
    notes: z.string().trim().max(500).optional().default(""),
    isCardPayment: z.boolean().optional().default(false),
    idempotencyKey: z.string().trim().max(128).optional(),
  })
  .refine((v) => v.sourceAccountId !== v.destinationAccountId, {
    message: "Source and destination accounts must be different",
    path: ["destinationAccountId"],
  });

export const createLoanSchema = z.object({
  name: z.string().trim().min(1, "Loan name is required").max(100),
  lender: z.string().trim().min(1, "Lender is required").max(100),
  loanType: z.string().trim().min(1).max(60),
  principalMinor: z.number().int().positive("Principal must be positive"),
  annualInterestRate: z.number().min(0).max(100),
  tenureMonths: z.number().int().min(1).max(480),
  emiMinor: z.number().int().positive().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  paymentAccountId: z.string().uuid().nullable().optional(),
});

export const payEmiSchema = z.object({
  accountId: z.string().uuid("Payment account is required"),
  paidDate: z.string().optional(),
  amountMinor: z.number().int().positive().optional(),
  notes: z.string().trim().max(400).optional().default(""),
  idempotencyKey: z.string().trim().max(128).optional(),
});

export const prepayLoanSchema = z.object({
  accountId: z.string().uuid("Payment account is required"),
  amountMinor: z.number().int().positive("Prepayment amount must be positive"),
  paymentDate: z.string().optional(),
  notes: z.string().trim().max(400).optional().default(""),
  idempotencyKey: z.string().trim().max(128).optional(),
});

export const createBudgetSchema = z.object({
  name: z.string().trim().min(1, "Budget name is required").max(80),
  totalLimitMinor: z.number().int().positive("Budget limit must be positive"),
  period: z.enum(["monthly", "weekly", "custom"]).default("monthly"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  alertThresholdPct: z.number().int().min(10).max(100).default(80),
  categories: z
    .array(
      z.object({
        categoryId: z.string().uuid(),
        limitMinor: z.number().int().positive(),
      })
    )
    .optional()
    .default([]),
});

export const createSavingsGoalSchema = z.object({
  name: z.string().trim().min(1, "Goal name is required").max(100),
  targetAmountMinor: z.number().int().positive("Target amount must be positive"),
  currentAmountMinor: z.number().int().min(0).default(0),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  associatedAccountId: z.string().uuid().nullable().optional(),
  icon: z.string().trim().max(40).optional().default("Target"),
  color: z.string().trim().max(20).optional().default("#24D5F5"),
});

export const savingsContributionSchema = z.object({
  amountMinor: z.number().int().positive("Amount must be positive"),
  type: z.enum(["deposit", "withdraw"]).default("deposit"),
  contributionDate: z.string().optional(),
  accountId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(400).optional().default(""),
});

export const createRecurringSchema = z.object({
  accountId: z.string().uuid(),
  categoryId: z.string().uuid().nullable().optional(),
  transactionType: z.enum(["income", "expense"]),
  amountMinor: z.number().int().positive(),
  merchant: z.string().trim().max(120).optional().default(""),
  description: z.string().trim().max(240).optional().default(""),
  frequency: z.enum(RECURRING_FREQUENCIES),
  nextExecutionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(1).max(100).optional(),
  currency: z.string().trim().min(3).max(5).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  theme: z.enum(["dark", "light", "system"]).optional(),
  notificationPrefs: z
    .object({
      upcomingEmi: z.boolean(),
      overduePayments: z.boolean(),
      budgetAlerts: z.boolean(),
      recurringReminders: z.boolean(),
      lowBalanceWarnings: z.boolean(),
      lowBalanceThresholdMinor: z.number().int().min(0),
      pushEnabled: z.boolean(),
    })
    .optional(),
});
