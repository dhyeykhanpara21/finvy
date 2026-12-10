import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Home,
  Landmark,
  MoreHorizontal,
  Vault,
  Plus,
  RefreshCw,
  Repeat,
  Target,
  TrendingDown,
  TrendingUp,
  User,
  WifiOff,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "./BrandLogo";
import { getPendingOperations } from "@/lib/offlineDb";
import { runSyncQueue } from "@/lib/syncEngine";
import { useQueryClient } from "@tanstack/react-query";
import { applyServiceWorkerUpdate, detectPwaCapabilities } from "@/lib/pwa";
import { Button } from "./ui/primitives";

interface AppShellProps {
  userId: string;
  unreadNotifications: number;
  swUpdateReg: ServiceWorkerRegistration | null;
}

export function AppShell({ userId, unreadNotifications, swUpdateReg }: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [iosTipDismissed, setIosTipDismissed] = useState(
    () => localStorage.getItem("finvy_ios_tip_dismissed") === "1"
  );

  const pwa = detectPwaCapabilities();

  const refreshQueueCount = async () => {
    const ops = await getPendingOperations(userId);
    setPendingCount(ops.filter((o) => o.status !== "conflict").length);
    setConflictCount(ops.filter((o) => o.status === "conflict").length);
  };

  const handleSync = async () => {
    if (!navigator.onLine || syncing) return;
    setSyncing(true);
    try {
      const res = await runSyncQueue(userId);
      if (res.synced > 0) {
        await queryClient.invalidateQueries();
      }
      await refreshQueueCount();
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    void refreshQueueCount();
    const onOnline = () => {
      setIsOnline(true);
      void handleSync();
    };
    const onOffline = () => setIsOnline(false);
    const onQueueChange = () => void refreshQueueCount();

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("finvy:sync-queue-changed", onQueueChange);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("finvy:sync-queue-changed", onQueueChange);
    };
  }, [userId]);

  useEffect(() => {
    setFabOpen(false);
    setMoreOpen(false);
  }, [location.pathname]);

  const desktopLinks = [
    { to: "/", label: "Home", icon: Home },
    { to: "/activity", label: "Transactions", icon: ArrowLeftRight },
    { to: "/accounts", label: "Accounts", icon: CreditCard },
    { to: "/reports", label: "Reports", icon: BarChart3 },
    { to: "/loans", label: "EMI & Loans", icon: Landmark },
    { to: "/budgets", label: "Budgets", icon: Target },
    { to: "/savings", label: "Savings Goals", icon: Vault },
    { to: "/calendar", label: "Calendar", icon: Calendar },
    { to: "/recurring", label: "Recurring", icon: Repeat },
    { to: "/notifications", label: "Notifications", icon: Bell },
    { to: "/profile", label: "Profile", icon: User },
  ];

  const moreLinks = [
    { to: "/accounts", label: "Accounts", subtitle: "Banks, Cash, Wallets & Cards", icon: CreditCard, color: "text-[#38BDF8] bg-[#38BDF8]/15" },
    { to: "/loans", label: "EMI & Loans", subtitle: "Schedules, Principal & Prepay", icon: Landmark, color: "text-[#A855F7] bg-[#A855F7]/15" },
    { to: "/budgets", label: "Budgets", subtitle: "Monthly & Category Limits", icon: Target, color: "text-[#21C77A] bg-[#21C77A]/15" },
    { to: "/savings", label: "Savings Goals", subtitle: "Emergency Fund & Targets", icon: Vault, color: "text-[#F59E0B] bg-[#F59E0B]/15" },
    { to: "/calendar", label: "Calendar", subtitle: "Due Dates & Renewals", icon: Calendar, color: "text-[#3B82F6] bg-[#3B82F6]/15" },
    { to: "/recurring", label: "Recurring", subtitle: "Bills, Salary & Subscriptions", icon: Repeat, color: "text-pink-400 bg-pink-500/15" },
    { to: "/notifications", label: "Alerts", subtitle: unreadNotifications > 0 ? `${unreadNotifications} unread` : "All caught up", icon: Bell, color: "text-[#FF5B70] bg-[#FF5B70]/15" },
    { to: "/profile", label: "Profile", subtitle: "Theme, Security & Export", icon: User, color: "text-slate-300 bg-white/10" },
  ];

  const quickActions = [
    {
      label: "Add Expense",
      icon: TrendingDown,
      color: "bg-[#FF5B70]/20 text-[#FF5B70]",
      to: "/add/expense",
    },
    {
      label: "Add Income",
      icon: TrendingUp,
      color: "bg-[#21C77A]/20 text-[#21C77A]",
      to: "/add/income",
    },
    {
      label: "Transfer",
      icon: ArrowLeftRight,
      color: "bg-[#3B82F6]/20 text-[#3B82F6]",
      to: "/transfer",
    },
    {
      label: "Scan Receipt",
      icon: Camera,
      color: "bg-[#A855F7]/20 text-[#C084FC]",
      to: "/scan-receipt",
    },
    {
      label: "Add EMI",
      icon: Landmark,
      color: "bg-amber-500/20 text-amber-400",
      to: "/loans?add=1",
    },
  ];

  const isMoreActive = [
    "/accounts",
    "/loans",
    "/budgets",
    "/savings",
    "/calendar",
    "/recurring",
    "/notifications",
    "/profile",
    "/sync-queue",
  ].some((p) => location.pathname.startsWith(p));

  return (
    <div className="min-h-[100dvh] text-[var(--text-primary)] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          "hidden md:flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-secondary)] transition-all duration-200 sticky top-0 h-[100dvh] no-print",
          sidebarCollapsed ? "w-20" : "w-64"
        )}
      >
        <div className="flex items-center justify-between p-4 border-b border-[var(--border-subtle)]">
          {!sidebarCollapsed && <BrandLogo size="sm" />}
          <button
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label="Toggle sidebar"
            className="touch-target flex items-center justify-center rounded-xl hover:bg-white/5 text-[var(--text-secondary)]"
          >
            {sidebarCollapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {desktopLinks.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors min-h-[44px]",
                    isActive
                      ? "finvy-gradient text-white"
                      : "text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]"
                  )
                }
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                {!sidebarCollapsed && item.to === "/notifications" && unreadNotifications > 0 && (
                  <span className="ml-auto rounded-full bg-[#FF5B70] px-2 py-0.5 text-[11px] font-bold text-white">
                    {unreadNotifications}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)]">
          <Button className="w-full" size="sm" onClick={() => setFabOpen(true)}>
            <Plus className="h-4 w-4" />
            {!sidebarCollapsed && <span>Quick Action</span>}
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="pt-safe px-4 no-print">
          {swUpdateReg && (
            <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl bg-[#3B82F6]/15 border border-[#3B82F6]/30 px-4 py-2.5 text-xs">
              <span>A new FINVY update is ready.</span>
              <button
                onClick={() => applyServiceWorkerUpdate(swUpdateReg)}
                className="font-semibold text-[#24D5F5] underline"
              >
                Reload
              </button>
            </div>
          )}

          {(!isOnline || pendingCount > 0 || conflictCount > 0) && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-500/12 border border-amber-500/30 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-amber-300">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>
                  {!isOnline
                    ? "Offline mode — showing cached snapshot."
                    : conflictCount > 0
                    ? `${conflictCount} sync conflict(s) require review.`
                    : `${pendingCount} offline change(s) ready to sync.`}
                </span>
              </div>
              {isOnline && (
                <button
                  onClick={() => (conflictCount > 0 ? navigate("/sync-queue") : void handleSync())}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-500/20 px-3 py-1 font-semibold text-amber-200"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
                  {conflictCount > 0 ? "Resolve" : "Sync Now"}
                </button>
              )}
            </div>
          )}

          {pwa.canInstallPrompt && !iosTipDismissed && location.pathname === "/" && (
            <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl finvy-glass px-4 py-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                Add <strong className="text-white">FINVY</strong> to iPhone Home Screen via{" "}
                <strong className="text-[#24D5F5]">Share → Add to Home Screen</strong>.
              </span>
              <button
                aria-label="Dismiss install tip"
                onClick={() => {
                  localStorage.setItem("finvy_ios_tip_dismissed", "1");
                  setIosTipDismissed(true);
                }}
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <main className="flex-1 mx-auto w-full max-w-md md:max-w-4xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-10 pt-3">
          <Outlet />
        </main>
      </div>

      {/* Quick Action + Sheet */}
      {fabOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-4 no-print"
          onClick={() => setFabOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-secondary)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Quick Actions</h3>
                <p className="text-xs text-[var(--text-secondary)]">Choose an action to record</p>
              </div>
              <button
                onClick={() => setFabOpen(false)}
                aria-label="Close quick actions"
                className="touch-target flex items-center justify-center rounded-full bg-white/5 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {quickActions.map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.to}
                    onClick={() => {
                      setFabOpen(false);
                      navigate(qa.to);
                    }}
                    className="flex items-center gap-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-left transition active:scale-[0.98] min-h-[52px]"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-white/90">
                      <Icon className="h-4.5 w-4.5" strokeWidth={1.5} />
                    </div>
                    <span className="font-semibold text-[15px]">{qa.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* More Hub Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-4 no-print"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-secondary)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold">Explore FINVY</h3>
              <button
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="touch-target flex items-center justify-center rounded-full bg-white/5 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {moreLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.to}
                    onClick={() => {
                      setMoreOpen(false);
                      navigate(item.to);
                    }}
                    className="flex flex-col items-start gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 text-left active:scale-[0.98] transition"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1F34] border border-white/[0.06] text-white/90">
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{item.label}</p>
                      <p className="text-[11px] text-[var(--text-secondary)] line-clamp-1">{item.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Screenshot-Exact Mobile Bottom Bar: Home | Trans. | (+) | Reports | More */}
      <div className="fixed inset-x-0 bottom-0 z-40 md:hidden no-print">
        <nav className="rounded-t-[26px] border-t border-white/[0.08] bg-[#141726]/95 backdrop-blur-xl pb-safe px-2 pt-2 shadow-[0_-10px_30px_rgba(0,0,0,0.45)]">
          <div className="grid grid-cols-5 items-center">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center justify-center gap-1 py-1.5 min-h-[48px] text-[11px] font-medium transition-colors",
                  isActive ? "text-[#A78BFA]" : "text-[#8E93AD]"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Home className="h-5 w-5" strokeWidth={isActive ? 2 : 1.5} />
                  <span>Home</span>
                </>
              )}
            </NavLink>

            <NavLink
              to="/activity"
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center justify-center gap-1 py-1.5 min-h-[48px] text-[11px] font-medium transition-colors",
                  isActive ? "text-[#A78BFA]" : "text-[#8E93AD]"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <ArrowLeftRight className="h-5 w-5" strokeWidth={isActive ? 2 : 1.5} />
                  <span>Trans.</span>
                </>
              )}
            </NavLink>

            <div className="flex justify-center">
              <button
                onClick={() => setFabOpen(true)}
                aria-label="Quick Action"
                className="finvy-gradient -mt-6 flex h-12 w-12 items-center justify-center rounded-full text-white ring-4 ring-[#070914] active:scale-95 transition-transform"
              >
                <Plus className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            <NavLink
              to="/reports"
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center justify-center gap-1 py-1.5 min-h-[48px] text-[11px] font-medium transition-colors",
                  isActive ? "text-[#A78BFA]" : "text-[#8E93AD]"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <BarChart3 className="h-5 w-5" strokeWidth={isActive ? 2 : 1.5} />
                  <span>Reports</span>
                </>
              )}
            </NavLink>

            <button
              onClick={() => setMoreOpen(true)}
              className={cn(
                "relative flex flex-col items-center justify-center gap-1 py-1.5 min-h-[48px] text-[11px] font-medium transition-colors",
                isMoreActive ? "text-[#A78BFA]" : "text-[#8E93AD]"
              )}
            >
              <MoreHorizontal className="h-5 w-5" strokeWidth={isMoreActive ? 2 : 1.5} />
              <span>More</span>
              {unreadNotifications > 0 && (
                <span className="absolute right-4 top-1.5 h-2 w-2 rounded-full bg-[#FF5B70]" />
              )}
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
