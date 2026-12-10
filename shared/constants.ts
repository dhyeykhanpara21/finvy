export const ACCOUNT_TYPES = [
  "cash",
  "savings",
  "current",
  "upi",
  "wallet",
  "credit_card",
  "other",
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: "Cash",
  savings: "Savings Bank",
  current: "Current Bank",
  upi: "UPI Linked",
  wallet: "Digital Wallet",
  credit_card: "Credit Card",
  other: "Other",
};

export const TRANSACTION_TYPES = [
  "income",
  "expense",
  "transfer_in",
  "transfer_out",
  "adjustment",
  "card_payment",
] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const PAYMENT_METHODS = [
  "upi",
  "card",
  "bank_transfer",
  "cash",
  "wallet",
  "auto_debit",
  "other",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const INCOME_SOURCES = [
  "Salary",
  "Freelancing",
  "Business",
  "Internship",
  "Gifts",
  "Interest",
  "Other",
] as const;

export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: "Food", icon: "Utensils", color: "#FF8A3D" },
  { name: "Grocery", icon: "ShoppingBasket", color: "#21C77A" },
  { name: "Shopping", icon: "ShoppingBag", color: "#782BFF" },
  { name: "Transportation", icon: "Car", color: "#168BFF" },
  { name: "Fuel", icon: "Fuel", color: "#F59E0B" },
  { name: "Education", icon: "GraduationCap", color: "#24D5F5" },
  { name: "Health", icon: "HeartPulse", color: "#FF5B70" },
  { name: "Entertainment", icon: "Film", color: "#EC4899" },
  { name: "Rent", icon: "Home", color: "#6366F1" },
  { name: "Bills", icon: "Receipt", color: "#14B8A6" },
  { name: "Subscriptions", icon: "Repeat", color: "#8B5CF6" },
  { name: "Travel", icon: "Plane", color: "#0EA5E9" },
  { name: "EMI", icon: "Landmark", color: "#F43F5E" },
  { name: "Personal", icon: "User", color: "#A855F7" },
  { name: "Business", icon: "Briefcase", color: "#3B82F6" },
  { name: "Others", icon: "MoreHorizontal", color: "#64748B" },
] as const;

export const DEFAULT_INCOME_CATEGORIES = [
  { name: "Salary", icon: "Wallet", color: "#21C77A" },
  { name: "Freelancing", icon: "Laptop", color: "#168BFF" },
  { name: "Business", icon: "Briefcase", color: "#782BFF" },
  { name: "Internship", icon: "GraduationCap", color: "#24D5F5" },
  { name: "Gifts", icon: "Gift", color: "#EC4899" },
  { name: "Interest", icon: "TrendingUp", color: "#10B981" },
  { name: "Other", icon: "PlusCircle", color: "#64748B" },
] as const;

export const LOAN_TYPES = [
  "Home Loan",
  "Car Loan",
  "Personal Loan",
  "Education Loan",
  "Credit Card EMI",
  "Consumer Durable",
  "Business Loan",
  "Other",
] as const;

export const RECURRING_FREQUENCIES = [
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;

export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];

export const SAVINGS_GOAL_PRESETS = [
  "Emergency Fund",
  "New Laptop",
  "New Phone",
  "Education",
  "Travel",
  "Personal Savings",
] as const;
