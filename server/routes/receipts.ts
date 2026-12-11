import crypto from "node:crypto";
import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { receipts } from "../db/schema.js";
import { requireAuth, type AppVariables } from "../middleware/auth.js";
import {
  getSignedReadUrl,
  putPrivateObject,
  readPrivateObject,
  verifyLocalStorageToken,
} from "../services/storage.js";
import { runReceiptOcr } from "../services/ocr.js";
import { writeAuditLog } from "../services/audit.js";

export const receiptRoutes = new Hono<{ Variables: AppVariables }>();

receiptRoutes.use("*", requireAuth);

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
]);

receiptRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const rows = await db
    .select()
    .from(receipts)
    .where(eq(receipts.userId, currentUser.id))
    .orderBy(desc(receipts.createdAt))
    .limit(50);

  const enriched = await Promise.all(
    rows.map(async (r) => ({
      ...r,
      extractedData: r.extractedData ? JSON.parse(r.extractedData) : null,
      signedUrl: await getSignedReadUrl({ storageKey: r.storageKey, userId: currentUser.id }),
    }))
  );

  return c.json({ receipts: enriched });
});

receiptRoutes.post("/upload", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const formData = await c.req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return c.json({ error: "Receipt file is required" }, 400);
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return c.json({ error: "Unsupported file format. Use JPEG, PNG, WebP, HEIC, or PDF." }, 400);
  }
  if (file.size > 10 * 1024 * 1024) {
    return c.json({ error: "Receipt file must be under 10MB" }, 400);
  }

  const ext = file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "bin";
  const storageKey = `receipts/${currentUser.id}/${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  await putPrivateObject({ storageKey, body: buffer, mimeType: file.type });

  const [created] = await db
    .insert(receipts)
    .values({
      id: crypto.randomUUID(),
      userId: currentUser.id,
      storageKey,
      originalFilename: file.name.slice(0, 200),
      mimeType: file.type,
      fileSize: file.size,
      ocrStatus: "pending",
      createdAt: new Date().toISOString(),
    })
    .returning();

  const signedUrl = await getSignedReadUrl({
    storageKey,
    userId: currentUser.id,
  });

  await writeAuditLog(db, {
    userId: currentUser.id,
    action: "receipt.upload",
    entityType: "receipt",
    entityId: created.id,
  });

  return c.json({ receipt: { ...created, signedUrl } }, 201);
});

receiptRoutes.post("/scan", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const formData = await c.req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return c.json({ error: "Receipt image or PDF is required" }, 400);
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return c.json({ error: "Unsupported file format. Use JPEG, PNG, WebP, HEIC, or PDF." }, 400);
  }
  if (file.size > 10 * 1024 * 1024) {
    return c.json({ error: "Receipt file must be under 10MB" }, 400);
  }

  const ext = file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "bin";
  const storageKey = `receipts/${currentUser.id}/${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  await putPrivateObject({ storageKey, body: buffer, mimeType: file.type });

  let ocrStatus = "completed";
  let extracted = null;
  try {
    extracted = await runReceiptOcr({
      buffer,
      mimeType: file.type,
      filename: file.name,
    });
  } catch (err) {
    ocrStatus = "failed";
    console.error("[receipts] OCR failed:", (err as Error).message);
  }

  const [created] = await db
    .insert(receipts)
    .values({
      id: crypto.randomUUID(),
      userId: currentUser.id,
      storageKey,
      originalFilename: file.name.slice(0, 200),
      mimeType: file.type,
      fileSize: file.size,
      ocrStatus,
      extractedData: extracted ? JSON.stringify(extracted) : null,
      createdAt: new Date().toISOString(),
    })
    .returning();

  const signedUrl = await getSignedReadUrl({
    storageKey,
    userId: currentUser.id,
  });

  return c.json(
    {
      receipt: {
        ...created,
        extractedData: extracted,
        signedUrl,
      },
    },
    201
  );
});

receiptRoutes.get("/:id/signed-url", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const [rec] = await db
    .select()
    .from(receipts)
    .where(and(eq(receipts.id, id), eq(receipts.userId, currentUser.id)))
    .limit(1);

  if (!rec) return c.json({ error: "Receipt not found" }, 404);

  const signedUrl = await getSignedReadUrl({
    storageKey: rec.storageKey,
    userId: currentUser.id,
  });

  return c.json({ signedUrl });
});

export const signedFileRoutes = new Hono<{ Variables: AppVariables }>();

signedFileRoutes.use("*", requireAuth);

signedFileRoutes.get("/signed", async (c) => {
  const currentUser = c.get("user");
  const key = c.req.query("key") || "";
  const token = c.req.query("token") || "";

  // Enforce strict tenant prefix + HMAC signature verification
  if (
    !key.startsWith(`receipts/${currentUser.id}/`) &&
    !key.startsWith(`avatars/${currentUser.id}/`)
  ) {
    return c.json({ error: "Forbidden" }, 403);
  }

  if (!verifyLocalStorageToken(key, currentUser.id, token)) {
    return c.json({ error: "Invalid or expired signed URL" }, 403);
  }

  const data = await readPrivateObject(key);
  if (!data) {
    return c.json({ error: "File not found" }, 404);
  }

  const ext = key.split(".").pop()?.toLowerCase();
  const mime =
    ext === "png"
      ? "image/png"
      : ext === "webp"
      ? "image/webp"
      : ext === "pdf"
      ? "application/pdf"
      : "image/jpeg";

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": mime,
      "Cache-Control": "private, max-age=300",
    },
  });
});
