/**
 * IndexedDB storage for FINVY offline read-only cache and sync outbox queue.
 * Cached balances are strictly marked as offline snapshots and never treated as authoritative.
 */

const DB_NAME = "finvy_offline_db";
const DB_VERSION = 1;
const SNAPSHOT_STORE = "snapshots";
const QUEUE_STORE = "sync_queue";

export interface OfflineSyncOperation {
  operationId: string;
  idempotencyKey: string;
  userId: string;
  entityType: "transaction" | "transfer" | "transaction_update";
  endpoint: string;
  method: "POST" | "PATCH";
  payload: Record<string, unknown>;
  baseUpdatedAt?: string;
  status: "pending" | "syncing" | "conflict" | "failed";
  retryCount: number;
  lastError?: string;
  serverConflictRecord?: Record<string, unknown>;
  createdAt: string;
}

interface SnapshotRecord {
  key: string; // `${userId}:${name}`
  userId: string;
  data: unknown;
  cachedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        const snap = db.createObjectStore(SNAPSHOT_STORE, { keyPath: "key" });
        snap.createIndex("userId", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        const queue = db.createObjectStore(QUEUE_STORE, { keyPath: "operationId" });
        queue.createIndex("userId", "userId", { unique: false });
        queue.createIndex("status", "status", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedSnapshot(
  userId: string,
  name: string,
  data: unknown
): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(SNAPSHOT_STORE, "readwrite");
    const store = tx.objectStore(SNAPSHOT_STORE);
    const record: SnapshotRecord = {
      key: `${userId}:${name}`,
      userId,
      data,
      cachedAt: new Date().toISOString(),
    };
    store.put(record);
  } catch {
    // Ignore IDB failure in restricted private browsing modes
  }
}

export async function loadCachedSnapshot<T>(
  userId: string,
  name: string
): Promise<{ data: T; cachedAt: string } | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, "readonly");
      const req = tx.objectStore(SNAPSHOT_STORE).get(`${userId}:${name}`);
      req.onsuccess = () => {
        const res = req.result as SnapshotRecord | undefined;
        resolve(res ? { data: res.data as T, cachedAt: res.cachedAt } : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function enqueueSyncOperation(op: OfflineSyncOperation): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readwrite");
    tx.objectStore(QUEUE_STORE).put(op);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingOperations(userId: string): Promise<OfflineSyncOperation[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(QUEUE_STORE, "readonly");
      const index = tx.objectStore(QUEUE_STORE).index("userId");
      const req = index.getAll(userId);
      req.onsuccess = () => {
        const rows = (req.result as OfflineSyncOperation[]) || [];
        rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function updateSyncOperation(op: OfflineSyncOperation): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readwrite");
    tx.objectStore(QUEUE_STORE).put(op);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeSyncOperation(operationId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readwrite");
    tx.objectStore(QUEUE_STORE).delete(operationId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearUserOfflineData(userId: string): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction([SNAPSHOT_STORE, QUEUE_STORE], "readwrite");
    for (const storeName of [SNAPSHOT_STORE, QUEUE_STORE]) {
      const store = tx.objectStore(storeName);
      const req = store.index("userId").getAllKeys(userId);
      req.onsuccess = () => {
        for (const key of req.result) {
          store.delete(key);
        }
      };
    }
  } catch {
    // ignore
  }
}
