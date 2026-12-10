import type { MiddlewareHandler } from "hono";

interface BucketEntry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, BucketEntry>();

export function rateLimit(options: {
  windowMs: number;
  max: number;
  keyPrefix?: string;
}): MiddlewareHandler {
  const { windowMs, max, keyPrefix = "rl" } = options;

  return async (c, next) => {
    if (process.env.NODE_ENV === "test") {
      return next();
    }

    const forwarded = c.req.header("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : "local";
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();

    const current = buckets.get(key);
    if (!current || now >= current.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
    } else {
      current.count += 1;
      if (current.count > max) {
        const retryAfter = Math.ceil((current.resetAt - now) / 1000);
        c.header("Retry-After", String(Math.max(1, retryAfter)));
        return c.json(
          { error: "Too many requests. Please wait a moment and try again." },
          429
        );
      }
    }

    // Periodic lightweight cleanup to prevent unbounded memory growth
    if (buckets.size > 5000) {
      for (const [k, v] of buckets.entries()) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }

    return next();
  };
}
