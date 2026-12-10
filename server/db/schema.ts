import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/sqlite-core";

const nowIso = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

// ==========================================
// A. Better Auth Core Tables
// ==========================================

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("idx_session_user_id").on(t.userId)]
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("idx_auth_account_user_id").on(t.userId)]
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("idx_verification_identifier").on(t.identifier)]
);

// ==========================================
// B. Application Financial Tables
// ==========================================

export const profiles = sqliteTable(
  "profiles",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    avatarUrl: text("avatar_url"),
    currency: text("currency").notNull().default("INR"),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    theme: text("theme").notNull().default("dark"),
    notificationPrefs: text("notification_prefs")
      .notNull()
      .default(
        JSON.stringify({
          upcomingEmi: true,
          overduePayments: true,
          budgetAlerts: true,
          recurringReminders: true,
          lowBalanceWarnings: true,
          lowBalanceThresholdMinor: 500000,
          pushEnabled: false,
        })
      ),
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [uniqueIndex("uidx_profiles_user_id").on(t.userId)]
);

export const financialAccounts = sqliteTable(
  "financial_accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type").notNull(), // cash | savings | current | upi | wallet | credit_card | other
    institution: text("institution").notNull().default(""),
    openingBalanceMinor: integer("opening_balance_minor").notNull().default(0),
    currentBalanceMinor: integer("current_balance_minor").notNull().default(0),
    currency: text("currency").notNull().default("INR"),
    color: text("color").notNull().default("#168BFF"),
    icon: text("icon").notNull().default("Landmark"),
    notes: text("notes").notNull().default(""),
    isArchived: integer("is_archived", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [
    index("idx_fin_accounts_user_id").on(t.userId),
    index("idx_fin_accounts_user_archived").on(t.userId, t.isArchived),
  ]
);

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type").notNull(), // expense | income
    parentId: text("parent_id"),
    icon: text("icon").notNull().default("Tag"),
    color: text("color").notNull().default("#168BFF"),
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [
    index("idx_categories_user_id").on(t.userId),
    uniqueIndex("uidx_categories_user_type_name").on(t.userId, t.type, t.name),
  ]
);

export const receipts = sqliteTable(
  "receipts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id"),
    storageKey: text("storage_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull(),
    ocrStatus: text("ocr_status").notNull().default("pending"), // pending | completed | failed
    extractedData: text("extracted_data"), // JSON string
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [index("idx_receipts_user_id").on(t.userId)]
);

export const transactions = sqliteTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => financialAccounts.id, { onDelete: "restrict" }),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
    type: text("type").notNull(), // income | expense | transfer_in | transfer_out | adjustment | card_payment
    amountMinor: integer("amount_minor").notNull(),
    merchant: text("merchant").notNull().default(""),
    description: text("description").notNull().default(""),
    transactionDate: text("transaction_date").notNull(), // ISO timestamp
    paymentMethod: text("payment_method").notNull().default("upi"),
    notes: text("notes").notNull().default(""),
    subcategory: text("subcategory").notNull().default(""),
    tagsJson: text("tags_json").notNull().default("[]"),
    receiptId: text("receipt_id").references(() => receipts.id, { onDelete: "set null" }),
    idempotencyKey: text("idempotency_key"),
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [
    check("chk_transactions_amount_positive", sql`${t.amountMinor} > 0`),
    index("idx_tx_user_id").on(t.userId),
    index("idx_tx_account_id").on(t.accountId),
    index("idx_tx_category_id").on(t.categoryId),
    index("idx_tx_date").on(t.transactionDate),
    index("idx_tx_user_date").on(t.userId, t.transactionDate),
    index("idx_tx_user_account_date").on(t.userId, t.accountId, t.transactionDate),
    index("idx_tx_user_category_date").on(t.userId, t.categoryId, t.transactionDate),
    uniqueIndex("uidx_tx_user_idempotency").on(t.userId, t.idempotencyKey),
  ]
);

