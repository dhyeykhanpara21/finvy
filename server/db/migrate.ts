import "dotenv/config";
import path from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { client, db, type AppDb } from "./index.js";

export async function runMigrations(targetDb: AppDb = db, targetClient = client): Promise<void> {
  await targetClient.execute("PRAGMA foreign_keys = ON;");
  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  await migrate(targetDb, { migrationsFolder });
}

if (process.argv[1] && process.argv[1].endsWith("migrate.ts")) {
  runMigrations()
    .then(() => {
      console.log("[db] Migrations applied successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("[db] Migration failed:", err);
      process.exit(1);
    });
}
