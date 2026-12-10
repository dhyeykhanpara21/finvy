import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, RefreshCw, Trash2 } from "lucide-react";
import {
  getPendingOperations,
  removeSyncOperation,
  type OfflineSyncOperation,
} from "@/lib/offlineDb";
import { runSyncQueue } from "@/lib/syncEngine";
import { formatDisplayDateTime } from "@shared/dates";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";

export default function SyncQueuePage({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [ops, setOps] = useState<OfflineSyncOperation[]>([]);
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    const list = await getPendingOperations(userId);
    setOps(list);
  };

  useEffect(() => {
    void load();
    const handler = () => void load();
    window.addEventListener("finvy:sync-queue-changed", handler);
    return () => window.removeEventListener("finvy:sync-queue-changed", handler);
  }, [userId]);

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      await runSyncQueue(userId);
      await queryClient.invalidateQueries();
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const handleDiscard = async (operationId: string) => {
    await removeSyncOperation(operationId);
    window.dispatchEvent(new CustomEvent("finvy:sync-queue-changed"));
    await load();
  };

  const handleForceOverwrite = async (op: OfflineSyncOperation) => {
    const res = await fetch(op.endpoint, {
      method: op.method,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": op.idempotencyKey,
      },
      body: JSON.stringify({
        ...op.payload,
        baseUpdatedAt: undefined,
      }),
    });
    if (res.ok) {
      await removeSyncOperation(op.operationId);
      await queryClient.invalidateQueries();
      await load();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Offline Sync Queue</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Pending actions use idempotency keys & conflict detection
          </p>
        </div>
        <Button size="sm" disabled={syncing || ops.length === 0} onClick={handleSyncAll}>
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} /> Sync All
        </Button>
      </div>

      {ops.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Everything is synced"
          description="No pending offline drafts or conflicts in your IndexedDB outbox."
        />
      ) : (
        <div className="space-y-3">
          {ops.map((op) => (
            <Card key={op.operationId} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold capitalize">
                    {op.entityType.replace("_", " ")}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Created {formatDisplayDateTime(op.createdAt)} • Retries: {op.retryCount}
                  </p>
                </div>
                <Badge tone={op.status === "conflict" ? "expense" : "warning"}>
                  {op.status}
                </Badge>
              </div>

              {op.lastError && (
                <div className="flex items-start gap-2 rounded-xl bg-[#FF5B70]/10 p-2.5 text-xs text-[#FF5B70]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{op.lastError}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                {op.status === "conflict" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleForceOverwrite(op)}
                  >
                    Apply My Draft
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => void handleDiscard(op.operationId)}
                >
                  <Trash2 className="h-4 w-4" /> Keep Server / Discard
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
