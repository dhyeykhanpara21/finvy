# FINVY — Your Money. Your Control.

A premium, high-performance **iOS-first Progressive Web App (PWA)** personal finance application built with **React + Vite + TypeScript + Tailwind CSS**, **Hono REST API**, **Better Auth**, **Turso (libSQL) + Drizzle ORM**, and **Cloudflare R2** private object storage.

---

## Architecture Overview

- **Frontend (`src/`)**: React 19, Vite 6, Tailwind CSS v4, Radix UI primitives, TanStack Query, React Router v7 (lazy-loaded route code splitting), Recharts (lazy-loaded), jsPDF + AutoTable.
- **Backend (`server/` & `api/index.ts`)**: Hono REST API running on Node.js locally (`server/dev.ts`) and Vercel Serverless Functions (`api/index.ts`).
- **Database (`server/db/`)**: Turso (`@libsql/client`) + Drizzle ORM (`drizzle-orm/libsql`) + Drizzle Kit migrations (`drizzle/`).
- **Authentication (`server/auth.ts`)**: Better Auth with Drizzle SQLite/libSQL adapter supporting Email/Password, Google OAuth, Password Reset, Email Verification, Multi-Session Revocation, and Account Deletion.
- **Storage (`server/services/storage.ts`)**: Cloudflare R2 S3-compatible private bucket with signed URLs (`@aws-sdk/s3-request-presigner`), with an automatic local HMAC-signed private disk fallback (`./storage/uploads`) when `R2_*` credentials are unset.
- **OCR (`server/services/ocr.ts`)**: Pluggable receipt OCR supporting built-in `tesseract.js` + Indian receipt parser (`merchant`, `amount`, `date`, `lineItems`, `suggestedCategory`) or optional Gemini Vision API (`OCR_PROVIDER=gemini`).

---

## Financial & Security Guarantees

- **Integer Minor Units**: All monetary amounts are stored and calculated in integer minor units (`1 INR = 100 paise`) to prevent floating-point drift.
- **Strict Tenant Isolation**: Turso/libSQL has no native RLS; therefore, every private API route derives `userId` exclusively from the verified Better Auth session and scopes all reads, updates, deletes, and foreign ID checks (`accountId`, `categoryId`, `loanId`, `receiptId`) to `userId`.
- **Atomic Transfers & Ledger Reconciliation**: Transfers execute inside a DB transaction creating linked `transfer_out` + `transfer_in` / `card_payment` entries, excluded from income and expense totals.
- **Reducing-Balance EMIs**: Loan schedules compute `EMI = P * r * (1+r)^n / ((1+r)^n - 1)` and require a confirmed payment transaction before marking any installment paid.
- **Idempotency & Conflict Detection**: Transactions and transfers support `idempotencyKey` deduplication; offline edits send `baseUpdatedAt` and receive `409 Conflict` if newer server data exists.

---

## iOS PWA Capabilities & Limitations

FINVY is optimized for iPhone Safari (`viewport-fit=cover`, `apple-mobile-web-app-capable`, `black-translucent` status bar, `env(safe-area-inset-*)` padding, 44px+ touch targets, numeric `inputMode="decimal"` keyboards, custom icons & splash screens).

### Supported on iOS Safari / Home Screen PWAs
1. **Installable Home Screen App**: Tap **Share → Add to Home Screen** in iOS Safari for standalone fullscreen mode with Dynamic Island & home indicator safe areas.
2. **Offline Read-Only Snapshots & Draft Queue**: Cached dashboard/account/transaction views and queued offline drafts are stored per-user in IndexedDB (`src/lib/offlineDb.ts`) and cleared on sign out. Cached balances are explicitly labeled as snapshots and never treated as authoritative server balances.
3. **Web Push Notifications (iOS 16.4+)**: Supported when FINVY is installed to the Home Screen and `VITE_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` are configured.

### Platform Limitations on iOS
- **No Background Sync API**: iOS Safari/WebKit does not support the Background Sync API (`SyncManager`). Pending offline drafts in IndexedDB automatically synchronize when the user brings FINVY back to the foreground with connectivity, or taps **Sync Now**.
- **Web Push Requirement**: iOS requires the app to be added to the Home Screen before `Notification.requestPermission()` is available.

---

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   By default, `TURSO_DATABASE_URL=file:./local.db` works locally with zero external credentials.

3. **Run database migrations**:
   ```bash
   npm run db:migrate
   ```

4. *(Optional, development only)* **Seed demo data**:
   ```bash
   npm run db:seed
   ```
   Demo login: `demo@finvy.app` / `FinvyDemoUser@2026`

5. **Start frontend + backend dev servers**:
   ```bash
   npm run dev
   ```
   - Web app: `http://localhost:5173`
   - Hono API: `http://localhost:8787`

---

## Testing & Verification

```bash
# Run unit tests + API integration & cross-user tenant isolation tests
npm test

# Type-check and build production bundle
npm run build
```

---

## Database Migrations & Production Deployment (Vercel + Turso + Cloudflare R2)

1. **Provision Turso Database**:
   ```bash
   turso db create finvy-prod
   turso db show finvy-prod --url
   turso db tokens create finvy-prod
   ```
   Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in your deployment environment and run:
   ```bash
   npm run db:migrate
   ```

2. **Provision Cloudflare R2 Bucket**:
   Create a private bucket (e.g., `finvy-receipts`) and API token, then set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and `STORAGE_SIGNING_SECRET`.

3. **Deploy to Vercel**:
   `vercel.json` routes `/api/*` to `api/index.ts` (Hono Vercel Node runtime) and serves the Vite SPA from `dist/`.
   Configure all production environment variables from `.env.example` (including a strong `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and optional `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, and VAPID keys).
