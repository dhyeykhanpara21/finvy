import { loadCachedSnapshot, saveCachedSnapshot } from "./offlineDb";

export class ApiError extends Error {
  status: number;
  code?: string;
  serverRecord?: unknown;

  constructor(message: string, status: number, code?: string, serverRecord?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.serverRecord = serverRecord;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & {
    offlineCacheKey?: { userId: string; name: string };
  } = {}
): Promise<T & { _offlineCachedAt?: string }> {
  const { offlineCacheKey, ...init } = options;

  try {
    const res = await fetch(url, {
      credentials: "include",
      ...init,
      headers: {
        ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(init.headers || {}),
      },
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new ApiError(
        data.error || `Request failed (${res.status})`,
        res.status,
        data.code,
        data.serverRecord
      );
    }

    const json = (await res.json()) as T & { _offlineCachedAt?: string };
    if (offlineCacheKey && (!init.method || init.method === "GET")) {
      void saveCachedSnapshot(offlineCacheKey.userId, offlineCacheKey.name, json);
    }
    return json;
  } catch (err) {
    // Only fall back to cached read-only snapshots on network errors when offlineCacheKey is set
    if (
      offlineCacheKey &&
      !(err instanceof ApiError) &&
      (!init.method || init.method === "GET")
    ) {
      const cached = await loadCachedSnapshot<T>(offlineCacheKey.userId, offlineCacheKey.name);
      if (cached) {
        return { ...cached.data, _offlineCachedAt: cached.cachedAt };
      }
    }
    throw err;
  }
}
