import "dotenv/config";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

export type AppDb = LibSQLDatabase<typeof schema>;

export function createDbClient(
  url: string = process.env.TURSO_DATABASE_URL || "file:./local.db",
  authToken: string | undefined = process.env.TURSO_AUTH_TOKEN || undefined
): { client: Client; db: AppDb } {
  const client = createClient({
    url,
    authToken: authToken || undefined,
  });
  const db = drizzle(client, { schema });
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
