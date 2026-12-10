import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Camera, CheckCircle2, FileText, Loader2, Upload } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatCurrency, toMinorUnits } from "@shared/money";
import { Button, Card, Input, SelectField } from "@/components/ui/primitives";

interface ScanResult {
  receipt: {
    id: string;
    signedUrl: string;
    mimeType: string;
    extractedData: {
      merchant: string;
      amountMinor: number | null;
      date: string | null;
      suggestedCategory: string;
      lineItems: Array<{ description: string; amountMinor: number | null }>;
      provider: string;
      confidence: number;
    } | null;
  };
}

export default function ScanReceiptPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult["receipt"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Editable review form state
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [notes, setNotes] = useState("");

  const accountsQuery = useQuery({
    queryKey: ["accounts", userId],
    queryFn: () =>
      apiFetch<{ accounts: Array<{ id: string; name: string }> }>("/api/accounts"),
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", userId, "expense"],
    queryFn: () =>
      apiFetch<{ categories: Array<{ id: string; name: string }> }>(
        "/api/categories?type=expense"
      ),
  });

  useEffect(() => {
    if (!accountId && accountsQuery.data?.accounts[0]) {
      setAccountId(accountsQuery.data.accounts[0].id);
    }
  }, [accountsQuery.data, accountId]);

  const handleFile = async (file: File) => {
    setError(null);
    setScanning(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/receipts/scan", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Receipt scan failed");
      }
      const data = (await res.json()) as ScanResult;
      setScanResult(data.receipt);

      const ext = data.receipt.extractedData;
      if (ext) {
        setMerchant(ext.merchant || "");
        setAmount(ext.amountMinor ? String(ext.amountMinor / 100) : "");
        if (ext.date) setDate(ext.date);
        const matchCat = categoriesQuery.data?.categories.find(
          (c) => c.name.toLowerCase() === ext.suggestedCategory.toLowerCase()
        );
        if (matchCat) setCategoryId(matchCat.id);
        else if (categoriesQuery.data?.categories[0]) {
          setCategoryId(categoriesQuery.data.categories[0].id);
        }
        if (ext.lineItems.length > 0) {
          setNotes(
            ext.lineItems
              .map(
                (i) =>
                  `${i.description}${
                    i.amountMinor ? ` (${formatCurrency(i.amountMinor)})` : ""
                  }`
              )
              .join(", ")
          );
        }
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setScanning(false);
    }
  };

  const saveExpenseMutation = useMutation({
    mutationFn: async () => {
      if (!scanResult) return;
      const amountMinor = toMinorUnits(amount);
      return apiFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify({
          accountId,
          categoryId: categoryId || null,
          type: "expense",
          amountMinor,
          merchant: merchant.trim(),
          description: `Receipt: ${merchant.trim() || "Expense"}`,
          transactionDate: new Date(`${date}T12:00:00`).toISOString(),
          paymentMethod: "upi",
          notes: notes.trim(),
          receiptId: scanResult.id,
        }),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      navigate("/activity");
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
        <h1 className="text-lg font-bold">Scan Receipt</h1>
        <div className="w-12" />
      </div>

      {error && (
        <div className="rounded-2xl border border-[#FF5B70]/40 bg-[#FF5B70]/15 p-3.5 text-sm text-[#FF5B70]">
          {error}
        </div>
      )}

      {!scanResult && (
        <Card className="p-6 text-center space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-[#24D5F5]/15 text-[#24D5F5]">
            {scanning ? <Loader2 className="h-8 w-8 animate-spin" /> : <Camera className="h-8 w-8" />}
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold">
              {scanning ? "Extracting Receipt Details..." : "Capture or Upload Receipt"}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Supports iPhone camera capture, JPEG, PNG, WebP, and PDF invoices. Files are stored privately with signed URLs.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="finvy-gradient inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold text-white">
              <Camera className="h-4 w-4" /> Take Photo
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={scanning}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                }}
              />
            </label>
            <label className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-secondary)] px-4 text-sm font-semibold">
              <Upload className="h-4 w-4 text-[#168BFF]" /> Upload Image / PDF
              <input
                type="file"
                accept="image/*,application/pdf"
                disabled={scanning}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                }}
              />
            </label>
          </div>
        </Card>
      )}

      {scanResult && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveExpenseMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="flex items-center gap-2 rounded-2xl border border-[#21C77A]/30 bg-[#21C77A]/10 px-4 py-2.5 text-xs text-[#21C77A]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Receipt scanned ({scanResult.extractedData?.provider || "ocr"}). Review and confirm details below before saving.
            </span>
          </div>

          {scanResult.mimeType === "application/pdf" ? (
            <Card className="flex items-center gap-3 p-3.5 text-sm">
              <FileText className="h-6 w-6 text-[#168BFF]" />
              <a
                href={scanResult.signedUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[#168BFF] underline"
              >
                View Uploaded PDF Receipt
              </a>
            </Card>
          ) : (
            <img
              src={scanResult.signedUrl}
              alt="Scanned receipt"
              className="max-h-56 w-full rounded-2xl object-cover border border-[var(--border-subtle)]"
            />
          )}

          <Card className="space-y-3.5">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Merchant</label>
              <Input
                required
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[var(--text-secondary)]">Amount (₹)</label>
                <Input
                  required
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)]">Date</label>
                <Input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[var(--text-secondary)]">Category</label>
                <SelectField
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  {categoriesQuery.data?.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)]">Account</label>
                <SelectField
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  {accountsQuery.data?.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </SelectField>
              </div>
            </div>

            <div>
              <label className="text-xs text-[var(--text-secondary)]">
                Extracted Line Items / Notes
              </label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </Card>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setScanResult(null)}
              className="flex-1"
            >
              Rescan
            </Button>
            <Button
              type="submit"
              disabled={saveExpenseMutation.isPending}
              className="flex-1"
              size="lg"
            >
              {saveExpenseMutation.isPending ? "Saving..." : "Save Expense"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
