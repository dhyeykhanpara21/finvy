import "dotenv/config";
import { createRequire } from "node:module";
import { createClient as createWebClient, type Client } from "@libsql/client/web";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { drizzle as drizzleWeb } from "drizzle-orm/libsql/web";
import * as schema from "./schema.js";

export type AppDb = LibSQLDatabase<typeof schema>;

function sanitizeEnvValue(val: string | undefined): string | undefined {
  if (!val) return undefined;
  const trimmed = val.trim().replace(/^["']|["']$/g, "");
  return trimmed || undefined;
}

function resolveDefaultDbUrl(): string {
  const envUrl = sanitizeEnvValue(process.env.TURSO_DATABASE_URL);
  if (envUrl) {
    return envUrl;
  }
  if (process.env.VERCEL) {
    throw new Error(
      "TURSO_DATABASE_URL environment variable is required on Vercel. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel Project Settings."
    );
  }
  return "file:./local.db";
}

export function getSafeDbHost(): string | null {
  const url = sanitizeEnvValue(process.env.TURSO_DATABASE_URL);
  if (!url) return null;
  try {
    return new URL(url.replace(/^libsql:/i, "https:")).hostname || null;
  } catch {
    return "invalid-url";
  }
}

function isRequestLike(input: RequestInfo | URL): input is Request {
  return (
    typeof input === "object" &&
    input !== null &&
    !(input instanceof URL) &&
    "url" in input &&
    "method" in input &&
    "headers" in input
  );
}

function createVercelSafeFetch(authToken?: string): typeof fetch {
  return async (input, init) => {
    if (isRequestLike(input)) {
      const headers: Record<string, string> = {};
      input.headers.forEach((value, key) => {
        headers[key] = value;
      });
      if (authToken) {
        delete headers["authorization"];
        delete headers["Authorization"];
        headers["Authorization"] = `Bearer ${authToken}`;
      }
      const body =
        input.method !== "GET" && input.method !== "HEAD"
          ? await input.arrayBuffer()
          : undefined;
      return globalThis.fetch(input.url, {
        method: input.method,
        headers,
        body,
      });
    }
    return globalThis.fetch(input, init);
  };
}

export function createDbClient(
  url: string = resolveDefaultDbUrl(),
  authToken: string | undefined = sanitizeEnvValue(process.env.TURSO_AUTH_TOKEN)
): { client: Client; db: AppDb } {
  const cleanUrl = sanitizeEnvValue(url) || url;
  const cleanToken = sanitizeEnvValue(authToken);
  const isRemote =
    cleanUrl.startsWith("libsql://") || cleanUrl.startsWith("https://") || cleanUrl.startsWith("http://");

  if (isRemote) {
    // Pure HTTP/Web client avoids native libsql .node binary issues in Vercel Serverless Functions;
    // custom fetch unwraps Request objects so Vercel's fetch wrapper preserves the Authorization header.
    const client = createWebClient({
      url: cleanUrl,
      authToken: cleanToken || undefined,
      fetch: createVercelSafeFetch(cleanToken),
    });
    const db = drizzleWeb(client, { schema }) as unknown as AppDb;
    return { client, db };
  }

  const req = createRequire(import.meta.url);
  const { createClient } = req("@libsql/client") as typeof import("@libsql/client");
  const { drizzle } = req("drizzle-orm/libsql") as typeof import("drizzle-orm/libsql");

  const client = createClient({
    url: cleanUrl,
    authToken: cleanToken || undefined,
  });
  const db = drizzle(client, { schema }) as unknown as AppDb;
  return { client, db };
}

const globalForDb = globalThis as unknown as {
  __finvyClient?: Client;
  __finvyDb?: AppDb;
};

if (!globalForDb.__finvyClient || !globalForDb.__finvyDb) {
  const created = createDbClient();
  globalForDb.__finvyClient = created.client;
  globalForDb.__finvyDb = created.db;
}

export const client = globalForDb.__finvyClient;
export const db = globalForDb.__finvyDb;
export { schema };
