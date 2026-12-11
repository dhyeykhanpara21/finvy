import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, Info, Smartphone } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDisplayDate } from "@shared/dates";
import { detectPwaCapabilities } from "@/lib/pwa";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  type: string;
  scheduledAt: string;
  readAt: string | null;
}

export default function NotificationsPage({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const pwa = detectPwaCapabilities();

  const notifQuery = useQuery({
    queryKey: ["notifications", userId],
    queryFn: () =>
      apiFetch<{ notifications: NotificationRow[]; unreadCount: number }>("/api/notifications"),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/notifications/${id}/read`, { method: "PATCH" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", userId] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiFetch("/api/notifications/read-all", { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", userId] }),
  });

  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  const enableWebPush = async () => {
    setPushStatus(null);
    try {
      if (!pwa.supportsPush) {
        setPushStatus(
          "Web Push requires iOS 16.4+ with FINVY installed to your Home Screen, or a supported desktop browser."
        );
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus("Notification permission was not granted.");
        return;
      }

      const health = await apiFetch<{ vapidPublicKey: string | null }>("/api/health");
      const vapidKey = health.vapidPublicKey || import.meta.env.VITE_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        setPushStatus(
          "Browser permission granted! Configure VITE_VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY on the server to push background alerts."
        );
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      const json = sub.toJSON();
      await apiFetch("/api/notifications/push-subscribe", {
        method: "POST",
        body: JSON.stringify(json),
      });
      setPushStatus("Push alerts enabled for this device!");
    } catch (err) {
      setPushStatus((err as Error).message || "Could not subscribe to push notifications.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Notifications</h1>
        {(notifQuery.data?.unreadCount || 0) > 0 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => markAllMutation.mutate()}
          >
            <CheckCheck className="h-4 w-4" /> Mark All Read
          </Button>
        )}
      </div>

      {/* iOS PWA Push Capabilities Notice */}
      <Card className="space-y-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#168BFF]/15 text-[#168BFF]">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-sm text-[var(--text-primary)]">
              iOS & Web Push Alerts
            </p>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              On iPhone, Web Push notifications are supported on iOS 16.4+ only after adding FINVY to your Home Screen. Background periodic sync is limited by iOS Safari, so offline drafts sync automatically when you reopen FINVY.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button variant="secondary" size="sm" onClick={enableWebPush}>
            Enable Push Alerts
          </Button>
          {pushStatus && (
            <span className="text-xs text-[#24D5F5] flex items-center gap-1">
              <Info className="h-3.5 w-3.5 shrink-0" /> {pushStatus}
            </span>
          )}
        </div>
      </Card>

      {notifQuery.isLoading ? (
        <div className="h-32 rounded-2xl bg-white/5 animate-pulse" />
      ) : (notifQuery.data?.notifications.length || 0) === 0 ? (
        <EmptyState
          icon={Bell}
          title="All caught up"
          description="Upcoming EMIs, overdue alerts, budget warnings, and low-balance notices will appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {notifQuery.data?.notifications.map((n) => (
            <Card
              key={n.id}
              onClick={() => !n.readAt && markReadMutation.mutate(n.id)}
              className={cn(
                "space-y-1 cursor-pointer transition",
                !n.readAt && "border-[#168BFF]/50 bg-[#168BFF]/8"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{n.title}</p>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    tone={
                      n.type.includes("overdue") || n.type.includes("budget")
                        ? "expense"
                        : "blue"
                    }
                  >
                    {n.type.replace("_", " ")}
                  </Badge>
                  {!n.readAt && <span className="h-2 w-2 rounded-full bg-[#168BFF]" />}
                </div>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">{n.message}</p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {formatDisplayDate(n.scheduledAt)}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
