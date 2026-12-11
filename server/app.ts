import { Hono } from "hono";
import { cors } from "hono/cors";
import { db as defaultDb, type AppDb } from "./db";
import { auth as defaultAuth, type AppAuth } from "./auth";
import type { AppVariables } from "./middleware/auth";
import { rateLimit } from "./middleware/rateLimit";
import { profileRoutes } from "./routes/profile";
import { accountRoutes } from "./routes/accounts";
import { categoryRoutes } from "./routes/categories";
import { transactionRoutes } from "./routes/transactions";
import { transferRoutes } from "./routes/transfers";
import { loanRoutes, emiRoutes } from "./routes/loans";
import { budgetRoutes } from "./routes/budgets";
import { savingsRoutes } from "./routes/savings";
import { recurringRoutes } from "./routes/recurring";
import { receiptRoutes, signedFileRoutes } from "./routes/receipts";
import { reportRoutes } from "./routes/reports";
import { notificationRoutes } from "./routes/notifications";
import { dashboardRoutes } from "./routes/dashboard";
import { calendarRoutes } from "./routes/calendar";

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

  app.get("/api/health", (c) => {
    return c.json({
      status: "ok",
      service: "finvy-api",
      tursoConfigured: Boolean(process.env.TURSO_DATABASE_URL),
      googleOAuthEnabled: Boolean(
        process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ),
      vapidPublicKey: process.env.VITE_VAPID_PUBLIC_KEY || null,
      timestamp: new Date().toISOString(),
    });
  });

  // Better Auth routes
  app.on(["POST", "GET"], "/api/auth/*", (c) => {
    return authInstance.handler(c.req.raw);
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
