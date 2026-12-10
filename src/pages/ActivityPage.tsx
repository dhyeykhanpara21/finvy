import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Copy, Edit3, FileText, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatCurrency } from "@shared/money";
import { formatDisplayDate, formatDisplayDateTime, getZonedTodayIso } from "@shared/dates";
import { CategoryIcon } from "@/components/CategoryIcon";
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
import { cn } from "@/lib/utils";

interface TxRow {
  id: string;
  accountId: string;
  categoryId: string | null;
  type: string;
  amountMinor: number;
  merchant: string;
  description: string;
  transactionDate: string;
  paymentMethod: string;
  notes: string;
  subcategory: string;
  tags: string[];
  receiptId: string | null;
  accountName: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  updatedAt: string;
}

export default function ActivityPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [typeFilter, setTypeFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sortBy, setSortBy] = useState<"date" | "amount">("date");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);

  const [selectedTx, setSelectedTx] = useState<TxRow | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const queryString = useMemo(() => {
    const p = new URLSearchParams({
      page: String(page),
      limit: "25",
      type: typeFilter,
      sortBy,
      sortDir,
    });
    if (debouncedSearch) p.set("search", debouncedSearch);
    if (accountId) p.set("accountId", accountId);
    if (categoryId) p.set("categoryId", categoryId);
    if (startDate) p.set("startDate", startDate);
    if (endDate) p.set("endDate", endDate);
    return p.toString();
  }, [page, typeFilter, sortBy, sortDir, debouncedSearch, accountId, categoryId, startDate, endDate]);

  const txQuery = useQuery({
    queryKey: ["transactions", userId, queryString],
    queryFn: () =>
      apiFetch<{
        transactions: TxRow[];
        pagination: { page: number; limit: number; total: number; totalPages: number };
      }>(`/api/transactions?${queryString}`, {
        offlineCacheKey: { userId, name: "transactions_recent" },
      }),
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts", userId],
    queryFn: () => apiFetch<{ accounts: Array<{ id: string; name: string }> }>("/api/accounts"),
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", userId],
    queryFn: () =>
      apiFetch<{ categories: Array<{ id: string; name: string; type: string }> }>("/api/categories"),
  });

  useEffect(() => {
    setReceiptUrl(null);
    if (selectedTx?.receiptId) {
      apiFetch<{ signedUrl: string }>(`/api/receipts/${selectedTx.receiptId}/signed-url`)
        .then((res) => setReceiptUrl(res.signedUrl))
        .catch(() => {});
    }
  }, [selectedTx?.id]);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/transactions/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setConfirmDeleteId(null);
      setSelectedTx(null);
      await queryClient.invalidateQueries();
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (tx: TxRow) =>
      apiFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify({
          accountId: tx.accountId,
          categoryId: tx.categoryId,
          type: tx.type,
          amountMinor: tx.amountMinor,
          merchant: tx.merchant,
          description: tx.description ? `${tx.description} (Copy)` : "Duplicate",
          transactionDate: new Date().toISOString(),
          paymentMethod: tx.paymentMethod,
          notes: tx.notes,
          tags: tx.tags,
        }),
      }),
    onSuccess: async () => {
      setSelectedTx(null);
      await queryClient.invalidateQueries();
    },
  });

  const grouped = useMemo(() => {
    const rows = txQuery.data?.transactions || [];
    const today = getZonedTodayIso();
    const yestDate = new Date();
    yestDate.setDate(yestDate.getDate() - 1);
    const yesterday = yestDate.toISOString().slice(0, 10);

    const groups = new Map<string, TxRow[]>();
    for (const r of rows) {
      const day = r.transactionDate.slice(0, 10);
      const label =
        day === today ? "Today" : day === yesterday ? "Yesterday" : formatDisplayDate(day);
      const arr = groups.get(label) || [];
      arr.push(r);
      groups.set(label, arr);
    }
    return [...groups.entries()];
  }, [txQuery.data]);

  return (
    <div className="space-y-4">
      {/* Header matching Screen 7 */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="touch-target flex items-center justify-center -ml-2 text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold">Transactions</h1>
        <div className="w-9" />
      </div>

      {/* Search + Filter Square Icon */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)]" />
          <Input
            placeholder="Search transactions..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-10 pr-9 bg-[#13172C]"
          />
          {searchInput && (
            <button
              onClick={() => setSearchInput("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-secondary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          onClick={() => setShowFilters((v) => !v)}
          aria-label="Toggle filters"
          className={cn(
            "touch-target flex h-[46px] w-[46px] items-center justify-center rounded-2xl border transition",
            showFilters
              ? "border-[#7C3AED] bg-[#7C3AED]/20 text-white"
              : "border-[var(--border-subtle)] bg-[#13172C] text-[var(--text-secondary)]"
          )}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>
      </div>

      {/* 4 Pill Filters: All | Income | Expense | Transfer */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { key: "all", label: "All" },
          { key: "income", label: "Income" },
          { key: "expense", label: "Expense" },
          { key: "transfer", label: "Transfer" },
        ].map((pill) => (
          <button
            key={pill.key}
            onClick={() => {
              setTypeFilter(pill.key);
              setPage(1);
            }}
            className={cn(
              "min-h-[36px] rounded-full text-xs font-semibold transition",
              typeFilter === pill.key
                ? "finvy-gradient text-white"
                : "bg-[#13172C] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
            )}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {showFilters && (
        <Card className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField
            value={accountId}
            onChange={(e) => {
              setAccountId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Accounts</option>
            {accountsQuery.data?.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {categoriesQuery.data?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.type})
              </option>
            ))}
          </SelectField>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          <SelectField
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(":") as ["date" | "amount", "desc" | "asc"];
              setSortBy(sb);
              setSortDir(sd);
            }}
          >
            <option value="date:desc">Newest First</option>
            <option value="date:asc">Oldest First</option>
            <option value="amount:desc">Highest Amount</option>
            <option value="amount:asc">Lowest Amount</option>
          </SelectField>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setAccountId("");
              setCategoryId("");
              setStartDate("");
              setEndDate("");
              setSortBy("date");
              setSortDir("desc");
            }}
          >
            Reset Filters
          </Button>
        </Card>
      )}

      {txQuery.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-white/5 animate-pulse" />
          ))}
        </div>
      ) : grouped.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No matching transactions"
          description="Try clearing your filters or record a new transaction."
        />
      ) : (
        <div className="space-y-4">
          {grouped.map(([label, items]) => (
            <div key={label} className="space-y-1.5">
              <h2 className="text-xs font-semibold text-[var(--text-secondary)] px-1">{label}</h2>
              <div className="divide-y divide-[var(--border-subtle)] rounded-2xl bg-[#0F1326]/70 border border-[var(--border-subtle)] overflow-hidden">
                {items.map((tx) => (
                  <div
                    key={tx.id}
                    onClick={() => setSelectedTx(tx)}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer hover:bg-white/[0.03] transition"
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
                          {tx.categoryName || tx.type.replace("_", " ")}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "text-sm font-bold tabular-nums shrink-0",
                        tx.type === "income"
                          ? "text-[#21C77A]"
                          : tx.type === "expense"
                          ? "text-white"
                          : "text-[#38BDF8]"
                      )}
                    >
                      {tx.type === "income"
                        ? `+ ${formatCurrency(tx.amountMinor)}`
                        : tx.type === "expense"
                        ? `- ${formatCurrency(tx.amountMinor)}`
                        : formatCurrency(tx.amountMinor)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {txQuery.data && txQuery.data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-[var(--text-secondary)]">
                Page {page} of {txQuery.data.pagination.totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= txQuery.data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      <ModalSheet
        open={Boolean(selectedTx)}
        onOpenChange={(open) => !open && setSelectedTx(null)}
        title={selectedTx?.merchant || selectedTx?.description || "Transaction Details"}
        description={selectedTx ? formatDisplayDateTime(selectedTx.transactionDate) : undefined}
      >
        {selectedTx && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--bg-card)] p-4 text-center">
              <Badge
                tone={
                  selectedTx.type === "income"
                    ? "income"
                    : selectedTx.type === "expense"
                    ? "expense"
                    : "blue"
                }
              >
                {selectedTx.type.replace("_", " ").toUpperCase()}
              </Badge>
              <p className="mt-2 text-3xl font-extrabold tabular-nums">
                {formatCurrency(selectedTx.amountMinor)}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {selectedTx.accountName} • {selectedTx.categoryName || "Uncategorized"}
              </p>
            </div>

            {selectedTx.notes && (
              <div className="rounded-2xl border border-[var(--border-subtle)] p-3 text-sm">
                <p className="text-xs text-[var(--text-secondary)] mb-1">Notes</p>
                <p>{selectedTx.notes}</p>
              </div>
            )}

            {receiptUrl && (
              <a
                href={receiptUrl}
                target="_blank"
                rel="noreferrer"
                className="block overflow-hidden rounded-2xl border border-[var(--border-subtle)]"
              >
                <img src={receiptUrl} alt="Receipt" className="max-h-48 w-full object-cover" />
              </a>
            )}

            {selectedTx.type !== "transfer_in" &&
              selectedTx.type !== "transfer_out" &&
              selectedTx.type !== "card_payment" && (
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      navigate(
                        `/add/${selectedTx.type === "income" ? "income" : "expense"}?edit=${selectedTx.id}`
                      )
                    }
                  >
                    <Edit3 className="h-4 w-4" /> Edit
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={duplicateMutation.isPending}
                    onClick={() => duplicateMutation.mutate(selectedTx)}
                  >
                    <Copy className="h-4 w-4" /> Duplicate
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setConfirmDeleteId(selectedTx.id)}
                  >
                    <Trash2 className="h-4 w-4" /> Delete
                  </Button>
                </div>
              )}
          </div>
        )}
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        onOpenChange={(open) => !open && setConfirmDeleteId(null)}
        title="Delete Transaction?"
        description="This permanently removes the transaction and reverses its balance impact."
        confirmLabel={deleteMutation.isPending ? "Deleting..." : "Delete"}
        onConfirm={() => confirmDeleteId && deleteMutation.mutate(confirmDeleteId)}
      />
    </div>
  );
}
