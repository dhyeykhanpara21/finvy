import "dotenv/config";
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { runMigrations } from "./db/migrate.js";

const port = Number(process.env.API_PORT || 8787);

async function start() {
  await runMigrations();
  serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, (info) => {
    console.log(`[finvy-api] listening on http://127.0.0.1:${info.port}`);
  });
}

start().catch((err) => {
  console.error("[finvy-api] failed to start:", err);
  process.exit(1);
});
