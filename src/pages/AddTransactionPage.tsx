import React, { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  Plus,
  Store,
  Utensils,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PAYMENT_METHODS, type PaymentMethod } from "@shared/constants";
import { toMinorUnits } from "@shared/money";
import { queueOfflineAction } from "@/lib/syncEngine";
import { Button, Card, Input, ModalSheet, SelectField } from "@/components/ui/primitives";

export default function AddTransactionPage({ userId }: { userId: string }) {
  const { kind } = useParams<{ kind: "expense" | "income" }>();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("edit");
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const txType = kind === "income" ? "income" : "expense";

  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [merchant, setMerchant] = useState("");
  const [description, setDescription] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [transactionDate, setTransactionDate] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("upi");
  const [notes, setNotes] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [showExtra, setShowExtra] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [offlineSavedMsg, setOfflineSavedMsg] = useState<string | null>(null);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");

  const accountsQuery = useQuery({
    queryKey: ["accounts", userId],
    queryFn: () =>
      apiFetch<{ accounts: Array<{ id: string; name: string }> }>("/api/accounts", {
        offlineCacheKey: { userId, name: "accounts_list" },
      }),
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", userId, txType],
    queryFn: () =>
      apiFetch<{ categories: Array<{ id: string; name: string; type: string }> }>(
        `/api/categories?type=${txType}`,
        { offlineCacheKey: { userId, name: `categories_${txType}` } }
      ),
  });

  useEffect(() => {
    if (!editId) return;
    apiFetch<{
      transaction: {
        accountId: string;
        categoryId: string | null;
        amountMinor: number;
        merchant: string;
        description: string;
        subcategory: string;
        transactionDate: string;
        paymentMethod: PaymentMethod;
        notes: string;
        tags: string[];
        receiptId: string | null;
        updatedAt: string;
      };
    }>(`/api/transactions/${editId}`)
      .then((res) => {
        const t = res.transaction;
        setAccountId(t.accountId);
        setCategoryId(t.categoryId || "");
        setAmount(String(t.amountMinor / 100));
        setMerchant(t.merchant);
        setDescription(t.description);
        setSubcategory(t.subcategory || "");
        setTransactionDate(t.transactionDate.slice(0, 16));
        setPaymentMethod(t.paymentMethod);
        setNotes(t.notes);
        setTagsInput((t.tags || []).join(", "));
        setReceiptId(t.receiptId);
        setBaseUpdatedAt(t.updatedAt);
      })
      .catch(() => {});
  }, [editId]);

  useEffect(() => {
    if (!accountId && accountsQuery.data?.accounts[0]) {
      setAccountId(accountsQuery.data.accounts[0].id);
    }
  }, [accountsQuery.data, accountId]);

  useEffect(() => {
    if (!categoryId && categoriesQuery.data?.categories[0]) {
      setCategoryId(categoriesQuery.data.categories[0].id);
    }
  }, [categoriesQuery.data, categoryId]);

  const handleReceiptUpload = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/receipts/upload", {
      method: "POST",
      credentials: "include",
      body: form,
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Failed to upload receipt");
      return;
    }
    const data = await res.json();
    setReceiptId(data.receipt.id);
    setReceiptPreview(data.receipt.signedUrl);
  };

  const createCategoryMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ category?: { id: string } }>("/api/categories", {
        method: "POST",
        body: JSON.stringify({ name: newCatName.trim(), type: txType }),
      }),
    onSuccess: async (res) => {
      setCatModalOpen(false);
      setNewCatName("");
      await queryClient.invalidateQueries({ queryKey: ["categories", userId, txType] });
      if (res.category?.id) setCategoryId(res.category.id);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      setError(null);
      const amountMinor = toMinorUnits(amount);
      if (amountMinor <= 0) throw new Error("Amount must be greater than zero");
      if (!accountId) throw new Error("Please select an account");

      const payload = {
        accountId,
        categoryId: categoryId || null,
        type: txType,
        amountMinor,
        merchant: merchant.trim(),
        description: description.trim(),
        subcategory: subcategory.trim(),
        transactionDate: new Date(transactionDate).toISOString(),
        paymentMethod,
        notes: notes.trim(),
        tags: tagsInput
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        receiptId,
        idempotencyKey: `tx-${crypto.randomUUID()}`,
        ...(editId && baseUpdatedAt ? { baseUpdatedAt } : {}),
      };

      if (!navigator.onLine) {
        await queueOfflineAction({
          userId,
          entityType: editId ? "transaction_update" : "transaction",
          endpoint: editId ? `/api/transactions/${editId}` : "/api/transactions",
          method: editId ? "PATCH" : "POST",
          payload,
          baseUpdatedAt,
        });
        setOfflineSavedMsg("Saved offline to Sync Queue. It will sync when you reconnect.");
        return null;
      }

      return apiFetch(editId ? `/api/transactions/${editId}` : "/api/transactions", {
        method: editId ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async (res) => {
      if (res) {
        await queryClient.invalidateQueries();
        navigate("/activity");
      }
    },
    onError: (err) => setError((err as Error).message),
  });

  return (
    <div className="space-y-4 max-w-md mx-auto">
      {/* Header matching Screen 9 */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="touch-target flex items-center justify-center -ml-2 text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold">
          {editId ? "Edit" : "Add"} {txType === "income" ? "Income" : "Expense"}
        </h1>
        <div className="w-9" />
      </div>

      {error && (
        <div className="rounded-2xl border border-[#FF5B70]/40 bg-[#FF5B70]/15 p-3 text-xs text-[#FF5B70]">
          {error}
        </div>
      )}
      {offlineSavedMsg && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/15 p-3 text-xs text-amber-200 space-y-2">
          <p>{offlineSavedMsg}</p>
          <Button size="sm" variant="secondary" onClick={() => navigate("/activity")}>
            Go to Transactions
          </Button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="space-y-3"
      >
        {/* Centered Amount Hero Card matching Screen 9 */}
        <div className="finvy-card py-5 px-4 text-center">
          <div className="flex items-center justify-center gap-0.5">
            <span className="text-3xl font-extrabold text-white">₹</span>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="1,250"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-44 bg-transparent text-center text-4xl font-extrabold tabular-nums text-white placeholder:text-white/25 focus:outline-none"
            />
          </div>
        </div>

        {/* Stacked Field Rows matching Screen 9 */}
        <div className="space-y-2.5">
          {/* Category Row */}
          <div className="finvy-card flex items-center gap-3 px-4 py-2.5">
            <Utensils className="h-4.5 w-4.5 shrink-0 text-[var(--text-secondary)]" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-[var(--text-secondary)]">
                {txType === "income" ? "Source / Category" : "Category"}
              </p>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none"
              >
                {categoriesQuery.data?.categories.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#13172C]">
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              aria-label="Add custom category"
              className="p-1 text-[var(--text-secondary)] hover:text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Merchant Row */}
          <div className="finvy-card flex items-center gap-3 px-4 py-2.5">
            <Store className="h-4.5 w-4.5 shrink-0 text-[var(--text-secondary)]" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-[var(--text-secondary)]">
                {txType === "income" ? "Payer / Client" : "Merchant"}
              </p>
              <input
                placeholder={txType === "income" ? "TechCorp India" : "Zomato"}
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className="w-full bg-transparent text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none"
              />
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
          </div>

          {/* Date & Time Row */}
          <div className="finvy-card flex items-center gap-3 px-4 py-2.5">
            <Calendar className="h-4.5 w-4.5 shrink-0 text-[var(--text-secondary)]" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-[var(--text-secondary)]">Date & Time</p>
              <input
                type="datetime-local"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none"
              />
            </div>
          </div>

          {/* Account Row */}
          <div className="finvy-card flex items-center gap-3 px-4 py-2.5">
            <Landmark className="h-4.5 w-4.5 shrink-0 text-[var(--text-secondary)]" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-[var(--text-secondary)]">
                {txType === "income" ? "Account Credited" : "Account"}
              </p>
              <select
                required
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none"
              >
                {accountsQuery.data?.accounts.map((a) => (
                  <option key={a.id} value={a.id} className="bg-[#13172C]">
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
          </div>

          {/* Payment Method Row */}
          <div className="finvy-card flex items-center gap-3 px-4 py-2.5">
            <CreditCard className="h-4.5 w-4.5 shrink-0 text-[var(--text-secondary)]" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-[var(--text-secondary)]">Payment Method</p>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm} className="bg-[#13172C]">
                    {pm.replace("_", " ").toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
          </div>

          {/* Notes Card matching Screen 9 */}
          <div className="finvy-card px-4 py-3">
            <p className="text-[11px] text-[var(--text-secondary)] mb-1">Notes (optional)</p>
            <input
              placeholder="Dinner with friends"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none"
            />
          </div>
        </div>

        {/* Optional Extra Details Toggle (Description, Subcategory, Tags) */}
        <button
          type="button"
          onClick={() => setShowExtra((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-white"
        >
          <ChevronDown className={`h-3.5 w-3.5 transition ${showExtra ? "rotate-180" : ""}`} />
          More details (description, subcategory, tags)
        </button>

        {showExtra && (
          <Card className="space-y-2.5 p-3.5">
            <Input
              placeholder="Description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                placeholder="Subcategory"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
              />
              <Input
                placeholder="Tags (comma-sep)"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
              />
            </div>
          </Card>
        )}

        {/* Add Receipt Thumbnails matching Screen 9 */}
        {txType === "expense" && (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-semibold text-white">Add Receipt</p>
            <div className="flex items-center gap-3">
              {receiptPreview && (
                <div className="relative h-14 w-14">
                  <img
                    src={receiptPreview}
                    alt="Receipt preview"
                    className="h-14 w-14 rounded-xl object-cover border border-white/15"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptId(null);
                      setReceiptPreview(null);
                    }}
                    aria-label="Remove receipt"
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#070914] shadow"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              <label className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[#13172C] text-[var(--text-secondary)] hover:border-[#7C3AED]">
                <Plus className="h-5 w-5" />
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleReceiptUpload(f);
                  }}
                />
              </label>
            </div>
          </div>
        )}

        <Button type="submit" disabled={saveMutation.isPending} className="w-full mt-2" size="lg">
          {saveMutation.isPending
            ? "Saving..."
            : `Save ${txType === "income" ? "Income" : "Expense"}`}
        </Button>
      </form>

      <ModalSheet open={catModalOpen} onOpenChange={setCatModalOpen} title="New Custom Category">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCategoryMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            required
            placeholder="Category name"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
          />
          <Button type="submit" className="w-full" disabled={createCategoryMutation.isPending}>
            Create Category
          </Button>
        </form>
      </ModalSheet>
    </div>
  );
}