export const financialTransfers = sqliteTable(
  "financial_transfers",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceAccountId: text("source_account_id")
      .notNull()
      .references(() => financialAccounts.id, { onDelete: "restrict" }),
    destinationAccountId: text("destination_account_id")
      .notNull()
      .references(() => financialAccounts.id, { onDelete: "restrict" }),
    amountMinor: integer("amount_minor").notNull(),
    outgoingTransactionId: text("outgoing_transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    incomingTransactionId: text("incoming_transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    transferDate: text("transfer_date").notNull(),
    notes: text("notes").notNull().default(""),
    isCardPayment: integer("is_card_payment", { mode: "boolean" }).notNull().default(false),
    idempotencyKey: text("idempotency_key"),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [
    check("chk_transfer_amount_positive", sql`${t.amountMinor} > 0`),
    check("chk_transfer_distinct_accounts", sql`${t.sourceAccountId} != ${t.destinationAccountId}`),
    index("idx_transfers_user_id").on(t.userId),
    uniqueIndex("uidx_transfers_user_idempotency").on(t.userId, t.idempotencyKey),
  ]
);

export const loans = sqliteTable(
  "loans",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lender: text("lender").notNull(),
    name: text("name").notNull(),
    loanType: text("loan_type").notNull(),
    principalMinor: integer("principal_minor").notNull(),
    annualInterestRate: real("annual_interest_rate").notNull(),
    tenureMonths: integer("tenure_months").notNull(),
    emiMinor: integer("emi_minor").notNull(),
    startDate: text("start_date").notNull(),
    nextDueDate: text("next_due_date").notNull(),
    outstandingPrincipalMinor: integer("outstanding_principal_minor").notNull(),
    paymentAccountId: text("payment_account_id").references(() => financialAccounts.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("active"), // active | completed | closed
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [
    check("chk_loan_principal_positive", sql`${t.principalMinor} > 0`),
    index("idx_loans_user_id").on(t.userId),
    index("idx_loans_status").on(t.userId, t.status),
  ]
);

export const emiInstallments = sqliteTable(
  "emi_installments",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    loanId: text("loan_id")
      .notNull()
      .references(() => loans.id, { onDelete: "cascade" }),
    installmentNumber: integer("installment_number").notNull(),
    dueDate: text("due_date").notNull(),
    principalMinor: integer("principal_minor").notNull(),
    interestMinor: integer("interest_minor").notNull(),
    totalAmountMinor: integer("total_amount_minor").notNull(),
    paidAmountMinor: integer("paid_amount_minor").notNull().default(0),
    status: text("status").notNull().default("pending"), // pending | paid | overdue | skipped
    paidAt: text("paid_at"),
    transactionId: text("transaction_id").references(() => transactions.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [
    index("idx_emi_user_id").on(t.userId),
    index("idx_emi_loan_id").on(t.loanId),
    index("idx_emi_due_date").on(t.dueDate),
    index("idx_emi_user_due_date").on(t.userId, t.dueDate),
    index("idx_emi_status").on(t.userId, t.status),
  ]
);

export const budgets = sqliteTable(
  "budgets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    totalLimitMinor: integer("total_limit_minor").notNull(),
    period: text("period").notNull().default("monthly"),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    alertThresholdPct: integer("alert_threshold_pct").notNull().default(80),
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [
    check("chk_budget_limit_positive", sql`${t.totalLimitMinor} > 0`),
    index("idx_budgets_user_id").on(t.userId),
  ]
);

export const budgetCategories = sqliteTable(
  "budget_categories",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    budgetId: text("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    limitMinor: integer("limit_minor").notNull(),
  },
  (t) => [
    check("chk_budget_cat_limit_positive", sql`${t.limitMinor} > 0`),
    index("idx_budget_cats_budget_id").on(t.budgetId),
    index("idx_budget_cats_user_id").on(t.userId),
  ]
);

export const savingsGoals = sqliteTable(
  "savings_goals",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    targetAmountMinor: integer("target_amount_minor").notNull(),
    currentAmountMinor: integer("current_amount_minor").notNull().default(0),
    targetDate: text("target_date"),
    associatedAccountId: text("associated_account_id").references(() => financialAccounts.id, {
      onDelete: "set null",
    }),
    icon: text("icon").notNull().default("Target"),
    color: text("color").notNull().default("#24D5F5"),
    status: text("status").notNull().default("active"), // active | completed | paused
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [
    check("chk_goal_target_positive", sql`${t.targetAmountMinor} > 0`),
    check("chk_goal_current_nonneg", sql`${t.currentAmountMinor} >= 0`),
    index("idx_goals_user_id").on(t.userId),
  ]
);

export const savingsContributions = sqliteTable(
  "savings_contributions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    goalId: text("goal_id")
      .notNull()
      .references(() => savingsGoals.id, { onDelete: "cascade" }),
    type: text("type").notNull().default("deposit"), // deposit | withdraw
    amountMinor: integer("amount_minor").notNull(),
    contributionDate: text("contribution_date").notNull(),
    accountId: text("account_id").references(() => financialAccounts.id, { onDelete: "set null" }),
    notes: text("notes").notNull().default(""),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [
    check("chk_contrib_amount_positive", sql`${t.amountMinor} > 0`),
    index("idx_contrib_goal_id").on(t.goalId),
    index("idx_contrib_user_id").on(t.userId),
  ]
);

export const recurringTransactions = sqliteTable(
  "recurring_transactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => financialAccounts.id, { onDelete: "cascade" }),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
    transactionType: text("transaction_type").notNull(), // income | expense
    amountMinor: integer("amount_minor").notNull(),
    merchant: text("merchant").notNull().default(""),
    description: text("description").notNull().default(""),
    frequency: text("frequency").notNull(), // daily | weekly | monthly | quarterly | yearly
    nextExecutionDate: text("next_execution_date").notNull(),
    endDate: text("end_date"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [
    check("chk_rec_amount_positive", sql`${t.amountMinor} > 0`),
    index("idx_rec_user_id").on(t.userId),
    index("idx_rec_next_exec").on(t.userId, t.isActive, t.nextExecutionDate),
  ]
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    message: text("message").notNull(),
    type: text("type").notNull(), // emi_upcoming | emi_overdue | budget_alert | recurring_reminder | low_balance | system
    scheduledAt: text("scheduled_at").notNull(),
    readAt: text("read_at"),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [index("idx_notif_user_id").on(t.userId, t.readAt)]
);

export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent").default(""),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [index("idx_push_user_id").on(t.userId)]
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    metadata: text("metadata").notNull().default("{}"),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [index("idx_audit_user_id").on(t.userId, t.createdAt)]
);
