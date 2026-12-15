import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Calendar,
  Camera,
  ChevronRight,
  Landmark,
  LogOut,
  MailCheck,
  Moon,
  RefreshCw,
  Repeat,
  Shield,
  Sun,
  Target,
  Trash2,
  Vault,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { authClient } from "@/lib/authClient";
import { clearUserOfflineData } from "@/lib/offlineDb";
import { formatDisplayDateTime } from "@shared/dates";
import {
  Badge,
  Button,
  Card,
  Input,
  ModalSheet,
  SelectField,
} from "@/components/ui/primitives";

interface ProfileData {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  avatarSignedUrl: string | null;
  currency: string;
  timezone: string;
  theme: "dark" | "light" | "system";
  emailVerified: boolean;
  notificationPrefs: {
    upcomingEmi: boolean;
    overduePayments: boolean;
    budgetAlerts: boolean;
    recurringReminders: boolean;
    lowBalanceWarnings: boolean;
    lowBalanceThresholdMinor: number;
    pushEnabled: boolean;
  };
}

export default function ProfilePage({
  userId,
  theme,
  onThemeChange,
}: {
  userId: string;
  theme: "dark" | "light";
  onThemeChange: (t: "dark" | "light") => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [avatarBroken, setAvatarBroken] = useState(false);

  // Change password modal
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);

  // Delete account modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const profileQuery = useQuery({
    queryKey: ["profile", userId],
    queryFn: () => apiFetch<{ profile: ProfileData }>("/api/profile"),
  });

  const sessionsQuery = useQuery({
    queryKey: ["sessions", userId],
    queryFn: () =>
      apiFetch<{
        sessions: Array<{
          id: string;
          token: string;
          userAgent?: string | null;
          ipAddress?: string | null;
          createdAt: string;
          isCurrent: boolean;
        }>;
      }>("/api/profile/sessions"),
  });

  useEffect(() => {
    const p = profileQuery.data?.profile;
    if (p) {
      setFullName(p.fullName || "");
      setCurrency(p.currency || "INR");
      setTimezone(p.timezone || "Asia/Kolkata");
      setAvatarBroken(false);
    }
  }, [profileQuery.data]);

  const updateProfileMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      setStatusMsg("Profile settings saved.");
      await queryClient.invalidateQueries();
    },
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (token: string) =>
      apiFetch(`/api/profile/sessions/${encodeURIComponent(token)}`, {
        method: "DELETE",
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sessions", userId] }),
  });

  const handleAvatarUpload = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/profile/avatar", {
      method: "POST",
      credentials: "include",
      body: form,
    });
    if (res.ok) {
      setStatusMsg("Profile picture updated.");
      await queryClient.invalidateQueries({ queryKey: ["profile", userId] });
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    const res = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: false,
    });
    if (res.error) {
      setPwError(res.error.message || "Could not change password");
      return;
    }
    setPwOpen(false);
    setCurrentPassword("");
    setNewPassword("");
    setStatusMsg("Password changed successfully.");
  };

  const handleVerifyEmail = async () => {
    const p = profileQuery.data?.profile;
    if (!p) return;
    await authClient.sendVerificationEmail({
      email: p.email,
      callbackURL: window.location.origin,
    });
    setStatusMsg("Verification link dispatched (check inbox or dev server logs).");
  };

  const handleSignOut = async () => {
    await clearUserOfflineData(userId);
    await authClient.signOut();
    queryClient.clear();
    navigate("/auth");
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText !== "DELETE") return;
    await apiFetch("/api/profile/delete-account", {
      method: "POST",
      body: JSON.stringify({ confirmText: "DELETE" }),
    });
    await clearUserOfflineData(userId);
    await authClient.signOut().catch(() => {});
    queryClient.clear();
    navigate("/auth");
  };

  const p = profileQuery.data?.profile;

  const moduleShortcuts = [
    { to: "/loans", label: "Loans & EMIs", icon: Landmark },
    { to: "/budgets", label: "Budgets", icon: Target },
    { to: "/savings", label: "Savings Goals", icon: Vault },
    { to: "/calendar", label: "Financial Calendar", icon: Calendar },
    { to: "/recurring", label: "Recurring Transactions", icon: Repeat },
    { to: "/notifications", label: "Notifications & Alerts", icon: Bell },
    { to: "/sync-queue", label: "Offline Sync Queue", icon: RefreshCw },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Profile & Settings</h1>
        <button
          onClick={() => {
            const next = theme === "dark" ? "light" : "dark";
            onThemeChange(next);
            updateProfileMutation.mutate({ theme: next });
          }}
          aria-label="Toggle theme"
          className="touch-target flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-semibold"
        >
          {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-[#782BFF]" />}
          <span>{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-2xl border border-[#21C77A]/30 bg-[#21C77A]/10 px-4 py-2.5 text-xs text-[#21C77A]">
          {statusMsg}
        </div>
      )}

      {profileQuery.error && (
        <Card className="p-4 flex items-center justify-between gap-3 border-[#FF5B70]/40 bg-[#FF5B70]/10">
          <p className="text-xs text-[#FF5B70]">
            {(profileQuery.error as Error).message || "Could not load profile details."}
          </p>
          <Button size="sm" variant="secondary" onClick={() => void profileQuery.refetch()}>
            Retry
          </Button>
        </Card>
      )}

      {/* User Identity Card */}
      <Card className="flex items-center gap-4">
        <label className="relative flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl finvy-gradient text-xl font-bold text-white">
          {p?.avatarSignedUrl && !avatarBroken ? (
            <img
              src={p.avatarSignedUrl}
              alt="Avatar"
              referrerPolicy="no-referrer"
              onError={() => setAvatarBroken(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span>{(p?.fullName || "F").slice(0, 1).toUpperCase()}</span>
          )}
          <span className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-tl-xl bg-black/70">
            <Camera className="h-3.5 w-3.5 text-white" />
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleAvatarUpload(f);
            }}
          />
        </label>

        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold">{p?.fullName || "Loading..."}</p>
          <p className="truncate text-xs text-[var(--text-secondary)]">{p?.email}</p>
          <div className="mt-1.5 flex items-center gap-2">
            {p?.emailVerified ? (
              <Badge tone="income">Verified</Badge>
            ) : (
              <button
                onClick={handleVerifyEmail}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#168BFF] underline"
              >
                <MailCheck className="h-3.5 w-3.5" /> Verify Email
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Mobile Finance Hub Links */}
      <Card className="divide-y divide-[var(--border-subtle)] p-0 overflow-hidden">
        {moduleShortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.03] transition min-h-[48px]"
            >
              <div className="flex items-center gap-3">
                <Icon className="h-5 w-5 text-[#168BFF]" />
                <span className="text-sm font-medium">{item.label}</span>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
            </Link>
          );
        })}
      </Card>

      {/* Regional & Profile Preferences */}
      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateProfileMutation.mutate({ fullName, currency, timezone });
          }}
          className="space-y-3"
        >
          <h2 className="text-sm font-bold">Profile & Locale</h2>
          <div>
            <label className="text-xs text-[var(--text-secondary)]">Full Name</label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Currency</label>
              <SelectField value={currency} onChange={(e) => setCurrency(e.target.value)}>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </SelectField>
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Timezone</label>
              <SelectField value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York</option>
                <option value="Europe/London">Europe/London</option>
              </SelectField>
            </div>
          </div>
          <Button type="submit" size="sm" disabled={updateProfileMutation.isPending}>
            Save Preferences
          </Button>
        </form>
      </Card>

      {/* Notification Preferences */}
      {p && (
        <Card className="space-y-3">
          <h2 className="text-sm font-bold">Alert Preferences</h2>
          {(
            [
              ["upcomingEmi", "Upcoming EMI Reminders"],
              ["overduePayments", "Overdue Payment Alerts"],
              ["budgetAlerts", "Budget Threshold Alerts"],
              ["recurringReminders", "Recurring Payment Reminders"],
              ["lowBalanceWarnings", "Low Balance Warnings"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between text-sm cursor-pointer min-h-[36px]"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(p.notificationPrefs?.[key])}
                onChange={(e) =>
                  updateProfileMutation.mutate({
                    notificationPrefs: {
                      ...(p.notificationPrefs || {}),
                      [key]: e.target.checked,
                    },
                  })
                }
                className="h-4 w-4 accent-[#168BFF]"
              />
            </label>
          ))}
        </Card>
      )}

      {/* Security & Sessions */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#21C77A]" />
            <h2 className="text-sm font-bold">Security & Active Sessions</h2>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setPwOpen(true)}>
            Change Password
          </Button>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {(Array.isArray(sessionsQuery.data?.sessions) ? sessionsQuery.data.sessions : []).map((s) => (
            <div key={s.id} className="flex items-center justify-between py-2.5 text-xs gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {(s.userAgent || "Session").slice(0, 48)}{" "}
                  {s.isCurrent && <Badge tone="income">Current</Badge>}
                </p>
                <p className="text-[var(--text-secondary)]">
                  Created {formatDisplayDateTime(s.createdAt)}
                </p>
              </div>
              {!s.isCurrent && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => revokeSessionMutation.mutate(s.token)}
                >
                  Revoke
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Sign Out & Account Deletion */}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={handleSignOut}>
          <LogOut className="h-4 w-4" /> Sign Out
        </Button>
        <Button variant="danger" onClick={() => setDeleteOpen(true)}>
          <Trash2 className="h-4 w-4" /> Delete Account
        </Button>
      </div>

      {/* Change Password Sheet */}
      <ModalSheet open={pwOpen} onOpenChange={setPwOpen} title="Change Password">
        <form onSubmit={handleChangePassword} className="space-y-3.5">
          {pwError && <p className="text-xs text-[#FF5B70]">{pwError}</p>}
          <Input
            type="password"
            required
            placeholder="Current Password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            type="password"
            required
            minLength={8}
            placeholder="New Password (min 8 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Button type="submit" className="w-full" size="lg">
            Update Password
          </Button>
        </form>
      </ModalSheet>

      {/* Delete Account Confirmation Sheet */}
      <ModalSheet
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Permanently Delete Account"
        description="All accounts, transactions, loans, budgets, and receipts will be permanently erased."
      >
        <form onSubmit={handleDeleteAccount} className="space-y-4">
          <Input
            required
            placeholder='Type "DELETE" to confirm'
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
          <Button
            type="submit"
            variant="danger"
            disabled={deleteConfirmText !== "DELETE"}
            className="w-full"
            size="lg"
          >
            Confirm Permanent Deletion
          </Button>
        </form>
      </ModalSheet>
    </div>
  );
}
