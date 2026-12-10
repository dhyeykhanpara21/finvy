import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Plus, Repeat, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { RECURRING_FREQUENCIES, type RecurringFrequency } from "@shared/constants";
import { formatCurrency, toMinorUnits } from "@shared/money";
import { formatDisplayDate } from "@shared/dates";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalSheet,
  SelectField,
} from "@/components/ui/primitives";

interface RecurringRow {
  id: string;
  accountId: string;
  transactionType: "income" | "expense";
  amountMinor: number;
  merchant: string;
  description: string;
  frequency: RecurringFrequency;
  nextExecutionDate: string;
  isActive: boolean;
  accountName: string | null;
  categoryName: string | null;
}

export default function RecurringPage({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [transactionType, setTransactionType] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [frequency, setFrequency] = useState<RecurringFrequency>("monthly");
  const [nextExecutionDate, setNextExecutionDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  const recQuery = useQuery({
    queryKey: ["recurring", userId],
    queryFn: () => apiFetch<{ recurring: RecurringRow[] }>("/api/recurring"),
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts", userId],
    queryFn: () =>
      apiFetch<{ accounts: Array<{ id: string; name: string }> }>("/api/accounts"),
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", userId],
    queryFn: () =>
      apiFetch<{ categories: Array<{ id: string; name: string; type: string }> }>(
        "/api/categories"
      ),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/recurring", {
        method: "POST",
        body: JSON.stringify({
          accountId: accountId || accountsQuery.data?.accounts[0]?.id,
          categoryId: categoryId || null,
          transactionType,
          amountMinor: toMinorUnits(amount),
          merchant: merchant.trim(),
          description: merchant.trim(),
          frequency,
          nextExecutionDate,
        }),
      }),
    onSuccess: async () => {
      setOpen(false);
      setAmount("");
      setMerchant("");
      await queryClient.invalidateQueries();
    },
  });

  const executeMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/recurring/${id}/execute`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/recurring/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDeleteId(null);
      await queryClient.invalidateQueries();
    },
  });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Recurring Rules</h1>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add Rule
        </Button>
      </div>

      {recQuery.isLoading ? (
        <div className="h-32 rounded-2xl bg-white/5 animate-pulse" />
      ) : (recQuery.data?.recurring.length || 0) === 0 ? (
        <EmptyState
          icon={Repeat}
          title="No recurring rules"
          description="Schedule monthly salary, rent, SIPs, or OTT subscriptions."
          action={<Button onClick={() => setOpen(true)}>+ Add Rule</Button>}
        />
      ) : (
        <div className="space-y-3">
          {recQuery.data?.recurring.map((r) => (
            <Card key={r.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate font-semibold text-sm">
                    {r.merchant || r.description || "Recurring"}
                  </p>
                  <Badge tone={r.transactionType === "income" ? "income" : "expense"}>
                    {r.frequency}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Next: {formatDisplayDate(r.nextExecutionDate)} • {r.accountName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-sm font-bold tabular-nums">
                  {formatCurrency(r.amountMinor)}
                </span>
                <button
                  onClick={() => executeMutation.mutate(r.id)}
                  title="Record now and advance next date"
                  aria-label="Execute recurring transaction"
                  className="touch-target flex h-9 w-9 items-center justify-center rounded-xl bg-[#168BFF]/15 text-[#168BFF]"
                >
                  <Play className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setDeleteId(r.id)}
                  aria-label="Delete rule"
                  className="touch-target flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF5B70]/10 text-[#FF5B70]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ModalSheet open={open} onOpenChange={setOpen} title="New Recurring Rule">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              value={transactionType}
              onChange={(e) => setTransactionType(e.target.value as "expense" | "income")}
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </SelectField>
            <Input
              required
              inputMode="decimal"
              placeholder="Amount (₹)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>

          <Input
            required
            placeholder="Merchant / Title (e.g. Netflix, Salary)"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              value={accountId || accountsQuery.data?.accounts[0]?.id || ""}
              onChange={(e) => setAccountId(e.target.value)}
            >
              {accountsQuery.data?.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Category</option>
              {categoriesQuery.data?.categories
                .filter((c) => c.type === transactionType)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </SelectField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
            >
              {RECURRING_FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </SelectField>
            <Input
              type="date"
              required
              value={nextExecutionDate}
              onChange={(e) => setNextExecutionDate(e.target.value)}
            />
          </div>

          <Button type="submit" disabled={createMutation.isPending} className="w-full" size="lg">
            Save Recurring Rule
          </Button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete Recurring Rule?"
        description="Past recorded transactions will be preserved."
        confirmLabel="Delete"
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
      />
    </div>
  );
}
