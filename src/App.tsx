import React, { Suspense, lazy, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/authClient";
import { apiFetch } from "@/lib/api";
import { registerServiceWorker } from "@/lib/pwa";
import { AppShell } from "@/components/AppShell";

const AuthPage = lazy(() => import("@/pages/AuthPage"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const ActivityPage = lazy(() => import("@/pages/ActivityPage"));
const AccountsPage = lazy(() => import("@/pages/AccountsPage"));
const AddTransactionPage = lazy(() => import("@/pages/AddTransactionPage"));
const TransferPage = lazy(() => import("@/pages/TransferPage"));
const ScanReceiptPage = lazy(() => import("@/pages/ScanReceiptPage"));
const LoansPage = lazy(() => import("@/pages/LoansPage"));
const BudgetsPage = lazy(() => import("@/pages/BudgetsPage"));
const SavingsPage = lazy(() => import("@/pages/SavingsPage"));
const ReportsPage = lazy(() => import("@/pages/ReportsPage"));
const CalendarPage = lazy(() => import("@/pages/CalendarPage"));
const RecurringPage = lazy(() => import("@/pages/RecurringPage"));
const NotificationsPage = lazy(() => import("@/pages/NotificationsPage"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage"));
const SyncQueuePage = lazy(() => import("@/pages/SyncQueuePage"));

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
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthenticatedRoutes swUpdateReg={swUpdateReg} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
