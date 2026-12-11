# FINVY — Your Money. Your Control.

A premium, high-performance **iOS-first Progressive Web App (PWA)** personal finance application built with **React + Vite + TypeScript + Tailwind CSS**, **Hono REST API**, **Better Auth**, **Turso (libSQL) + Drizzle ORM**, and **Vercel Blob** private object storage (with local HMAC-signed fallback).

---

## Architecture Overview

- **Frontend (`src/`)**: React 19, Vite 6, Tailwind CSS v4, Radix UI primitives, TanStack Query, React Router v7 (lazy-loaded route code splitting), Recharts (lazy-loaded), jsPDF + AutoTable.
- **Backend (`server/` & `api/index.ts`)**: Hono REST API running on Node.js locally (`server/dev.ts`) and Vercel Serverless Functions (`api/index.ts`).
- **Database (`server/db/`)**: Turso (`@libsql/client`) + Drizzle ORM (`drizzle-orm/libsql`) + Drizzle Kit migrations (`drizzle/`).
- **Authentication (`server/auth.ts`)**: Better Auth with Drizzle SQLite/libSQL adapter supporting Email/Password, Google OAuth, Password Reset, Email Verification, Multi-Session Revocation, and Account Deletion.
- **Storage (`server/services/storage.ts`)**: Vercel Blob (`@vercel/blob`) private object storage served behind tenant-verified HMAC-signed URLs (`/api/files/signed`), with an automatic local private disk fallback (`./storage/uploads`) when `BLOB_READ_WRITE_TOKEN` is unset.
- **OCR (`server/services/ocr.ts`)**: Built-in zero-API-key receipt OCR using `tesseract.js` (cached in `os.tmpdir()` for serverless compatibility) + Indian receipt parser (`merchant`, `amount`, `date`, `lineItems`, `suggestedCategory`) and PDF text extraction.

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

## Environment Variables Guide (Where to Get Every Key)

Copy `.env.example` to `.env` locally, and add the same variables in **Vercel → Project → Settings → Environment Variables** for production.

> **Required vs Optional:** Only `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` are required in production. All keys below are optional in development and unlock specific integrations when provided.

### 1. Google OAuth (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)
Enables **Continue with Google** on the Sign In screen.
1. Open [Google Cloud Console](https://console.cloud.google.com/) → create or select a project.
2. Go to **APIs & Services → OAuth consent screen** → choose **External**, fill in app name (`FINVY`) and support email, and save.
3. Go to **APIs & Services → Credentials → + Create Credentials → OAuth client ID**.
4. Choose **Web application**.
5. Under **Authorized JavaScript origins**, add:
   - `http://localhost:5173` (local dev)
   - `https://your-app.vercel.app` (production)
6. Under **Authorized redirect URIs**, add Better Auth's callback URL:
   - `http://localhost:5173/api/auth/callback/google`
   - `https://your-app.vercel.app/api/auth/callback/google`
7. Click **Create** and copy the **Client ID** (`GOOGLE_CLIENT_ID`) and **Client Secret** (`GOOGLE_CLIENT_SECRET`).

---

### 2. Email Verification & Password Reset (`RESEND_API_KEY`, `EMAIL_FROM`)
Sends real verification and password reset emails (`server/services/email.ts`). If `RESEND_API_KEY` is blank, links are printed to the server console in development.
1. Sign up or log in at [Resend](https://resend.com/).
2. Go to **Domains → Add Domain** and verify DNS records for your sending domain (for quick testing without a custom domain, Resend lets you send to your own verified email using `onboarding@resend.dev`).
3. Go to **API Keys → Create API Key** → choose **Sending access** → copy the key starting with `re_...` into `RESEND_API_KEY`.
4. Set `EMAIL_FROM` to a sender on your verified domain, e.g. `FINVY <no-reply@yourdomain.com>` (or `FINVY <onboarding@resend.dev>` for testing).

---

### 3. Object Storage (`BLOB_READ_WRITE_TOKEN`, `STORAGE_SIGNING_SECRET`)
Stores receipt images/PDFs and profile avatars and serves them exclusively through tenant-verified, HMAC-signed URLs (`/api/files/signed`). No Cloudflare or AWS S3 account is needed:
- **Local Development**: Leave `BLOB_READ_WRITE_TOKEN` blank — files are stored privately under `./storage/uploads` and signed with `STORAGE_SIGNING_SECRET`.
- **Production on Vercel (Recommended)**:
  1. Open your project in the [Vercel Dashboard](https://vercel.com/) → **Storage → Create Database → Blob**.
  2. Choose a store name (e.g., `finvy-uploads`), select **Private** (or Public — FINVY proxies all downloads through `/api/files/signed`), and connect it to your project.
  3. Vercel automatically injects `BLOB_READ_WRITE_TOKEN` into your environment variables (copy it into `.env` if you want to test Vercel Blob locally too).

---

### 4. Web Push Notifications (`VITE_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`)
Enables Web Push subscriptions on supported browsers and installed iOS 16.4+ Home Screen PWAs (`server/routes/notifications.ts` & `src/pages/NotificationsPage.tsx`).
1. Generate a VAPID key pair once in your terminal:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Copy the printed **Public Key** into `VITE_VAPID_PUBLIC_KEY`.
3. Copy the printed **Private Key** into `VAPID_PRIVATE_KEY` (keep this server-only; never prefix it with `VITE_`).
4. Set `VAPID_SUBJECT` to a contact URI such as `mailto:support@yourdomain.com`.

> **Receipt OCR** works out of the box with **zero API keys** using built-in `tesseract.js` + PDF text extraction (`server/services/ocr.ts`).

---

## Database Migrations & Production Deployment (Vercel + Turso + Vercel Blob)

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

2. **Connect Vercel Blob (Optional for Durable File Uploads)**:
   In **Vercel Dashboard → Storage → Blob**, create a Blob store and connect it to your project (`BLOB_READ_WRITE_TOKEN` is added automatically).

3. **Deploy to Vercel**:
   `vercel.json` routes `/api/*` to `api/index.ts` (Hono Vercel Node runtime) and serves the Vite SPA from `dist/`.
   Configure your production environment variables (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `STORAGE_SIGNING_SECRET`, and optional `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, and VAPID keys).
