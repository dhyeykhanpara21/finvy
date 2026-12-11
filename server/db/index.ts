import "dotenv/config";
import { createRequire } from "node:module";
import { createClient as createWebClient, type Client } from "@libsql/client/web";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { drizzle as drizzleWeb } from "drizzle-orm/libsql/web";
import * as schema from "./schema.js";

export type AppDb = LibSQLDatabase<typeof schema>;

function resolveDefaultDbUrl(): string {
  if (process.env.TURSO_DATABASE_URL) {
    return process.env.TURSO_DATABASE_URL;
  }
  if (process.env.VERCEL) {
    throw new Error(
      "TURSO_DATABASE_URL environment variable is required on Vercel. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel Project Settings."
    );
  }
  return "file:./local.db";
}

export function createDbClient(
  url: string = resolveDefaultDbUrl(),
  authToken: string | undefined = process.env.TURSO_AUTH_TOKEN || undefined
): { client: Client; db: AppDb } {
  const isRemote =
    url.startsWith("libsql://") || url.startsWith("https://") || url.startsWith("http://");

  if (isRemote) {
    // Pure HTTP/Web client avoids native libsql .node binary issues in Vercel Serverless Functions
    const client = createWebClient({
      url,
      authToken: authToken || undefined,
    });
    const db = drizzleWeb(client, { schema }) as unknown as AppDb;
    return { client, db };
  }

  const req = createRequire(import.meta.url);
  const { createClient } = req("@libsql/client") as typeof import("@libsql/client");
  const { drizzle } = req("drizzle-orm/libsql") as typeof import("drizzle-orm/libsql");

  const client = createClient({
    url,
    authToken: authToken || undefined,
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
