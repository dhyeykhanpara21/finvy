import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDbClient } from "../../server/db";
import { runMigrations } from "../../server/db/migrate";
import { createAuth } from "../../server/auth";
import { createApp } from "../../server/app";

describe("FINVY API Integration & Cross-User Security", () => {
  let tmpDir: string;
  let app: ReturnType<typeof createApp>;
  let closeDb: () => void;

  let cookieUserA = "";
  let cookieUserB = "";
  let accountAId = "";
  let cardAId = "";
  let txAId = "";
  let loanAId = "";
  let emiAId = "";

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "finvy-test-"));
    const dbFile = path.join(tmpDir, "test.db");
    const { client, db } = createDbClient(`file:${dbFile}`);
    closeDb = () => client.close();
    await runMigrations(db, client);
    const auth = createAuth(db);
    app = createApp({ db, auth });
  });

  afterAll(async () => {
    closeDb();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  });

  async function req(
    method: string,
    urlPath: string,
    options: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {}
  ) {
    const headers: Record<string, string> = { ...(options.headers || {}) };
    if (options.cookie) headers["Cookie"] = options.cookie;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";

    return app.request(`http://localhost:5173${urlPath}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  }

  it("blocks unauthenticated access to private routes", async () => {
    const res = await req("GET", "/api/accounts");
    expect(res.status).toBe(401);
  });

  it("registers two distinct users via Better Auth", async () => {
    const signUpA = await req("POST", "/api/auth/sign-up/email", {
      body: {
        name: "User Alpha",
        email: "alpha@finvy.test",
        password: "AlphaPassword123!",
      },
    });
    expect(signUpA.status).toBe(200);
    const setCookieA = signUpA.headers.get("set-cookie");
    expect(setCookieA).toBeTruthy();
    cookieUserA = setCookieA!.split(";")[0];

    const signUpB = await req("POST", "/api/auth/sign-up/email", {
      headers: { Origin: "http://192.168.1.50:5173" },
      body: {
        name: "User Beta",
        email: "beta@finvy.test",
        password: "BetaPassword123!",
      },
    });
    expect(signUpB.status).toBe(200);
    const setCookieB = signUpB.headers.get("set-cookie");
    expect(setCookieB).toBeTruthy();
    cookieUserB = setCookieB!.split(";")[0];
  });

  it("creates accounts, enforces atomic transfers, and prevents transfer double-counting", async () => {
    const createSavings = await req("POST", "/api/accounts", {
      cookie: cookieUserA,
      body: {
        name: "HDFC Savings",
        type: "savings",
        openingBalanceMinor: 10000000, // ₹1,00,000
      },
    });
    expect(createSavings.status).toBe(201);
    accountAId = (await createSavings.json()).account.id;

    const createCard = await req("POST", "/api/accounts", {
      cookie: cookieUserA,
      body: {
        name: "SBI Credit Card",
        type: "credit_card",
        openingBalanceMinor: -500000, // -₹5,000
      },
    });
    expect(createCard.status).toBe(201);
    cardAId = (await createCard.json()).account.id;

    // Transfer ₹2,000 from Savings to Credit Card (card bill payment)
    const transferRes = await req("POST", "/api/transfers", {
      cookie: cookieUserA,
      body: {
        sourceAccountId: accountAId,
        destinationAccountId: cardAId,
        amountMinor: 200000,
        transferDate: "2026-12-10T10:00:00.000Z",
        isCardPayment: true,
        idempotencyKey: "tr-test-1",
      },
    });
    expect(transferRes.status).toBe(201);

    // Check balances updated atomically
    const acctsRes = await req("GET", "/api/accounts", { cookie: cookieUserA });
    const acctsJson = await acctsRes.json();
    const savings = acctsJson.accounts.find((a: { id: string }) => a.id === accountAId);
    const card = acctsJson.accounts.find((a: { id: string }) => a.id === cardAId);
    expect(savings.currentBalanceMinor).toBe(9800000);
    expect(card.currentBalanceMinor).toBe(-300000);

    // Verify transfer is NOT counted as income or expense in reports
    const reportRes = await req(
      "GET",
      "/api/reports/summary?startDate=2026-12-01&endDate=2026-12-31",
      { cookie: cookieUserA }
    );
    const report = await reportRes.json();
    expect(report.totalIncomeMinor).toBe(0);
    expect(report.totalExpenseMinor).toBe(0);
  });

  it("enforces idempotency keys and detects 409 sync conflicts", async () => {
    const payload = {
      accountId: accountAId,
      type: "expense",
      amountMinor: 50000, // ₹500
      merchant: "Swiggy",
      transactionDate: "2026-12-10T12:00:00.000Z",
      idempotencyKey: "idem-swiggy-1",
    };

    const first = await req("POST", "/api/transactions", {
      cookie: cookieUserA,
      body: payload,
    });
    expect(first.status).toBe(201);
    const firstJson = await first.json();
    txAId = firstJson.transaction.id;

    // Duplicate retry with same idempotencyKey
    const second = await req("POST", "/api/transactions", {
      cookie: cookieUserA,
      body: payload,
    });
    expect(second.status).toBe(200);
    expect((await second.json()).deduplicated).toBe(true);

    // Balance only deducted once (98,00,000 - 50,000 = 97,50,000)
    const reconcileRes = await req("POST", `/api/accounts/${accountAId}/reconcile`, {
      cookie: cookieUserA,
    });
    const recon = await reconcileRes.json();
    expect(recon.reconciled).toBe(true);
    expect(recon.computedBalanceMinor).toBe(9750000);

    // Stale offline update returns 409 Conflict
    const conflictRes = await req("PATCH", `/api/transactions/${txAId}`, {
      cookie: cookieUserA,
      body: {
        amountMinor: 75000,
        baseUpdatedAt: "2020-01-01T00:00:00.000Z",
      },
    });
    expect(conflictRes.status).toBe(409);
  });

  it("generates loan EMI schedule and processes confirmed EMI payment", async () => {
    const loanRes = await req("POST", "/api/loans", {
      cookie: cookieUserA,
      body: {
        name: "Car Loan",
        lender: "ICICI",
        loanType: "Car Loan",
        principalMinor: 12000000, // ₹1,20,000
        annualInterestRate: 10,
        tenureMonths: 12,
        startDate: "2026-12-01",
        dueDate: "2026-12-15",
        paymentAccountId: accountAId,
      },
    });
    expect(loanRes.status).toBe(201);
    loanAId = (await loanRes.json()).loan.id;

    const loansList = await (await req("GET", "/api/loans", { cookie: cookieUserA })).json();
    const carLoan = loansList.loans.find((l: { id: string }) => l.id === loanAId);
    expect(carLoan.installments).toHaveLength(12);
    emiAId = carLoan.installments[0].id;

    const payRes = await req("POST", `/api/emi-installments/${emiAId}/pay`, {
      cookie: cookieUserA,
      body: { accountId: accountAId },
    });
    expect(payRes.status).toBe(200);
    const payJson = await payRes.json();
    expect(payJson.installment.status).toBe("paid");
    expect(payJson.loan.outstandingPrincipalMinor).toBeLessThan(12000000);
  });

  it("prevents User Beta from accessing or modifying User Alpha's records (Tenant Isolation)", async () => {
    // User B cannot list User A's accounts
    const bAccts = await (await req("GET", "/api/accounts", { cookie: cookieUserB })).json();
    expect(bAccts.accounts).toHaveLength(0);

    // User B cannot inspect or delete User A's account
    expect((await req("GET", `/api/accounts/${accountAId}`, { cookie: cookieUserB })).status).toBe(
      404
    );
    expect((await req("DELETE", `/api/accounts/${accountAId}`, { cookie: cookieUserB })).status).toBe(
      404
    );

    // User B cannot create a transaction against User A's account
    const hijackTx = await req("POST", "/api/transactions", {
      cookie: cookieUserB,
      body: {
        accountId: accountAId,
        type: "expense",
        amountMinor: 1000,
        transactionDate: "2026-12-10T12:00:00.000Z",
      },
    });
    expect(hijackTx.status).toBe(404);

    // User B cannot edit or delete User A's transaction
    expect(
      (
        await req("PATCH", `/api/transactions/${txAId}`, {
          cookie: cookieUserB,
          body: { merchant: "Hacked" },
        })
      ).status
    ).toBe(404);
    expect(
      (await req("DELETE", `/api/transactions/${txAId}`, { cookie: cookieUserB })).status
    ).toBe(404);

    // User B cannot pay User A's EMI
    expect(
      (
        await req("POST", `/api/emi-installments/${emiAId}/pay`, {
          cookie: cookieUserB,
          body: { accountId: accountAId },
        })
      ).status
    ).toBe(404);
  });
});
