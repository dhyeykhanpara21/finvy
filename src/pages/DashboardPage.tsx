import React, { Suspense, lazy, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  ScanLine,
} from "lucide-react";
import {
  GridFourGlyph,
  ReceiveGlyph,
  ScheduleGlyph,
  SendGlyph,
  VaultGlyph,
  WalletGlyph,
} from "@/components/FintechIcons";
import { apiFetch } from "@/lib/api";
import { formatCurrency } from "@shared/money";
import { formatDisplayDate, getMonthDateRange, getZonedMonthKey } from "@shared/dates";
import { BrandLogo } from "@/components/BrandLogo";
import { CategoryIcon } from "@/components/CategoryIcon";
import { Card, EmptyState, Input } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const IncomeVsExpenseChart = lazy(() =>
  import("@/components/ChartsSection").then((m) => ({ default: m.IncomeVsExpenseChart }))
);
const CategoryDonutChart = lazy(() =>
  import("@/components/ChartsSection").then((m) => ({ default: m.CategoryDonutChart }))
);

interface DashboardSummary {
  period: { month: string; startDate: string; endDate: string; timezone: string; currency: string };
  totalBalanceMinor: number;
  availableBalanceMinor: number;
  monthlyIncomeMinor: number;
  monthlyExpenseMinor: number;
  netDeltaPct: number;
  totalSavingsMinor: number;
  outstandingLoanMinor: number;
  monthlyEmiDueMinor: number;
  upcomingEmi: {
    id: string;
    loanId: string;
    loanName: string;
    dueDate: string;
    totalAmountMinor: number;
    installmentNumber: number;
    isOverdue: boolean;
  } | null;
  budgetProgress: {
    id: string;
    name: string;
    limitMinor: number;
    spentMinor: number;
    pctUsed: number;
  } | null;
  recentTransactions: Array<{
    id: string;
    type: string;
    amountMinor: number;
    merchant: string;
    description: string;
    transactionDate: string;
    accountName: string | null;
    categoryName: string | null;
    categoryIcon: string | null;
    categoryColor: string | null;
  }>;
  _offlineCachedAt?: string;
}

