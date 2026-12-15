import React, { Component, Suspense, lazy, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/authClient";
import { apiFetch } from "@/lib/api";
import { registerServiceWorker } from "@/lib/pwa";
import { AppShell } from "@/components/AppShell";

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    const key = "finvy_chunk_reloaded";
    try {
      const mod = await factory();
      sessionStorage.removeItem(key);
      return mod;
    } catch (err) {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        window.location.reload();
      }
      throw err;
    }
  });
}

const AuthPage = lazyWithRetry(() => import("@/pages/AuthPage"));
const DashboardPage = lazyWithRetry(() => import("@/pages/DashboardPage"));
const ActivityPage = lazyWithRetry(() => import("@/pages/ActivityPage"));
const AccountsPage = lazyWithRetry(() => import("@/pages/AccountsPage"));
const AddTransactionPage = lazyWithRetry(() => import("@/pages/AddTransactionPage"));
const TransferPage = lazyWithRetry(() => import("@/pages/TransferPage"));
const ScanReceiptPage = lazyWithRetry(() => import("@/pages/ScanReceiptPage"));
const LoansPage = lazyWithRetry(() => import("@/pages/LoansPage"));
const BudgetsPage = lazyWithRetry(() => import("@/pages/BudgetsPage"));
const SavingsPage = lazyWithRetry(() => import("@/pages/SavingsPage"));
const ReportsPage = lazyWithRetry(() => import("@/pages/ReportsPage"));
const CalendarPage = lazyWithRetry(() => import("@/pages/CalendarPage"));
const RecurringPage = lazyWithRetry(() => import("@/pages/RecurringPage"));
const NotificationsPage = lazyWithRetry(() => import("@/pages/NotificationsPage"));
const ProfilePage = lazyWithRetry(() => import("@/pages/ProfilePage"));
const SyncQueuePage = lazyWithRetry(() => import("@/pages/SyncQueuePage"));

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[var(--bg-primary)] text-[var(--text-primary)] px-6 text-center gap-4">
          <h1 className="text-xl font-bold">Something went wrong</h1>
          <p className="text-xs text-[var(--text-secondary)] max-w-sm">
            {this.state.error.message || "This screen failed to render. Reload to fetch the latest version."}
          </p>
          <div className="flex gap-3">
            <button
              onClick={() => window.location.reload()}
              className="finvy-gradient rounded-2xl px-5 py-2.5 text-sm font-semibold text-white"
            >
              Reload App
            </button>
            <button
              onClick={() => {
                this.setState({ error: null });
                window.location.href = "/";
              }}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-2.5 text-sm font-semibold"
            >
              Go Home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function FullscreenLoader() {
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[var(--bg-primary)] text-[var(--text-primary)] gap-3">
      <div className="h-10 w-10 rounded-full border-2 border-[#168BFF] border-t-transparent animate-spin" />
      <p className="text-xs text-[var(--text-secondary)]">Loading FINVY...</p>
    </div>
  );
}

function AuthenticatedRoutes({ swUpdateReg }: { swUpdateReg: ServiceWorkerRegistration | null }) {
  const { data: sessionData, isPending, refetch } = useSession();
  const [theme, setTheme] = useState<"dark" | "light">(
    () => (localStorage.getItem("finvy_theme") === "light" ? "light" : "dark")
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("finvy_theme", theme);
  }, [theme]);

  const user = sessionData?.user;

  const notifQuery = useQuery({
    queryKey: ["notifications", user?.id],
    queryFn: () => apiFetch<{ unreadCount: number }>("/api/notifications"),
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  });

  if (isPending) {
    return <FullscreenLoader />;
  }

  if (!user) {
    return (
      <Suspense fallback={<FullscreenLoader />}>
        <Routes>
          <Route path="/auth" element={<AuthPage onAuthSuccess={() => void refetch()} />} />
          <Route path="*" element={<Navigate to="/auth" replace />} />
        </Routes>
      </Suspense>
    );
  }

  const unread = notifQuery.data?.unreadCount ?? 0;

  return (
    <Suspense fallback={<FullscreenLoader />}>
      <Routes>
        <Route
          element={
            <AppShell
              userId={user.id}
              unreadNotifications={unread}
              swUpdateReg={swUpdateReg}
            />
          }
        >
          <Route
            path="/"
            element={
              <DashboardPage
                userId={user.id}
                userName={user.name || "there"}
                unreadNotifications={unread}
              />
            }
          />
          <Route path="/activity" element={<ActivityPage userId={user.id} />} />
          <Route path="/accounts" element={<AccountsPage userId={user.id} />} />
          <Route path="/add/:kind" element={<AddTransactionPage userId={user.id} />} />
          <Route path="/transfer" element={<TransferPage userId={user.id} />} />
          <Route path="/scan-receipt" element={<ScanReceiptPage userId={user.id} />} />
          <Route path="/loans" element={<LoansPage userId={user.id} />} />
          <Route path="/budgets" element={<BudgetsPage userId={user.id} />} />
          <Route path="/savings" element={<SavingsPage userId={user.id} />} />
          <Route path="/reports" element={<ReportsPage userId={user.id} />} />
          <Route path="/calendar" element={<CalendarPage userId={user.id} />} />
          <Route path="/recurring" element={<RecurringPage userId={user.id} />} />
          <Route path="/notifications" element={<NotificationsPage userId={user.id} />} />
          <Route path="/sync-queue" element={<SyncQueuePage userId={user.id} />} />
          <Route
            path="/profile"
            element={
              <ProfilePage
                userId={user.id}
                theme={theme}
                onThemeChange={setTheme}
              />
            }
          />
        </Route>
        <Route path="/auth" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  const [swUpdateReg, setSwUpdateReg] = useState<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    registerServiceWorker((reg) => setSwUpdateReg(reg));
  }, []);

  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthenticatedRoutes swUpdateReg={swUpdateReg} />
        </BrowserRouter>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}
