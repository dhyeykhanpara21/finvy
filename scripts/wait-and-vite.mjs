import { spawn } from "node:child_process";

const port = Number(process.env.API_PORT || 8787);
const healthUrl = `http://127.0.0.1:${port}/api/health`;

async function waitForApi(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(healthUrl);
      if (res.ok) return;
    } catch {
      // API not ready yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

await waitForApi();

const child = spawn("npx", ["vite", "--port", "5173", "--host"], {
  stdio: "inherit",
  shell: true,
});

child.on("exit", (code) => process.exit(code ?? 0));
