CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_auth_account_user_id` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_audit_user_id` ON `audit_logs` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `budget_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`budget_id` text NOT NULL,
	`category_id` text NOT NULL,
	`limit_minor` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`budget_id`) REFERENCES `budgets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chk_budget_cat_limit_positive" CHECK("budget_categories"."limit_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_budget_cats_budget_id` ON `budget_categories` (`budget_id`);--> statement-breakpoint
CREATE INDEX `idx_budget_cats_user_id` ON `budget_categories` (`user_id`);--> statement-breakpoint
CREATE TABLE `budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`total_limit_minor` integer NOT NULL,
	`period` text DEFAULT 'monthly' NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`alert_threshold_pct` integer DEFAULT 80 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chk_budget_limit_positive" CHECK("budgets"."total_limit_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_budgets_user_id` ON `budgets` (`user_id`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`parent_id` text,
	`icon` text DEFAULT 'Tag' NOT NULL,
	`color` text DEFAULT '#168BFF' NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_categories_user_id` ON `categories` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_categories_user_type_name` ON `categories` (`user_id`,`type`,`name`);--> statement-breakpoint
CREATE TABLE `emi_installments` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`loan_id` text NOT NULL,
	`installment_number` integer NOT NULL,
	`due_date` text NOT NULL,
	`principal_minor` integer NOT NULL,
	`interest_minor` integer NOT NULL,
	`total_amount_minor` integer NOT NULL,
	`paid_amount_minor` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`paid_at` text,
	`transaction_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`loan_id`) REFERENCES `loans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_emi_user_id` ON `emi_installments` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_emi_loan_id` ON `emi_installments` (`loan_id`);--> statement-breakpoint
CREATE INDEX `idx_emi_due_date` ON `emi_installments` (`due_date`);--> statement-breakpoint
CREATE INDEX `idx_emi_user_due_date` ON `emi_installments` (`user_id`,`due_date`);--> statement-breakpoint
CREATE INDEX `idx_emi_status` ON `emi_installments` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `financial_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`institution` text DEFAULT '' NOT NULL,
	`opening_balance_minor` integer DEFAULT 0 NOT NULL,
	`current_balance_minor` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'INR' NOT NULL,
	`color` text DEFAULT '#168BFF' NOT NULL,
	`icon` text DEFAULT 'Landmark' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_fin_accounts_user_id` ON `financial_accounts` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_fin_accounts_user_archived` ON `financial_accounts` (`user_id`,`is_archived`);--> statement-breakpoint
CREATE TABLE `financial_transfers` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`source_account_id` text NOT NULL,
	`destination_account_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`outgoing_transaction_id` text NOT NULL,
	`incoming_transaction_id` text NOT NULL,
	`transfer_date` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`is_card_payment` integer DEFAULT false NOT NULL,
	`idempotency_key` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_account_id`) REFERENCES `financial_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`destination_account_id`) REFERENCES `financial_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`outgoing_transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`incoming_transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chk_transfer_amount_positive" CHECK("financial_transfers"."amount_minor" > 0),
	CONSTRAINT "chk_transfer_distinct_accounts" CHECK("financial_transfers"."source_account_id" != "financial_transfers"."destination_account_id")
);
--> statement-breakpoint
CREATE INDEX `idx_transfers_user_id` ON `financial_transfers` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_transfers_user_idempotency` ON `financial_transfers` (`user_id`,`idempotency_key`);--> statement-breakpoint
CREATE TABLE `loans` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`lender` text NOT NULL,
	`name` text NOT NULL,
	`loan_type` text NOT NULL,
	`principal_minor` integer NOT NULL,
	`annual_interest_rate` real NOT NULL,
	`tenure_months` integer NOT NULL,
	`emi_minor` integer NOT NULL,
	`start_date` text NOT NULL,
	`next_due_date` text NOT NULL,
	`outstanding_principal_minor` integer NOT NULL,
	`payment_account_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`payment_account_id`) REFERENCES `financial_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "chk_loan_principal_positive" CHECK("loans"."principal_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_loans_user_id` ON `loans` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_loans_status` ON `loans` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`type` text NOT NULL,
	`scheduled_at` text NOT NULL,
	`read_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_notif_user_id` ON `notifications` (`user_id`,`read_at`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`avatar_url` text,
	`currency` text DEFAULT 'INR' NOT NULL,
	`timezone` text DEFAULT 'Asia/Kolkata' NOT NULL,
	`theme` text DEFAULT 'dark' NOT NULL,
	`notification_prefs` text DEFAULT '{"upcomingEmi":true,"overduePayments":true,"budgetAlerts":true,"recurringReminders":true,"lowBalanceWarnings":true,"lowBalanceThresholdMinor":500000,"pushEnabled":false}' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profiles_user_id_unique` ON `profiles` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_profiles_user_id` ON `profiles` (`user_id`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text DEFAULT '',
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `idx_push_user_id` ON `push_subscriptions` (`user_id`);--> statement-breakpoint
CREATE TABLE `receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`transaction_id` text,
	`storage_key` text NOT NULL,
	`original_filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`file_size` integer NOT NULL,
	`ocr_status` text DEFAULT 'pending' NOT NULL,
	`extracted_data` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_receipts_user_id` ON `receipts` (`user_id`);--> statement-breakpoint
