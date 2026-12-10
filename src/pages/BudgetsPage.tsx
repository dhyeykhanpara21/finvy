import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, Plus, Target, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatCurrency, toMinorUnits } from "@shared/money";
import { getMonthDateRange, getZonedMonthKey } from "@shared/dates";
import { CategoryIcon } from "@/components/CategoryIcon";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalSheet,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

interface BudgetRow {
  id: string;
  name: string;
  totalLimitMinor: number;
  period: string;
  startDate: string;
  endDate: string;
  alertThresholdPct: number;
  spentMinor: number;
  remainingMinor: number;
  pctUsed: number;
  isAlertTriggered: boolean;
  categories: Array<{
    id: string;
    categoryId: string;
    categoryName: string;
    categoryIcon: string;
    categoryColor: string;
    limitMinor: number;
    spentMinor: number;
    remainingMinor: number;
    pctUsed: number;
  }>;
}

export default function BudgetsPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const defaultMonth = getMonthDateRange(getZonedMonthKey());
  const [name, setName] = useState("Monthly Budget");
  const [totalLimit, setTotalLimit] = useState("50000");
  const [startDate, setStartDate] = useState(defaultMonth.startDate);
  const [endDate, setEndDate] = useState(defaultMonth.endDate);
  const [threshold, setThreshold] = useState("80");
  const [catLimits, setCatLimits] = useState<Record<string, string>>({});

  const budgetsQuery = useQuery({
    queryKey: ["budgets", userId],
    queryFn: () => apiFetch<{ budgets: BudgetRow[] }>("/api/budgets"),
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", userId, "expense"],
    queryFn: () =>
      apiFetch<{ categories: Array<{ id: string; name: string }> }>(
        "/api/categories?type=expense"
      ),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const totalLimitMinor = toMinorUnits(totalLimit);
      const cats = Object.entries(catLimits)
        .filter(([, val]) => val && Number(val) > 0)
        .map(([categoryId, val]) => ({
          categoryId,
          limitMinor: toMinorUnits(val),
        }));

      return apiFetch("/api/budgets", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          totalLimitMinor,
          period: "monthly",
          startDate,
          endDate,
          alertThresholdPct: Number(threshold || 80),
          categories: cats,
        }),
      });
    },
    onSuccess: async () => {
      setCreateOpen(false);
      setCatLimits({});
      await queryClient.invalidateQueries();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/budgets/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDeleteId(null);
      await queryClient.invalidateQueries();
    },
  });

  const active = budgetsQuery.data?.budgets[0];

  return (
    <div className="space-y-4">
      {/* Header matching Screen 11 */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="touch-target flex items-center justify-center -ml-2 text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold">Budgets</h1>
        <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[#13172C] px-2.5 py-1.5 text-xs">
          {getZonedMonthKey()} <ChevronDown className="h-3 w-3 text-[var(--text-secondary)]" />
        </span>
      </div>

      {budgetsQuery.isLoading ? (
        <div className="h-44 rounded-3xl bg-white/5 animate-pulse" />
      ) : !active ? (
        <EmptyState
          icon={Target}
          title="No budgets created"
          description="Set monthly spending limits and category budgets."
          action={<Button onClick={() => setCreateOpen(true)}>+ Create Budget</Button>}
        />
      ) : (
        <div className="space-y-5">
          {budgetsQuery.data?.budgets.map((b) => (
            <div key={b.id} className="space-y-4">
              {/* Donut Summary matching Screen 11 */}
              <div className="flex items-center justify-between gap-4 px-2 py-2">
                <div
                  className="relative flex h-32 w-32 shrink-0 items-center justify-center rounded-full"
                  style={{
                    background: `conic-gradient(#24D5F5 0deg ${Math.min(
                      100,
                      b.pctUsed
                    ) * 1.8}deg, #7C3AED ${Math.min(100, b.pctUsed) * 1.8}deg ${
                      Math.min(100, b.pctUsed) * 3.6
                    }deg, rgba(255,255,255,0.08) 0deg)`,
                  }}
                >
                  <div className="flex h-22 w-22 flex-col items-center justify-center rounded-full bg-[var(--bg-primary)]">
                    <span className="text-xl font-extrabold">{b.pctUsed}%</span>
                    <span className="text-[11px] text-[var(--text-secondary)]">Used</span>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                      <span className="h-2 w-2 rounded-full bg-[#24D5F5]" /> Spent
                    </span>
                    <span className="font-bold text-sm tabular-nums">{formatCurrency(b.spentMinor)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                      <span className="h-2 w-2 rounded-full bg-[#F59E0B]" /> Budget
                    </span>
                    <span className="font-bold text-sm tabular-nums">
                      {formatCurrency(b.totalLimitMinor)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                      <span className="h-2 w-2 rounded-full bg-[#7C3AED]" /> Remaining
                    </span>
                    <span
                      className={cn(
                        "font-bold text-sm tabular-nums",
                        b.remainingMinor < 0 ? "text-[#FF5B70]" : "text-white"
                      )}
                    >
                      {formatCurrency(b.remainingMinor)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Category Budgets</h2>
                <button
                  onClick={() => setDeleteId(b.id)}
                  aria-label="Delete budget"
                  className="text-xs text-[var(--text-secondary)] hover:text-[#FF5B70] inline-flex items-center gap-1"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>

              <div className="space-y-2.5">
                {b.categories.length === 0 ? (
                  <Card className="p-4 text-xs text-[var(--text-secondary)] text-center">
                    No category caps set on "{b.name}".
                  </Card>
                ) : (
                  b.categories.map((cat) => (
                    <Card key={cat.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-white/90">
                            <CategoryIcon name={cat.categoryIcon} className="h-4 w-4" strokeWidth={1.5} />
                          </span>
                          <div>
                            <p className="text-sm font-semibold">{cat.categoryName}</p>
                            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                              {formatCurrency(cat.spentMinor)} / {formatCurrency(cat.limitMinor)}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-bold tabular-nums">{cat.pctUsed}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full finvy-gradient transition-all"
                          style={{ width: `${Math.min(100, cat.pctUsed)}%` }}
                        />
                      </div>
                    </Card>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Button size="lg" className="w-full" onClick={() => setCreateOpen(true)}>
        <Plus className="h-4 w-4" /> Create Budget
      </Button>

      <ModalSheet open={createOpen} onOpenChange={setCreateOpen} title="Create Budget">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3.5"
        >
          <div>
            <label className="text-xs text-[var(--text-secondary)]">Budget Name</label>
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Overall Limit (₹)</label>
              <Input required inputMode="decimal" value={totalLimit} onChange={(e) => setTotalLimit(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Alert Threshold (%)</label>
              <Input inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Start Date</label>
              <Input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">End Date</label>
              <Input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-xs text-[var(--text-secondary)]">Optional Category Caps (₹)</label>
            <div className="max-h-44 overflow-y-auto space-y-2 rounded-2xl border border-[var(--border-subtle)] p-2.5">
              {categoriesQuery.data?.categories.slice(0, 10).map((cat) => (
                <div key={cat.id} className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium">{cat.name}</span>
                  <Input
                    inputMode="decimal"
                    placeholder="No cap"
                    value={catLimits[cat.id] || ""}
                    onChange={(e) => setCatLimits((prev) => ({ ...prev, [cat.id]: e.target.value }))}
                    className="w-28 min-h-[38px] text-xs text-right"
                  />
                </div>
              ))}
            </div>
          </div>
          <Button type="submit" disabled={createMutation.isPending} className="w-full" size="lg">
            Save Budget
          </Button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete Budget?"
        description="This removes the budget and its category spending caps."
        confirmLabel="Delete"
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
      />
    </div>
  );
}
