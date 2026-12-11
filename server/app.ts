import { Hono } from "hono";
import { cors } from "hono/cors";
import { sql } from "drizzle-orm";
import { db as defaultDb, getSafeDbHost, type AppDb } from "./db/index.js";
import { auth as defaultAuth, type AppAuth } from "./auth.js";
import type { AppVariables } from "./middleware/auth.js";
import { rateLimit } from "./middleware/rateLimit.js";
import { profileRoutes } from "./routes/profile.js";
import { accountRoutes } from "./routes/accounts.js";
import { categoryRoutes } from "./routes/categories.js";
import { transactionRoutes } from "./routes/transactions.js";
import { transferRoutes } from "./routes/transfers.js";
import { loanRoutes, emiRoutes } from "./routes/loans.js";
import { budgetRoutes } from "./routes/budgets.js";
import { savingsRoutes } from "./routes/savings.js";
import { recurringRoutes } from "./routes/recurring.js";
import { receiptRoutes, signedFileRoutes } from "./routes/receipts.js";
import { reportRoutes } from "./routes/reports.js";
import { notificationRoutes } from "./routes/notifications.js";
import { dashboardRoutes } from "./routes/dashboard.js";
import { calendarRoutes } from "./routes/calendar.js";

export function createApp(deps?: { db?: AppDb; auth?: AppAuth }) {
  const database = deps?.db ?? defaultDb;
  const authInstance = deps?.auth ?? defaultAuth;

  const app = new Hono<{ Variables: AppVariables }>();

  app.use("*", async (c, next) => {
    c.set("db", database);
    c.set("auth", authInstance);
    await next();
  });

  // Security headers
  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  });

  app.use(
    "/api/*",
    cors({
      origin: (origin) => origin || "*",
      allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
      credentials: true,
    })
  );

  // Stricter rate limit on auth & receipt scanning
  app.use("/api/auth/*", rateLimit({ windowMs: 60_000, max: 60, keyPrefix: "auth" }));
  app.use("/api/receipts/*", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "receipt" }));
  app.use("/api/*", rateLimit({ windowMs: 60_000, max: 300, keyPrefix: "api" }));

  app.get("/api/health", async (c) => {
    let tursoConnected = false;
    let tursoSchemaReady = false;
    let tursoError: string | undefined;
    try {
      const rows = await database.all<{ name: string }>(
        sql`SELECT name FROM sqlite_master WHERE type='table' AND name='user'`
      );
      tursoConnected = true;
      tursoSchemaReady = Array.isArray(rows) && rows.length > 0;
    } catch (err) {
      const parts: string[] = [];
      let cur: unknown = err;
      for (let i = 0; i < 4 && cur; i++) {
        if (cur instanceof Error) {
          const e = cur as Error & { code?: string; status?: number; cause?: unknown };
          const meta = [e.code, e.status ? `status=${e.status}` : ""].filter(Boolean).join(" ");
          parts.push(`${e.name}${meta ? `(${meta})` : ""}: ${e.message}`);
          cur = e.cause;
        } else {
          parts.push(String(cur));
          break;
        }
      }
      tursoError = parts.join(" -> ") || "Database connection check failed";
    }

    const rawToken = process.env.TURSO_AUTH_TOKEN?.trim().replace(/^["']|["']$/g, "") || "";
    let tursoTokenIat: number | null = null;
    if (rawToken.split(".").length === 3) {
      try {
        const payload = JSON.parse(
          Buffer.from(rawToken.split(".")[1], "base64url").toString("utf8")
        ) as { iat?: number };
        if (typeof payload.iat === "number") tursoTokenIat = payload.iat;
      } catch {
        // ignore invalid base64
      }
    }

    let tursoDirectProbe: { status?: number; body?: string; error?: string } | undefined;
    const safeHost = getSafeDbHost();
    if (!tursoConnected && safeHost && safeHost !== "invalid-url") {
      try {
        const probeRes = await fetch(`https://${safeHost}/v2/pipeline`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(rawToken ? { Authorization: `Bearer ${rawToken}` } : {}),
          },
          body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql: "SELECT 1" } }] }),
        });
        const probeBody = (await probeRes.text()).slice(0, 300);
        tursoDirectProbe = { status: probeRes.status, body: probeBody };
      } catch (probeErr) {
        tursoDirectProbe = {
          error: probeErr instanceof Error ? probeErr.message : "Probe failed",
        };
      }
    }

    return c.json({
      status: "ok",
      service: "finvy-api",
      tursoConfigured: Boolean(process.env.TURSO_DATABASE_URL?.trim()),
      tursoTokenPresent: Boolean(rawToken),
      tursoTokenLooksJwt: rawToken.startsWith("eyJ") && rawToken.split(".").length === 3,
      tursoTokenLength: rawToken.length,
      tursoTokenIat,
      tursoConnected,
      tursoSchemaReady,
      tursoHost: safeHost,
      ...(tursoError ? { tursoError } : {}),
      ...(tursoDirectProbe ? { tursoDirectProbe } : {}),
      googleOAuthEnabled: Boolean(
        process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
      ),
      vapidPublicKey: process.env.VITE_VAPID_PUBLIC_KEY?.trim() || null,
      timestamp: new Date().toISOString(),
    });
  });

  // Better Auth routes
  app.on(["POST", "GET"], "/api/auth/*", async (c) => {
    const res = await authInstance.handler(c.req.raw);
    if (res.status >= 500) {
      const bodyText = await res.clone().text().catch(() => "");
      if (!bodyText) {
        console.error(`[auth] Empty ${res.status} response on ${c.req.method} ${c.req.path}`);
        return c.json(
          {
            error:
              "Authentication database error. Verify TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel settings.",
          },
          500
        );
      }
    }
    return res;
  });

  // Domain API routes
  app.route("/api/profile", profileRoutes);
  app.route("/api/accounts", accountRoutes);
  app.route("/api/categories", categoryRoutes);
  app.route("/api/transactions", transactionRoutes);
  app.route("/api/transfers", transferRoutes);
  app.route("/api/loans", loanRoutes);
  app.route("/api/emi-installments", emiRoutes);
  app.route("/api/budgets", budgetRoutes);
  app.route("/api/savings-goals", savingsRoutes);
  app.route("/api/recurring", recurringRoutes);
  app.route("/api/receipts", receiptRoutes);
  app.route("/api/files", signedFileRoutes);
  app.route("/api/reports", reportRoutes);
  app.route("/api/notifications", notificationRoutes);
  app.route("/api/dashboard", dashboardRoutes);
  app.route("/api/calendar", calendarRoutes);

  app.onError((err, c) => {
    const status = (err as { status?: number }).status || 500;
    const serverRecord = (err as { serverRecord?: unknown }).serverRecord;
    if (status >= 500) {
      console.error("[api] unexpected error:", err.message);
    }
    return c.json(
      {
        error: status >= 500 ? "Internal server error" : err.message,
        ...(status === 409 && serverRecord ? { code: "CONFLICT", serverRecord } : {}),
      },
      status as 400 | 401 | 403 | 404 | 409 | 500
    );
  });

  return app;
}

export const app = createApp();