CREATE TABLE `recurring_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`category_id` text,
	`transaction_type` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`merchant` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`frequency` text NOT NULL,
	`next_execution_date` text NOT NULL,
	`end_date` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `financial_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "chk_rec_amount_positive" CHECK("recurring_transactions"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_rec_user_id` ON `recurring_transactions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_rec_next_exec` ON `recurring_transactions` (`user_id`,`is_active`,`next_execution_date`);--> statement-breakpoint
CREATE TABLE `savings_contributions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`goal_id` text NOT NULL,
	`type` text DEFAULT 'deposit' NOT NULL,
	`amount_minor` integer NOT NULL,
	`contribution_date` text NOT NULL,
	`account_id` text,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`goal_id`) REFERENCES `savings_goals`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `financial_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "chk_contrib_amount_positive" CHECK("savings_contributions"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_contrib_goal_id` ON `savings_contributions` (`goal_id`);--> statement-breakpoint
CREATE INDEX `idx_contrib_user_id` ON `savings_contributions` (`user_id`);--> statement-breakpoint
CREATE TABLE `savings_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`target_amount_minor` integer NOT NULL,
	`current_amount_minor` integer DEFAULT 0 NOT NULL,
	`target_date` text,
	`associated_account_id` text,
	`icon` text DEFAULT 'Target' NOT NULL,
	`color` text DEFAULT '#24D5F5' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`associated_account_id`) REFERENCES `financial_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "chk_goal_target_positive" CHECK("savings_goals"."target_amount_minor" > 0),
	CONSTRAINT "chk_goal_current_nonneg" CHECK("savings_goals"."current_amount_minor" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_goals_user_id` ON `savings_goals` (`user_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `idx_session_user_id` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`category_id` text,
	`type` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`merchant` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`transaction_date` text NOT NULL,
	`payment_method` text DEFAULT 'upi' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`subcategory` text DEFAULT '' NOT NULL,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`receipt_id` text,
	`idempotency_key` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `financial_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`receipt_id`) REFERENCES `receipts`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "chk_transactions_amount_positive" CHECK("transactions"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_tx_user_id` ON `transactions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_tx_account_id` ON `transactions` (`account_id`);--> statement-breakpoint
CREATE INDEX `idx_tx_category_id` ON `transactions` (`category_id`);--> statement-breakpoint
CREATE INDEX `idx_tx_date` ON `transactions` (`transaction_date`);--> statement-breakpoint
CREATE INDEX `idx_tx_user_date` ON `transactions` (`user_id`,`transaction_date`);--> statement-breakpoint
CREATE INDEX `idx_tx_user_account_date` ON `transactions` (`user_id`,`account_id`,`transaction_date`);--> statement-breakpoint
CREATE INDEX `idx_tx_user_category_date` ON `transactions` (`user_id`,`category_id`,`transaction_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_tx_user_idempotency` ON `transactions` (`user_id`,`idempotency_key`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer,
	`updated_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_verification_identifier` ON `verification` (`identifier`);