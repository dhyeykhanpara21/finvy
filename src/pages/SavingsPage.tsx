import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, Plus, Trash2, Vault } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { SAVINGS_GOAL_PRESETS } from "@shared/constants";
import { formatCurrency, toMinorUnits } from "@shared/money";
import { formatDisplayDate } from "@shared/dates";
import { CategoryIcon } from "@/components/CategoryIcon";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalSheet,
  SelectField,
} from "@/components/ui/primitives";

interface GoalRow {
  id: string;
  name: string;
  targetAmountMinor: number;
  currentAmountMinor: number;
  targetDate: string | null;
  associatedAccountId: string | null;
  icon: string;
  color: string;
  status: string;
  progressPct: number;
  history: Array<{
    id: string;
    type: string;
    amountMinor: number;
    contributionDate: string;
    notes: string;
  }>;
}

export default function SavingsPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<GoalRow | null>(null);
  const [contribType, setContribType] = useState<"deposit" | "withdraw">("deposit");
  const [contribAmount, setContribAmount] = useState("");
  const [contribNotes, setContribNotes] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [name, setName] = useState("Emergency Fund");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("0");
  const [targetDate, setTargetDate] = useState("");
  const [associatedAccountId, setAssociatedAccountId] = useState("");

  const goalsQuery = useQuery({
    queryKey: ["savings-goals", userId],
    queryFn: () => apiFetch<{ goals: GoalRow[]; totalSavedMinor: number }>("/api/savings-goals"),
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts", userId],
    queryFn: () => apiFetch<{ accounts: Array<{ id: string; name: string }> }>("/api/accounts"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/savings-goals", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          targetAmountMinor: toMinorUnits(targetAmount),
          currentAmountMinor: toMinorUnits(currentAmount || "0"),
          targetDate: targetDate || null,
          associatedAccountId: associatedAccountId || null,
        }),
      }),
    onSuccess: async () => {
      setCreateOpen(false);
      setTargetAmount("");
      setCurrentAmount("0");
      await queryClient.invalidateQueries();
    },
  });

  const contribMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/savings-goals/${selectedGoal!.id}/contributions`, {
        method: "POST",
        body: JSON.stringify({
          type: contribType,
          amountMinor: toMinorUnits(contribAmount),
          notes: contribNotes.trim(),
        }),
      }),
    onSuccess: async () => {
      setSelectedGoal(null);
      setContribAmount("");
      setContribNotes("");
      await queryClient.invalidateQueries();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/savings-goals/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDeleteId(null);
      setSelectedGoal(null);
      await queryClient.invalidateQueries();
    },
  });

  return (
    <div className="space-y-4">
      {/* Header matching Screen 12 */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="touch-target flex items-center justify-center -ml-2 text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold">Savings Goals</h1>
        <div className="w-9" />
      </div>

      {goalsQuery.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white/5 animate-pulse" />
          ))}
        </div>
      ) : (goalsQuery.data?.goals.length || 0) === 0 ? (
        <EmptyState
          icon={Vault}
          title="No savings goals yet"
          description="Track Emergency Fund, New Laptop, Travel, or Education goals."
        />
      ) : (
        <div className="space-y-3">
          {goalsQuery.data?.goals.map((g) => (
            <Card
              key={g.id}
              onClick={() => setSelectedGoal(g)}
              className="p-3.5 space-y-3 cursor-pointer hover:border-[var(--border-strong)] transition"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-white/90">
                    <CategoryIcon name={g.icon || "Target"} className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-sm">{g.name}</h3>
                    <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                      {formatCurrency(g.currentAmountMinor)} / {formatCurrency(g.targetAmountMinor)}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-white tabular-nums shrink-0">
                  {g.progressPct}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full finvy-gradient transition-all"
                  style={{ width: `${g.progressPct}%` }}
                />
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Full-width bottom CTA matching Screen 12 */}
      <Button size="lg" className="w-full" onClick={() => setCreateOpen(true)}>
        <Plus className="h-4 w-4" /> Add Goal
      </Button>

      <ModalSheet open={createOpen} onOpenChange={setCreateOpen} title="Add Savings Goal">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3.5"
        >
          <div className="flex flex-wrap gap-1.5">
            {SAVINGS_GOAL_PRESETS.map((preset) => (
              <button
                type="button"
                key={preset}
                onClick={() => setName(preset)}
                className="rounded-full bg-white/8 px-3 py-1 text-xs hover:bg-white/15"
              >
                {preset}
              </button>
            ))}
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)]">Goal Name</label>
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Target Amount (₹)</label>
              <Input required inputMode="decimal" placeholder="100000" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Starting Saved (₹)</label>
              <Input inputMode="decimal" value={currentAmount} onChange={(e) => setCurrentAmount(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Target Date</label>
              <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Linked Account</label>
              <SelectField value={associatedAccountId} onChange={(e) => setAssociatedAccountId(e.target.value)}>
                <option value="">None</option>
                {accountsQuery.data?.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
          <Button type="submit" disabled={createMutation.isPending} className="w-full" size="lg">
            Create Goal
          </Button>
        </form>
      </ModalSheet>

      <ModalSheet
        open={Boolean(selectedGoal)}
        onOpenChange={(open) => !open && setSelectedGoal(null)}
        title={selectedGoal?.name || "Goal"}
        description={
          selectedGoal
            ? `${formatCurrency(selectedGoal.currentAmountMinor)} of ${formatCurrency(
                selectedGoal.targetAmountMinor
              )}`
            : undefined
        }
      >
        {selectedGoal && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                contribMutation.mutate();
              }}
              className="space-y-3 rounded-2xl border border-[var(--border-subtle)] p-3.5"
            >
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={contribType === "deposit" ? "primary" : "secondary"}
                  onClick={() => setContribType("deposit")}
                >
                  <ArrowDownLeft className="h-4 w-4" /> Add Funds
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={contribType === "withdraw" ? "danger" : "secondary"}
                  onClick={() => setContribType("withdraw")}
                >
                  <ArrowUpRight className="h-4 w-4" /> Withdraw
                </Button>
              </div>
              <Input
                required
                inputMode="decimal"
                placeholder="Amount (₹)"
                value={contribAmount}
                onChange={(e) => setContribAmount(e.target.value)}
              />
              <Input placeholder="Notes (optional)" value={contribNotes} onChange={(e) => setContribNotes(e.target.value)} />
              <Button type="submit" className="w-full" disabled={contribMutation.isPending}>
                {contribType === "deposit" ? "Add Contribution" : "Withdraw from Goal"}
              </Button>
            </form>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase text-[var(--text-secondary)]">Goal History</h4>
              {selectedGoal.history.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No contributions yet.</p>
              ) : (
                <div className="max-h-40 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
                  {selectedGoal.history.map((h) => (
                    <div key={h.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <span>{formatDisplayDate(h.contributionDate)}</span>
                      <span className={h.type === "withdraw" ? "font-bold text-[#FF5B70]" : "font-bold text-[#21C77A]"}>
                        {h.type === "withdraw" ? "-" : "+"}
                        {formatCurrency(h.amountMinor)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <Button variant="danger" size="sm" className="w-full" onClick={() => setDeleteId(selectedGoal.id)}>
              <Trash2 className="h-4 w-4" /> Delete Goal
            </Button>
          </div>
        )}
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete Savings Goal?"
        description="This removes the goal and its allocation log."
        confirmLabel="Delete"
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
      />
    </div>
  );
}
