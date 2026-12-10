import {
  enqueueSyncOperation,
  getPendingOperations,
  removeSyncOperation,
  updateSyncOperation,
  type OfflineSyncOperation,
} from "./offlineDb";

export interface SyncRunSummary {
  synced: number;
  conflicts: number;
  failed: number;
  remaining: number;
}

export async function queueOfflineAction(params: {
  userId: string;
  entityType: OfflineSyncOperation["entityType"];
  endpoint: string;
  method: "POST" | "PATCH";
  payload: Record<string, unknown>;
  baseUpdatedAt?: string;
}): Promise<OfflineSyncOperation> {
  const operationId = crypto.randomUUID();
  const idempotencyKey = `offline-${operationId}`;
  const op: OfflineSyncOperation = {
    operationId,
    idempotencyKey,
    userId: params.userId,
    entityType: params.entityType,
    endpoint: params.endpoint,
    method: params.method,
    payload: { ...params.payload, idempotencyKey },
    baseUpdatedAt: params.baseUpdatedAt,
    status: "pending",
    retryCount: 0,
    createdAt: new Date().toISOString(),
  };
  await enqueueSyncOperation(op);
  window.dispatchEvent(new CustomEvent("finvy:sync-queue-changed"));
  return op;
}

export async function runSyncQueue(userId: string): Promise<SyncRunSummary> {
  if (!navigator.onLine) {
    const ops = await getPendingOperations(userId);
    return { synced: 0, conflicts: 0, failed: 0, remaining: ops.length };
  }

  const ops = await getPendingOperations(userId);
  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  for (const op of ops) {
    if (op.status === "conflict") {
      conflicts += 1;
      continue;
    }

    try {
      await updateSyncOperation({ ...op, status: "syncing" });
      const res = await fetch(op.endpoint, {
        method: op.method,
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": op.idempotencyKey,
        },
        body: JSON.stringify({
          ...op.payload,
          idempotencyKey: op.idempotencyKey,
          ...(op.baseUpdatedAt ? { baseUpdatedAt: op.baseUpdatedAt } : {}),
        }),
      });

      if (res.ok) {
        await removeSyncOperation(op.operationId);
        synced += 1;
      } else if (res.status === 409) {
        const body = await res.json().catch(() => ({}));
        await updateSyncOperation({
          ...op,
          status: "conflict",
          lastError: body.error || "Server has newer version",
          serverConflictRecord: body.serverRecord,
        });
        conflicts += 1;
      } else {
        const body = await res.json().catch(() => ({}));
        await updateSyncOperation({
          ...op,
          status: "failed",
          retryCount: op.retryCount + 1,
          lastError: body.error || `HTTP ${res.status}`,
        });
        failed += 1;
      }
    } catch (err) {
      await updateSyncOperation({
        ...op,
        status: "failed",
        retryCount: op.retryCount + 1,
        lastError: (err as Error).message,
      });
      failed += 1;
    }
  }

  const remaining = (await getPendingOperations(userId)).length;
  window.dispatchEvent(new CustomEvent("finvy:sync-queue-changed"));
  return { synced, conflicts, failed, remaining };
}
