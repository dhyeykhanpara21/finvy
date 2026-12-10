import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowLeftRight } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatCurrency, toMinorUnits } from "@shared/money";
import { queueOfflineAction } from "@/lib/syncEngine";
import { Button, Card, Input, SelectField } from "@/components/ui/primitives";

export default function TransferPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [sourceAccountId, setSourceAccountId] = useState("");
  const [destinationAccountId, setDestinationAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [transferDate, setTransferDate] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [offlineMsg, setOfflineMsg] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: ["accounts", userId],
    queryFn: () =>
      apiFetch<{
        accounts: Array<{
          id: string;
          name: string;
          type: string;
          currentBalanceMinor: number;
        }>;
      }>("/api/accounts", { offlineCacheKey: { userId, name: "accounts_list" } }),
  });

  useEffect(() => {
    const accts = accountsQuery.data?.accounts || [];
    if (accts.length >= 2 && !sourceAccountId && !destinationAccountId) {
      setSourceAccountId(accts[0].id);
      setDestinationAccountId(accts[1].id);
    }
  }, [accountsQuery.data, sourceAccountId, destinationAccountId]);

  const transferMutation = useMutation({
    mutationFn: async () => {
      setError(null);
      if (sourceAccountId === destinationAccountId) {
        throw new Error("Source and destination accounts must be different");
      }
      const amountMinor = toMinorUnits(amount);
      if (amountMinor <= 0) throw new Error("Transfer amount must be positive");

      const dst = accountsQuery.data?.accounts.find((a) => a.id === destinationAccountId);
      const payload = {
        sourceAccountId,
        destinationAccountId,
        amountMinor,
        transferDate: new Date(transferDate).toISOString(),
        notes: notes.trim(),
        isCardPayment: dst?.type === "credit_card",
        idempotencyKey: `tr-${crypto.randomUUID()}`,
      };

      if (!navigator.onLine) {
        await queueOfflineAction({
          userId,
          entityType: "transfer",
          endpoint: "/api/transfers",
          method: "POST",
          payload,
        });
        setOfflineMsg("Transfer queued offline. It will execute atomically on sync.");
        return null;
      }

      return apiFetch("/api/transfers", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async (res) => {
      if (res) {
        await queryClient.invalidateQueries();
        navigate("/accounts");
      }
    },
    onError: (err) => setError((err as Error).message),
  });

  return (
    <div className="space-y-5 max-w-lg mx-auto">
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          className="touch-target flex items-center gap-1 text-sm text-[var(--text-secondary)]"
        >
          <ArrowLeft className="h-5 w-5" /> Back
        </button>
        <h1 className="text-lg font-bold">Money Transfer</h1>
        <div className="w-12" />
      </div>

      {error && (
        <div className="rounded-2xl border border-[#FF5B70]/40 bg-[#FF5B70]/15 p-3.5 text-sm text-[#FF5B70]">
          {error}
        </div>
      )}
      {offlineMsg && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/15 p-3.5 text-sm text-amber-200">
          {offlineMsg}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          transferMutation.mutate();
        }}
        className="space-y-4"
      >
        <Card className="py-6 text-center">
          <p className="text-xs text-[var(--text-secondary)] mb-2">
            Internal transfers never inflate income or expenses
          </p>
          <div className="flex items-center justify-center gap-1">
            <span className="text-3xl font-bold text-[#168BFF]">₹</span>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-48 bg-transparent text-center text-4xl font-extrabold tabular-nums focus:outline-none"
            />
          </div>
        </Card>

        <Card className="space-y-3.5">
          <div>
            <label className="text-xs text-[var(--text-secondary)]">From Account</label>
            <SelectField
              value={sourceAccountId}
              onChange={(e) => setSourceAccountId(e.target.value)}
            >
              {accountsQuery.data?.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatCurrency(a.currentBalanceMinor)})
                </option>
              ))}
            </SelectField>
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                const tmp = sourceAccountId;
                setSourceAccountId(destinationAccountId);
                setDestinationAccountId(tmp);
              }}
              aria-label="Swap accounts"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#168BFF]/15 text-[#168BFF]"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)]">To Account</label>
            <SelectField
              value={destinationAccountId}
              onChange={(e) => setDestinationAccountId(e.target.value)}
            >
              {accountsQuery.data?.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatCurrency(a.currentBalanceMinor)})
                </option>
              ))}
            </SelectField>
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)]">Transfer Date</label>
            <Input
              type="datetime-local"
              value={transferDate}
              onChange={(e) => setTransferDate(e.target.value)}
            />
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)]">Notes</label>
            <Input
              placeholder="e.g. Credit card bill or wallet top-up"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </Card>

        <Button
          type="submit"
          disabled={transferMutation.isPending}
          className="w-full"
          size="lg"
        >
          {transferMutation.isPending ? "Transferring..." : "Confirm Transfer"}
        </Button>
      </form>
    </div>
  );
}