export default function DashboardPage({
  userId,
  userName,
  unreadNotifications,
}: {
  userId: string;
  userName: string;
  unreadNotifications: number;
}) {
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => getZonedMonthKey());
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [hideBalances, setHideBalances] = useState(
    () => localStorage.getItem("finvy_hide_balances") === "1"
  );
  const [avatarBroken, setAvatarBroken] = useState(false);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams({ month });
    if (customStart && customEnd) {
      p.set("startDate", customStart);
      p.set("endDate", customEnd);
    }
    return p.toString();
  }, [month, customStart, customEnd]);

  const summaryQuery = useQuery({
    queryKey: ["dashboard-summary", userId, queryParams],
    queryFn: () =>
      apiFetch<DashboardSummary>(`/api/dashboard/summary?${queryParams}`, {
        offlineCacheKey: { userId, name: "dashboard_summary" },
      }),
  });

  const profileQuery = useQuery({
    queryKey: ["profile", userId],
    queryFn: () =>
      apiFetch<{ profile: { avatarSignedUrl: string | null; fullName: string } }>("/api/profile"),
    staleTime: 120_000,
  });

  const activeRange = useMemo(
    () =>
      customStart && customEnd
        ? { startDate: customStart, endDate: customEnd }
        : getMonthDateRange(month),
    [month, customStart, customEnd]
  );

  const cashflowQuery = useQuery({
    queryKey: ["reports-cashflow", userId],
    queryFn: () =>
      apiFetch<{
        monthlyTrend: Array<{ month: string; label: string; incomeMinor: number; expenseMinor: number }>;
      }>("/api/reports/cashflow?months=6"),
  });

  const categoriesQuery = useQuery({
    queryKey: ["reports-categories", userId, activeRange.startDate, activeRange.endDate],
    queryFn: () =>
      apiFetch<{
        totalMinor: number;
        breakdown: Array<{ name: string; color: string; amountMinor: number; percentage: number }>;
      }>(
        `/api/reports/categories?startDate=${activeRange.startDate}&endDate=${activeRange.endDate}&type=expense`
      ),
  });

  const toggleBalanceVisibility = () => {
    const next = !hideBalances;
    setHideBalances(next);
    localStorage.setItem("finvy_hide_balances", next ? "1" : "0");
  };

  const s = summaryQuery.data;
  const currency = s?.period.currency || "INR";
  const tz = s?.period.timezone || "Asia/Kolkata";
  const maskOrFormat = (minor: number) =>
    hideBalances ? "••••••" : formatCurrency(minor, { currency });

  const greeting = useMemo(() => {
    const hr = new Date().getHours();
    if (hr < 12) return "Good Morning,";
    if (hr < 17) return "Good Afternoon,";
    return "Good Evening,";
  }, []);

  const firstName = userName.split(" ")[0] || "there";
  const monthLabel = useMemo(() => {
    const currentKey = getZonedMonthKey();
    if (month === currentKey && !customStart) return "This Month";
    const [y, m] = month.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }, [month, customStart]);

  const avatarUrl = profileQuery.data?.profile.avatarSignedUrl;

  return (
    <div className="space-y-4">
      {/* Top Bar: finvy logo left + avatar right */}
      <header className="flex items-center justify-between pt-1">
        <BrandLogo size="sm" />
        <Link
          to="/profile"
          aria-label="Profile and alerts"
          className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#191E38] overflow-hidden"
        >
          {avatarUrl && !avatarBroken ? (
            <img
              src={avatarUrl}
              alt={firstName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarBroken(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-sm font-bold text-white">{firstName.slice(0, 1).toUpperCase()}</span>
          )}
          {unreadNotifications > 0 && (
            <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-[#FF5B70] ring-2 ring-[var(--bg-primary)]" />
          )}
        </Link>
      </header>

      {/* Greeting + This Month Dropdown Pill */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--text-secondary)]">{greeting}</p>
          <h1 className="text-xl font-bold leading-tight">{firstName}</h1>
        </div>
        <button
          onClick={() => setMonthPickerOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[#151932] px-3 py-2 text-xs font-medium text-white"
        >
          <span>{monthLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
        </button>
      </div>

      {monthPickerOpen && (
        <Card className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3">
          <div>
            <label className="text-[11px] text-[var(--text-secondary)]">Month</label>
            <Input
              type="month"
              value={month}
              onChange={(e) => {
                setCustomStart("");
                setCustomEnd("");
                setMonth(e.target.value);
              }}
            />
          </div>
          <div>
            <label className="text-[11px] text-[var(--text-secondary)]">Custom From</label>
            <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
          </div>
          <div>
            <label className="text-[11px] text-[var(--text-secondary)]">Custom To</label>
            <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
          </div>
        </Card>
      )}

      {s?._offlineCachedAt && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          Cached snapshot from {formatDisplayDate(s._offlineCachedAt, tz)}.
        </div>
      )}

      {summaryQuery.isLoading ? (
        <div className="space-y-3">
          <div className="h-32 rounded-2xl bg-white/5 animate-pulse" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-20 rounded-2xl bg-white/5 animate-pulse" />
            <div className="h-20 rounded-2xl bg-white/5 animate-pulse" />
          </div>
        </div>
      ) : summaryQuery.error || !s ? (
        <Card className="p-6 text-center space-y-2">
          <p className="text-sm text-[#FF5B70]">
            {(summaryQuery.error as Error)?.message || "Could not load dashboard"}
          </p>
          <button
            onClick={() => summaryQuery.refetch()}
            className="text-xs font-semibold text-[#38BDF8] underline"
          >
            Retry
          </button>
        </Card>
      ) : (
        <>
          {/* Net Balance Hero Card (exact screenshot layout) */}
          <div className="finvy-hero-card rounded-2xl p-4 sm:p-5 text-white relative overflow-hidden">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-[#C4C9E2]">Net Balance,</p>
                <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums">
                  {maskOrFormat(s.totalBalanceMinor)}
                </p>
                <p
                  className={cn(
                    "mt-1.5 text-xs font-semibold",
                    s.netDeltaPct >= 0 ? "text-[#21C77A]" : "text-[#FF5B70]"
                  )}
                >
                  {s.netDeltaPct >= 0 ? "▲ +" : "▼ -"}
                  {Math.abs(s.netDeltaPct)}% vs last month
                </p>
              </div>
              <button
                onClick={toggleBalanceVisibility}
                aria-label={hideBalances ? "Show balances" : "Hide balances"}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/15"
              >
                {hideBalances ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* 2x2 Summary Metric Cards (bespoke iOS fintech glyphs) */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-3.5 space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-[#34D399]">
                  <ReceiveGlyph className="h-4 w-4" />
                </span>
                <span className="text-xs font-medium text-[var(--text-secondary)]">Income</span>
              </div>
              <p className="text-base sm:text-lg font-bold tabular-nums">
                {maskOrFormat(s.monthlyIncomeMinor)}
              </p>
            </Card>

            <Card className="p-3.5 space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-[#FB7185]">
                  <SendGlyph className="h-4 w-4" />
                </span>
                <span className="text-xs font-medium text-[var(--text-secondary)]">Expenses</span>
              </div>
              <p className="text-base sm:text-lg font-bold tabular-nums">
                {maskOrFormat(s.monthlyExpenseMinor)}
              </p>
            </Card>

            <Link to="/savings" className="block">
              <Card className="p-3.5 space-y-2 h-full">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-[#C4B5FD]">
                    <VaultGlyph className="h-4 w-4" />
                  </span>
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Savings</span>
                </div>
                <p className="text-base sm:text-lg font-bold tabular-nums">
                  {maskOrFormat(s.totalSavingsMinor)}
                </p>
              </Card>
            </Link>

            <Link to="/loans" className="block">
              <Card className="p-3.5 space-y-2 h-full">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-[#7DD3FC]">
                    <ScheduleGlyph className="h-4 w-4" />
                  </span>
                  <span className="text-xs font-medium text-[var(--text-secondary)]">EMI Due</span>
                </div>
                <p className="text-base sm:text-lg font-bold tabular-nums">
                  {maskOrFormat(s.monthlyEmiDueMinor)}
                </p>
              </Card>
            </Link>
          </div>

          {/* Quick Actions: iOS circular dark discs + crisp 1.5px white outline glyphs */}
          <section className="space-y-3 pt-1">
            <h2 className="text-sm font-semibold">Quick Actions</h2>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "Expense", icon: WalletGlyph, to: "/add/expense" },
                { label: "Scan", icon: ScanLine, to: "/scan-receipt" },
                { label: "EMIs", icon: GridFourGlyph, to: "/loans" },
              ].map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.to}
                    onClick={() => navigate(qa.to)}
                    className="flex flex-col items-center gap-2 active:scale-95 transition"
                  >
                    <span className="flex h-13 w-13 items-center justify-center rounded-full bg-[#191C2E] border border-white/[0.06] text-white/90 hover:bg-[#22263E]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-[11px] font-medium text-[var(--text-secondary)] text-center leading-tight">
                      {qa.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Compact Budget & EMI Status */}
          {(s.budgetProgress || s.upcomingEmi) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {s.budgetProgress && (
                <Link to="/budgets">
                  <Card className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">{s.budgetProgress.name}</span>
                      <span className="text-[#24D5F5] font-semibold">
                        {s.budgetProgress.pctUsed}% used
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full finvy-gradient"
                        style={{ width: `${Math.min(100, s.budgetProgress.pctUsed)}%` }}
                      />
                    </div>
                  </Card>
                </Link>
              )}
              {s.upcomingEmi && (
                <Link to="/loans">
                  <Card className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold">{s.upcomingEmi.loanName}</p>
                      <p className="text-[var(--text-secondary)]">
                        Due {formatDisplayDate(s.upcomingEmi.dueDate, tz)}
                      </p>
                    </div>
                    <span className="font-bold tabular-nums">
                      {maskOrFormat(s.upcomingEmi.totalAmountMinor)}
                    </span>
                  </Card>
                </Link>
              )}
            </div>
          )}

          {/* Recent Transactions */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent Transactions</h2>
              <Link to="/activity" className="inline-flex items-center gap-0.5 text-xs text-[#818CF8]">
                See All <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {s.recentTransactions.length === 0 ? (
              <EmptyState
                icon={Plus}
                title="No transactions yet"
                description="Tap + below to record your first expense or income."
              />
            ) : (
              <Card className="divide-y divide-[var(--border-subtle)] p-0 overflow-hidden">
                {s.recentTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    onClick={() => navigate("/activity")}
                    className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-white/[0.03]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-white/90">
                        <CategoryIcon name={tx.categoryIcon} className="h-4.5 w-4.5" strokeWidth={1.5} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {tx.merchant || tx.description || tx.categoryName || tx.type}
                        </p>
                        <p className="truncate text-xs text-[var(--text-secondary)]">
                          {tx.categoryName || tx.type}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "text-sm font-bold tabular-nums shrink-0",
                        tx.type === "income"
                          ? "text-[#21C77A]"
                          : tx.type === "expense"
                          ? "text-[#FF5B70]"
                          : "text-white"
                      )}
                    >
                      {hideBalances
                        ? "••••"
                        : formatCurrency(tx.amountMinor, {
                            currency,
                            signed: tx.type === "income",
                          })}
                    </span>
                  </div>
                ))}
              </Card>
            )}
          </section>

          {/* Lazy Charts */}
          <Suspense fallback={<div className="h-52 rounded-2xl bg-white/5 animate-pulse" />}>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {cashflowQuery.data && (
                <Card className="space-y-3">
                  <h3 className="text-sm font-semibold">Income vs Expense</h3>
                  <IncomeVsExpenseChart data={cashflowQuery.data.monthlyTrend} currency={currency} />
                </Card>
              )}
              {categoriesQuery.data && (
                <Card className="space-y-3">
                  <h3 className="text-sm font-semibold">Expense by Category</h3>
                  <CategoryDonutChart
                    data={categoriesQuery.data.breakdown}
                    totalMinor={categoriesQuery.data.totalMinor}
                    currency={currency}
                  />
                </Card>
              )}
            </div>
          </Suspense>
        </>
      )}
    </div>
  );
}
