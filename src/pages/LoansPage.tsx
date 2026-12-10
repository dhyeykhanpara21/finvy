import React, { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, Car, CheckCircle2, ChevronLeft, Home, Landmark, Plus, Zap } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { LOAN_TYPES } from "@shared/constants";
import { calculateReducingBalanceEmi } from "@shared/emi";
import { formatCurrency, toMinorUnits } from "@shared/money";
import { formatDisplayDate } from "@shared/dates";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  ModalSheet,
  SelectField,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

interface InstallmentRow {
  id: string;
  loanId: string;
  installmentNumber: number;
  dueDate: string;
  principalMinor: number;
  interestMinor: number;
  totalAmountMinor: number;
  paidAmountMinor: number;
  status: string;
  effectiveStatus: string;
  paidAt: string | null;
  loanName?: string;
  lender?: string;
  paymentAccountId?: string | null;
}

interface LoanRow {
  id: string;
  name: string;
  lender: string;
  loanType: string;
  principalMinor: number;
  annualInterestRate: number;
  tenureMonths: number;
  emiMinor: number;
  startDate: string;
  nextDueDate: string;
  outstandingPrincipalMinor: number;
  paymentAccountId: string | null;
  status: string;
  remainingInstallments: number;
  paidInstallments: number;
  totalInterestPaidMinor: number;
  totalPrincipalPaidMinor: number;
  overdueCount: number;
  progressPct: number;
  installments: InstallmentRow[];
}

