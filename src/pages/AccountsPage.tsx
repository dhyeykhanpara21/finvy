import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Plus,
  RefreshCw,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABELS, type AccountType } from "@shared/constants";
import { formatCurrency, toMinorUnits } from "@shared/money";
import { formatDisplayDate } from "@shared/dates";
import { CategoryIcon } from "@/components/CategoryIcon";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalSheet,
  SelectField,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

interface AccountRow {
  id: string;
  name: string;
  type: AccountType;
  institution: string;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  currency: string;
  color: string;
  icon: string;
  notes: string;
  isArchived: boolean;
}

export default function AccountsPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AccountRow | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [cashActionModal, setCashActionModal] = useState<{
    account: AccountRow;
    action: "deposit" | "withdrawal";
  } | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [reconcileMsg, setReconcileMsg] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("savings");
  const [institution, setInstitution] = useState("");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [color, setColor] = useState("#168BFF");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [cashAmount, setCashAmount] = useState("");
  const [cashNotes, setCashNotes] = useState("");

  const accountsQuery = useQuery({
    queryKey: ["accounts", userId, showArchived],
    queryFn: () =>
      apiFetch<{ accounts: AccountRow[]; totalBalanceMinor: number }>(
        `/api/accounts?includeArchived=${showArchived}`,
        { offlineCacheKey: { userId, name: "accounts_list" } }
      ),
  });

  const historyQuery = useQuery({
    queryKey: ["account-history", userId, selectedAccountId],
    queryFn: () =>
      apiFetch<{
        account: AccountRow;
        history: Array<{
          id: string;
          type: string;
          amountMinor: number;
          merchant: string;
          description: string;
          transactionDate: string;
        }>;
      }>(`/api/accounts/${selectedAccountId}`),
    enabled: Boolean(selectedAccountId),
  });

  const openCreate = () => {
    setEditing(null);
    setName("");
    setType("savings");
    setInstitution("");
    setOpeningBalance("0");
    setColor("#168BFF");
    setNotes("");
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (acct: AccountRow) => {
    setEditing(acct);
    setName(acct.name);
    setType(acct.type);
    setInstitution(acct.institution);
    setOpeningBalance(String(acct.openingBalanceMinor / 100));
    setColor(acct.color);
    setNotes(acct.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const openingBalanceMinor = toMinorUnits(openingBalance || "0");
      const iconMap: Record<AccountType, string> = {
        cash: "Banknote",
        savings: "Landmark",
        current: "Building2",
        upi: "Smartphone",
        wallet: "Wallet",
        credit_card: "CreditCard",
        other: "PlusCircle",
      };
      const payload = {
        name: name.trim(),
        type,
        institution: institution.trim(),
        openingBalanceMinor,
        color,
        icon: iconMap[type],
        notes: notes.trim(),
      };
      if (editing) {
        return apiFetch(`/api/accounts/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch("/api/accounts", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      setModalOpen(false);
      await queryClient.invalidateQueries();
    },
    onError: (err) => setFormError((err as Error).message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/accounts/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setConfirmArchiveId(null);
      setSelectedAccountId(null);
      await queryClient.invalidateQueries();
    },
  });

  const cashMutation = useMutation({
    mutationFn: async () => {
      if (!cashActionModal) return;
      const amountMinor = toMinorUnits(cashAmount);
      return apiFetch(`/api/accounts/${cashActionModal.account.id}/deposit-withdraw`, {
        method: "POST",
        body: JSON.stringify({
          action: cashActionModal.action,
          amountMinor,
          notes: cashNotes.trim(),
        }),
      });
    },
    onSuccess: async () => {
      setCashActionModal(null);
      setCashAmount("");
      setCashNotes("");
      await queryClient.invalidateQueries();
    },
  });

  const reconcileMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ reconciled: boolean; discrepancyMinor: number; computedBalanceMinor: number }>(
        `/api/accounts/${id}/reconcile`,
        { method: "POST" }
      ),
    onSuccess: async (res) => {
      setReconcileMsg(
        res.reconciled
          ? `Balance verified (${formatCurrency(res.computedBalanceMinor)}).`
          : `Reconciled drift of ${formatCurrency(res.discrepancyMinor)} against ledger.`
      );
      await queryClient.invalidateQueries();
    },
  });

  const totalMinor = accountsQuery.data?.totalBalanceMinor ?? 0;

  return (
    <div className="space-y-4">
      {/* Header matching Screen 8: < Accounts */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="touch-target flex items-center justify-center -ml-2 text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold">Accounts</h1>
        <button
          onClick={() => navigate("/transfer")}
          aria-label="Transfer"
          className="touch-target flex items-center justify-center text-[#818CF8]"
        >
          <ArrowLeftRight className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Total Balance Violet Glow Card */}
      <div className="finvy-hero-card rounded-2xl p-5 text-white">
        <p className="text-xs text-[#C4C9E2]">Total Balance</p>
        <p className="mt-1 text-3xl font-extrabold tabular-nums">{formatCurrency(totalMinor)}</p>
      </div>

      {reconcileMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#21C77A]/30 bg-[#21C77A]/10 px-4 py-2.5 text-xs text-[#21C77A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{reconcileMsg}</span>
        </div>
      )}

      {accountsQuery.isLoading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-white/5 animate-pulse" />
          ))}
        </div>
      ) : (accountsQuery.data?.accounts.length || 0) === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No accounts yet"
          description="Add your bank accounts, cash, wallets, or credit cards."
        />
      ) : (
        <div className="space-y-2.5">
          {accountsQuery.data?.accounts.map((acct) => (
            <div
              key={acct.id}
              onClick={() => setSelectedAccountId(acct.id)}
              className={cn(
                "finvy-card flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer hover:border-[var(--border-strong)] transition",
                acct.isArchived && "opacity-60"
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-white/90">
                  <CategoryIcon name={acct.icon} className="h-4.5 w-4.5" strokeWidth={1.5} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold text-sm">{acct.name}</p>
                    {acct.isArchived && <Badge>Archived</Badge>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={cn(
                    "text-sm font-bold tabular-nums",
                    acct.currentBalanceMinor < 0 ? "text-white" : "text-white"
                  )}
                >
                  {acct.currentBalanceMinor < 0
                    ? `- ${formatCurrency(Math.abs(acct.currentBalanceMinor), { currency: acct.currency })}`
                    : formatCurrency(acct.currentBalanceMinor, { currency: acct.currency })}
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full-width Gradient CTA matching Screen 8 */}
      <Button size="lg" className="w-full" onClick={openCreate}>
        <Plus className="h-4 w-4" /> Add Account
      </Button>

      <div className="flex justify-center">
        <button
          onClick={() => setShowArchived((v) => !v)}
          className="text-xs text-[var(--text-secondary)] underline touch-target"
        >
          {showArchived ? "Hide Archived Accounts" : "Show Archived Accounts"}
        </button>
      </div>

      {/* Add / Edit Modal */}
      <ModalSheet
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editing ? "Edit Account" : "Add Account"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3.5"
        >
          {formError && (
            <div className="rounded-xl bg-[#FF5B70]/15 p-3 text-xs text-[#FF5B70]">{formError}</div>
          )}
          <div>
            <label className="text-xs text-[var(--text-secondary)]">Account Name</label>
            <Input required placeholder="e.g. HDFC Savings" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Type</label>
              <SelectField value={type} onChange={(e) => setType(e.target.value as AccountType)}>
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ACCOUNT_TYPE_LABELS[t]}
                  </option>
                ))}
              </SelectField>
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Opening Balance (₹)</label>
              <Input inputMode="decimal" placeholder="0" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Institution</label>
              <Input placeholder="HDFC Bank" value={institution} onChange={(e) => setInstitution(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Color</label>
              <Input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-11 p-1.5" />
            </div>
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)]">Notes</label>
            <Input placeholder="Optional notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <Button type="submit" disabled={saveMutation.isPending} className="w-full" size="lg">
            {saveMutation.isPending ? "Saving..." : editing ? "Save Changes" : "Create Account"}
          </Button>
        </form>
      </ModalSheet>

      {/* Account Detail Sheet */}
      <ModalSheet
        open={Boolean(selectedAccountId)}
        onOpenChange={(open) => !open && setSelectedAccountId(null)}
        title={historyQuery.data?.account.name || "Account Details"}
        description={
          historyQuery.data
            ? `${ACCOUNT_TYPE_LABELS[historyQuery.data.account.type]} • Balance ${formatCurrency(
                historyQuery.data.account.currentBalanceMinor
              )}`
            : undefined
        }
      >
        {historyQuery.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setCashActionModal({ account: historyQuery.data!.account, action: "deposit" })
                }
              >
                <ArrowDownLeft className="h-4 w-4 text-[#21C77A]" /> Deposit
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setCashActionModal({ account: historyQuery.data!.account, action: "withdrawal" })
                }
              >
                <ArrowUpRight className="h-4 w-4 text-[#FF5B70]" /> Withdraw
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const acct = historyQuery.data!.account;
                  setSelectedAccountId(null);
                  openEdit(acct);
                }}
              >
                Edit Account
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => reconcileMutation.mutate(historyQuery.data!.account.id)}
              >
                <RefreshCw className="h-4 w-4" /> Reconcile
              </Button>
            </div>

            {!historyQuery.data.account.isArchived && (
              <Button
                variant="danger"
                size="sm"
                className="w-full"
                onClick={() => setConfirmArchiveId(historyQuery.data!.account.id)}
              >
                <Archive className="h-4 w-4" /> Archive / Delete Account
              </Button>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase text-[var(--text-secondary)]">
                Account History
              </h4>
              {historyQuery.data.history.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No transactions yet.</p>
              ) : (
                <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
                  {historyQuery.data.history.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{tx.merchant || tx.description || tx.type}</p>
                        <p className="text-[var(--text-secondary)]">{formatDisplayDate(tx.transactionDate)}</p>
                      </div>
                      <span
                        className={cn(
                          "font-bold tabular-nums",
                          tx.type === "income" || tx.type === "transfer_in" || tx.type === "card_payment"
                            ? "text-[#21C77A]"
                            : "text-[#FF5B70]"
                        )}
                      >
                        {formatCurrency(tx.amountMinor)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </ModalSheet>

      <ModalSheet
        open={Boolean(cashActionModal)}
        onOpenChange={(open) => !open && setCashActionModal(null)}
        title={cashActionModal?.action === "deposit" ? "Deposit Funds" : "Withdraw Funds"}
        description={cashActionModal?.account.name}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            cashMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            required
            inputMode="decimal"
            placeholder="Amount (₹)"
            value={cashAmount}
            onChange={(e) => setCashAmount(e.target.value)}
            className="text-2xl font-bold text-center"
          />
          <Input placeholder="Notes (optional)" value={cashNotes} onChange={(e) => setCashNotes(e.target.value)} />
          <Button type="submit" disabled={cashMutation.isPending} className="w-full" size="lg">
            Confirm
          </Button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(confirmArchiveId)}
        onOpenChange={(open) => !open && setConfirmArchiveId(null)}
        title="Archive or Delete Account?"
        description="Accounts with transaction history are archived to preserve accuracy. Empty accounts are deleted permanently."
        confirmLabel="Proceed"
        onConfirm={() => confirmArchiveId && archiveMutation.mutate(confirmArchiveId)}
      />
    </div>
  );
}
