import React, { Suspense, lazy, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Download, FileSpreadsheet, FileText, Printer, Share2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatCurrency } from "@shared/money";
import { formatDisplayDate, getPeriodDateRange } from "@shared/dates";
import { Button, Card, Input } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const IncomeVsExpenseChart = lazy(() =>
  import("@/components/ChartsSection").then((m) => ({ default: m.IncomeVsExpenseChart }))
);
const CategoryDonutChart = lazy(() =>
  import("@/components/ChartsSection").then((m) => ({ default: m.CategoryDonutChart }))
);

interface SummaryResponse {
  range: { startDate: string; endDate: string; timezone: string; currency: string };
  totalIncomeMinor: number;
  totalExpenseMinor: number;
  netCashFlowMinor: number;
  emiPaidMinor: number;
  emiPrincipalPaidMinor: number;
  emiInterestPaidMinor: number;
  savingsRatePct: number;
  transactionCount: number;
}

export default function ReportsPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const [overviewTab, setOverviewTab] = useState<"both" | "expense" | "income">("both");
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly" | "annual" | "custom">("monthly");
  const initialRange = getPeriodDateRange("monthly");
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);

  const handlePeriodChange = (p: "daily" | "weekly" | "monthly" | "annual" | "custom") => {
    setPeriod(p);
    if (p !== "custom") {
      const r = getPeriodDateRange(p);
      setStartDate(r.startDate);
      setEndDate(r.endDate);
    }
  };

  const summaryQuery = useQuery({
    queryKey: ["report-summary", userId, startDate, endDate],
    queryFn: () =>
      apiFetch<SummaryResponse>(`/api/reports/summary?startDate=${startDate}&endDate=${endDate}`),
  });

  const catType = overviewTab === "income" ? "income" : "expense";
  const categoriesQuery = useQuery({
    queryKey: ["report-categories", userId, startDate, endDate, catType],
    queryFn: () =>
      apiFetch<{
        totalMinor: number;
        breakdown: Array<{ name: string; color: string; amountMinor: number; percentage: number }>;
      }>(`/api/reports/categories?startDate=${startDate}&endDate=${endDate}&type=${catType}`),
  });

  const cashflowQuery = useQuery({
    queryKey: ["report-cashflow", userId],
    queryFn: () =>
      apiFetch<{
        monthlyTrend: Array<{ label: string; incomeMinor: number; expenseMinor: number }>;
        accountBreakdown: Array<{
          id: string;
          name: string;
          type: string;
          currentBalanceMinor: number;
          color: string;
        }>;
      }>("/api/reports/cashflow?months=6"),
  });

  const exportCsvOrExcel = (format: "csv" | "excel") => {
    window.open(
      `/api/reports/export?startDate=${startDate}&endDate=${endDate}&format=${format}`,
      "_blank"
    );
  };

  const exportPdf = async () => {
    const [{ default: jsPDF }, { default: autoTable }, exportData] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
      apiFetch<{
        currency: string;
        rows: Array<{
          transactionDate: string;
          type: string;
          categoryName: string | null;
          merchant: string;
          accountName: string | null;
          amountMinor: number;
        }>;
      }>(`/api/reports/export?startDate=${startDate}&endDate=${endDate}&format=json`),
    ]);

    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text("FINVY Financial Statement", 14, 20);
    doc.setFontSize(10);
    doc.text(`Period: ${formatDisplayDate(startDate)} to ${formatDisplayDate(endDate)}`, 14, 28);

    const s = summaryQuery.data;
    if (s) {
      doc.text(
        `Income: INR ${(s.totalIncomeMinor / 100).toFixed(2)} | Expenses: INR ${(
          s.totalExpenseMinor / 100
        ).toFixed(2)} | Net: INR ${(s.netCashFlowMinor / 100).toFixed(2)}`,
        14,
        35
      );
    }

    autoTable(doc, {
      startY: 42,
      head: [["Date", "Type", "Category", "Merchant", "Account", "Amount (INR)"]],
      body: exportData.rows.map((r) => [
        r.transactionDate.slice(0, 10),
        r.type,
        r.categoryName || "-",
        r.merchant || "-",
        r.accountName || "-",
        (r.amountMinor / 100).toFixed(2),
      ]),
    });

    doc.save(`finvy-report-${startDate}-to-${endDate}.pdf`);
  };

  const handleShare = async () => {
    const s = summaryQuery.data;
    if (!s) return;
    const text = `FINVY Report (${formatDisplayDate(startDate)} - ${formatDisplayDate(
      endDate
    )})\nIncome: ${formatCurrency(s.totalIncomeMinor)}\nExpenses: ${formatCurrency(
      s.totalExpenseMinor
    )}\nNet Cash Flow: ${formatCurrency(s.netCashFlowMinor)}\nSavings Rate: ${s.savingsRatePct}%`;
    if (navigator.share) {
      await navigator.share({ title: "FINVY Report", text }).catch(() => {});
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    }
  };

  const s = summaryQuery.data;
  const currency = s?.range.currency || "INR";

  return (
    <div className="space-y-4">
      {/* Header matching Screen 6: < Overview */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="touch-target flex items-center justify-center -ml-2 text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold">Overview</h1>
        <div className="flex items-center gap-1 no-print">
          <button
            onClick={handleShare}
            aria-label="Share"
            className="p-2 text-[var(--text-secondary)] hover:text-white"
          >
            <Share2 className="h-4 w-4" />
          </button>
          <button
            onClick={() => window.print()}
            aria-label="Print"
            className="p-2 text-[var(--text-secondary)] hover:text-white"
          >
            <Printer className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 3-Tab Pill Bar: Income vs Expense | Expenses | Income */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#13172C] p-1 border border-[var(--border-subtle)] no-print">
        {(
          [
            { id: "both", label: "Income vs Expense" },
            { id: "expense", label: "Expenses" },
            { id: "income", label: "Income" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setOverviewTab(tab.id)}
            className={cn(
              "min-h-[38px] rounded-xl px-2 text-xs font-semibold transition truncate",
              overviewTab === tab.id ? "finvy-gradient text-white" : "text-[var(--text-secondary)]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Bar Chart Section (Legend + Grouped Bar Chart) */}
      <Suspense fallback={<div className="h-60 rounded-2xl bg-white/5 animate-pulse" />}>
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-center gap-6 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#168BFF]" /> Income
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#782BFF]" /> Expense
            </span>
          </div>
          {cashflowQuery.data && (
            <IncomeVsExpenseChart data={cashflowQuery.data.monthlyTrend} currency={currency} />
          )}
        </div>

        {/* Expense by Category Donut matching Screen 6 */}
        <div className="space-y-2 pt-2">
          <h2 className="text-sm font-bold">
            {catType === "income" ? "Income by Source" : "Expense by Category"}
          </h2>
          <Card className="p-4">
            {categoriesQuery.data && (
              <CategoryDonutChart
                data={categoriesQuery.data.breakdown}
                totalMinor={categoriesQuery.data.totalMinor}
                currency={currency}
              />
            )}
          </Card>
        </div>
      </Suspense>

      {/* Period Filter Pills */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar no-print pt-1">
        {(["daily", "weekly", "monthly", "annual", "custom"] as const).map((p) => (
          <button
            key={p}
            onClick={() => handlePeriodChange(p)}
            className={cn(
              "min-h-[34px] rounded-full px-3.5 text-xs font-semibold capitalize shrink-0",
              period === p
                ? "finvy-gradient text-white"
                : "bg-[#13172C] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
            )}
          >
            {p}
          </button>
        ))}
      </div>

      {period === "custom" && (
        <Card className="grid grid-cols-2 gap-3 no-print">
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </Card>
      )}

      {/* KPI Metrics */}
      {s && (
        <div className="grid grid-cols-2 gap-3">
          <Card className="p-3.5">
            <p className="text-xs text-[var(--text-secondary)]">Total Income</p>
            <p className="mt-1 text-base font-bold text-[#21C77A] tabular-nums">
              {formatCurrency(s.totalIncomeMinor, { currency })}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-[var(--text-secondary)]">Total Expenses</p>
            <p className="mt-1 text-base font-bold text-[#FF5B70] tabular-nums">
              {formatCurrency(s.totalExpenseMinor, { currency })}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-[var(--text-secondary)]">Net Cash Flow</p>
            <p className="mt-1 text-base font-bold text-[#24D5F5] tabular-nums">
              {formatCurrency(s.netCashFlowMinor, { currency, signed: true })}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-[var(--text-secondary)]">Savings Rate / EMI</p>
            <p className="mt-1 text-base font-bold tabular-nums">
              {s.savingsRatePct}% • {formatCurrency(s.emiPaidMinor, { currency })}
            </p>
          </Card>
        </div>
      )}

      {/* Exports */}
      <div className="grid grid-cols-3 gap-2 no-print">
        <Button size="sm" onClick={exportPdf}>
          <FileText className="h-4 w-4" /> PDF
        </Button>
        <Button variant="secondary" size="sm" onClick={() => exportCsvOrExcel("csv")}>
          <Download className="h-4 w-4" /> CSV
        </Button>
        <Button variant="secondary" size="sm" onClick={() => exportCsvOrExcel("excel")}>
          <FileSpreadsheet className="h-4 w-4" /> Excel
        </Button>
      </div>
    </div>
  );
}