export default function LoansPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"loans" | "emis">("loans");
  const [addOpen, setAddOpen] = useState(() => searchParams.get("add") === "1");
  const [selectedLoan, setSelectedLoan] = useState<LoanRow | null>(null);
  const [payingInst, setPayingInst] = useState<InstallmentRow | null>(null);
  const [prepayLoan, setPrepayLoan] = useState<LoanRow | null>(null);

  const [name, setName] = useState("");
  const [lender, setLender] = useState("");
  const [loanType, setLoanType] = useState<string>(LOAN_TYPES[0]);
  const [principal, setPrincipal] = useState("");
  const [rate, setRate] = useState("8.5");
  const [tenure, setTenure] = useState("24");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentAccountId, setPaymentAccountId] = useState("");
  const [payAcctId, setPayAcctId] = useState("");
  const [prepayAmount, setPrepayAmount] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loansQuery = useQuery({
    queryKey: ["loans", userId],
    queryFn: () =>
      apiFetch<{
        loans: LoanRow[];
        summary: {
          totalOutstandingMinor: number;
          monthlyEmiMinor: number;
          activeCount: number;
        };
      }>("/api/loans"),
  });

  const emisQuery = useQuery({
    queryKey: ["emi-installments", userId],
    queryFn: () => apiFetch<{ installments: InstallmentRow[] }>("/api/emi-installments"),
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts", userId],
    queryFn: () => apiFetch<{ accounts: Array<{ id: string; name: string }> }>("/api/accounts"),
  });

  const previewEmiMinor = useMemo(() => {
    try {
      const p = toMinorUnits(principal || "0");
      const r = Number(rate || 0);
      const t = Number(tenure || 0);
      if (p > 0 && t > 0) return calculateReducingBalanceEmi(p, r, t);
    } catch {
      // ignore
    }
    return 0;
  }, [principal, rate, tenure]);

  const createLoanMutation = useMutation({
    mutationFn: async () => {
      setError(null);
      const principalMinor = toMinorUnits(principal);
      return apiFetch("/api/loans", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          lender: lender.trim(),
          loanType,
          principalMinor,
          annualInterestRate: Number(rate),
          tenureMonths: Number(tenure),
          startDate,
          dueDate,
          paymentAccountId: paymentAccountId || null,
        }),
      });
    },
    onSuccess: async () => {
      setAddOpen(false);
      setName("");
      setLender("");
      setPrincipal("");
      await queryClient.invalidateQueries();
    },
    onError: (err) => setError((err as Error).message),
  });

  const payEmiMutation = useMutation({
    mutationFn: async () => {
      if (!payingInst) return;
      const acct = payAcctId || accountsQuery.data?.accounts[0]?.id;
      if (!acct) throw new Error("Select a payment account");
      return apiFetch(`/api/emi-installments/${payingInst.id}/pay`, {
        method: "POST",
        body: JSON.stringify({
          accountId: acct,
          idempotencyKey: `emi-${payingInst.id}`,
        }),
      });
    },
    onSuccess: async () => {
      setPayingInst(null);
      setSelectedLoan(null);
      await queryClient.invalidateQueries();
    },
    onError: (err) => setError((err as Error).message),
  });

  const prepayMutation = useMutation({
    mutationFn: async () => {
      if (!prepayLoan) return;
      const acct = payAcctId || accountsQuery.data?.accounts[0]?.id;
      if (!acct) throw new Error("Select a payment account");
      const amountMinor = toMinorUnits(prepayAmount);
      return apiFetch(`/api/loans/${prepayLoan.id}/prepay`, {
        method: "POST",
        body: JSON.stringify({ accountId: acct, amountMinor }),
      });
    },
    onSuccess: async () => {
      setPrepayLoan(null);
      setSelectedLoan(null);
      setPrepayAmount("");
      await queryClient.invalidateQueries();
    },
    onError: (err) => setError((err as Error).message),
  });

  const summary = loansQuery.data?.summary;

  return (
    <div className="space-y-4">
      {/* Header matching Screen 10: < EMI & Loans */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="touch-target flex items-center justify-center -ml-2 text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold">EMI & Loans</h1>
        <div className="w-9" />
      </div>

      {/* Hero Card matching Screen 10 */}
      <div className="finvy-hero-card rounded-2xl p-5 text-white space-y-4">
        <div>
          <p className="text-xs text-[#C4C9E2]">Total Outstanding</p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums">
            {formatCurrency(summary?.totalOutstandingMinor ?? 0)}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/10 text-xs">
          <div>
            <p className="text-[#C4C9E2]">Monthly EMI</p>
            <p className="mt-0.5 text-base font-bold tabular-nums">
              {formatCurrency(summary?.monthlyEmiMinor ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[#C4C9E2]">Active Loans</p>
            <p className="mt-0.5 text-base font-bold tabular-nums">{summary?.activeCount ?? 0}</p>
          </div>
        </div>
      </div>

      {/* Loans / EMIs Pill Bar */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#13172C] p-1 border border-[var(--border-subtle)]">
        <button
          onClick={() => setTab("loans")}
          className={cn(
            "min-h-[40px] rounded-xl text-sm font-semibold transition",
            tab === "loans" ? "finvy-gradient text-white" : "text-[var(--text-secondary)]"
          )}
        >
          Loans
        </button>
        <button
          onClick={() => setTab("emis")}
          className={cn(
            "min-h-[40px] rounded-xl text-sm font-semibold transition",
            tab === "emis" ? "finvy-gradient text-white" : "text-[var(--text-secondary)]"
          )}
        >
          EMIs
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-[#FF5B70]/40 bg-[#FF5B70]/15 p-3 text-xs text-[#FF5B70]">
          {error}
        </div>
      )}

      {tab === "loans" ? (
        (loansQuery.data?.loans.length || 0) === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No loans tracked"
            description="Add a Home, Car, Personal, or Education loan to track reducing-balance EMIs."
          />
        ) : (
          <div className="space-y-3">
            {loansQuery.data?.loans.map((loan) => {
              const Icon = loan.loanType.toLowerCase().includes("car") ? Car : Home;
              return (
                <Card
                  key={loan.id}
                  onClick={() => setSelectedLoan(loan)}
                  className="p-4 space-y-3 cursor-pointer hover:border-[var(--border-strong)] transition"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-white/90">
                        <Icon className="h-4.5 w-4.5" strokeWidth={1.5} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate font-bold text-sm">{loan.name}</h3>
                          {loan.overdueCount > 0 && (
                            <Badge tone="expense">{loan.overdueCount} overdue</Badge>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-[var(--text-secondary)]">
                          EMI: {formatCurrency(loan.emiMinor)} • {loan.remainingInstallments} months left
                        </p>
                      </div>
                    </div>
                    <p className="text-sm font-bold tabular-nums shrink-0">
                      {formatCurrency(loan.outstandingPrincipalMinor)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full finvy-gradient"
                        style={{ width: `${Math.max(4, loan.progressPct)}%` }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                      {loan.progressPct}%
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-2.5">
          {emisQuery.data?.installments.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title="No EMI installments"
              description="Add a loan first to track upcoming EMI due dates."
            />
          ) : (
            emisQuery.data?.installments.map((inst) => (
              <Card key={inst.id} className="flex items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold">
                      {inst.loanName} #{inst.installmentNumber}
                    </p>
                    <Badge
                      tone={
                        inst.effectiveStatus === "paid"
                          ? "income"
                          : inst.effectiveStatus === "overdue"
                          ? "expense"
                          : "warning"
                      }
                    >
                      {inst.effectiveStatus}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Due {formatDisplayDate(inst.dueDate)} • P: {formatCurrency(inst.principalMinor)} + I:{" "}
                    {formatCurrency(inst.interestMinor)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-bold tabular-nums">
                    {formatCurrency(inst.totalAmountMinor)}
                  </span>
                  {inst.status !== "paid" && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setPayAcctId(inst.paymentAccountId || accountsQuery.data?.accounts[0]?.id || "");
                        setPayingInst(inst);
                      }}
                    >
                      Pay
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Bottom CTA matching Screen 10 */}
      <Button size="lg" className="w-full" onClick={() => setAddOpen(true)}>
        <Plus className="h-4 w-4" /> Add Loan / EMI
      </Button>

      <ModalSheet
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add Loan / EMI"
        description="Reducing-balance schedule is generated automatically"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createLoanMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Loan Name</label>
              <Input required placeholder="Home Loan" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Lender</label>
              <Input required placeholder="HDFC Ltd" value={lender} onChange={(e) => setLender(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Loan Type</label>
              <SelectField value={loanType} onChange={(e) => setLoanType(e.target.value)}>
                {LOAN_TYPES.map((lt) => (
                  <option key={lt} value={lt}>
                    {lt}
                  </option>
                ))}
              </SelectField>
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Principal (₹)</label>
              <Input required inputMode="decimal" placeholder="500000" value={principal} onChange={(e) => setPrincipal(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Interest (% p.a.)</label>
              <Input required inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Tenure (Months)</label>
              <Input required inputMode="numeric" value={tenure} onChange={(e) => setTenure(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Start Date</label>
              <Input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">First EMI Due Date</label>
              <Input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)]">Default Payment Account</label>
            <SelectField value={paymentAccountId} onChange={(e) => setPaymentAccountId(e.target.value)}>
              <option value="">Select later</option>
              {accountsQuery.data?.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </SelectField>
          </div>

          {previewEmiMinor > 0 && (
            <div className="rounded-2xl bg-[#168BFF]/15 border border-[#168BFF]/30 p-3 text-center">
              <p className="text-xs text-[var(--text-secondary)]">Estimated Monthly EMI</p>
              <p className="text-xl font-bold text-[#24D5F5] tabular-nums">
                {formatCurrency(previewEmiMinor)}
              </p>
            </div>
          )}

          <Button type="submit" disabled={createLoanMutation.isPending} className="w-full" size="lg">
            {createLoanMutation.isPending ? "Generating Schedule..." : "Create Loan"}
          </Button>
        </form>
      </ModalSheet>

      <ModalSheet
        open={Boolean(selectedLoan)}
        onOpenChange={(open) => !open && setSelectedLoan(null)}
        title={selectedLoan?.name || "Loan Details"}
        description={
          selectedLoan
            ? `${selectedLoan.lender} • Outstanding ${formatCurrency(selectedLoan.outstandingPrincipalMinor)}`
            : undefined
        }
      >
        {selectedLoan && (
          <div className="space-y-4">
            {selectedLoan.status === "active" && (
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => {
                  setPayAcctId(selectedLoan.paymentAccountId || accountsQuery.data?.accounts[0]?.id || "");
                  setPrepayLoan(selectedLoan);
                }}
              >
                <Zap className="h-4 w-4 text-[#24D5F5]" /> Make Early Principal Prepayment
              </Button>
            )}

            <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
              {selectedLoan.installments.map((inst) => (
                <div key={inst.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold">
                      #{inst.installmentNumber} • {formatDisplayDate(inst.dueDate)}
                    </p>
                    <p className="text-[var(--text-secondary)]">
                      P: {formatCurrency(inst.principalMinor)} | I: {formatCurrency(inst.interestMinor)}
                    </p>
                  </div>
                  {inst.status === "paid" ? (
                    <span className="inline-flex items-center gap-1 text-[#21C77A] font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => {
                        setPayAcctId(selectedLoan.paymentAccountId || accountsQuery.data?.accounts[0]?.id || "");
                        setPayingInst(inst);
                      }}
                    >
                      Pay {formatCurrency(inst.totalAmountMinor)}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </ModalSheet>

      <ModalSheet
        open={Boolean(payingInst)}
        onOpenChange={(open) => !open && setPayingInst(null)}
        title="Confirm EMI Payment"
        description="Creates a confirmed transaction and updates loan principal"
      >
        {payingInst && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              payEmiMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="rounded-2xl bg-[var(--bg-card)] p-4 text-center space-y-1">
              <p className="text-xs text-[var(--text-secondary)]">Installment #{payingInst.installmentNumber}</p>
              <p className="text-2xl font-extrabold tabular-nums">
                {formatCurrency(payingInst.totalAmountMinor)}
              </p>
            </div>
            <SelectField required value={payAcctId} onChange={(e) => setPayAcctId(e.target.value)}>
              {accountsQuery.data?.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </SelectField>
            <Button type="submit" disabled={payEmiMutation.isPending} className="w-full" size="lg">
              Confirm & Pay EMI
            </Button>
          </form>
        )}
      </ModalSheet>

      <ModalSheet
        open={Boolean(prepayLoan)}
        onOpenChange={(open) => !open && setPrepayLoan(null)}
        title="Early Loan Prepayment"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            prepayMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            required
            inputMode="decimal"
            placeholder="Prepayment Amount (₹)"
            value={prepayAmount}
            onChange={(e) => setPrepayAmount(e.target.value)}
          />
          <SelectField required value={payAcctId} onChange={(e) => setPayAcctId(e.target.value)}>
            {accountsQuery.data?.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </SelectField>
          <Button type="submit" disabled={prepayMutation.isPending} className="w-full" size="lg">
            Confirm Prepayment
          </Button>
        </form>
      </ModalSheet>
    </div>
  );
}
