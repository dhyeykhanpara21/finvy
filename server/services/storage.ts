import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface StorageObjectMetadata {
  storageKey: string;
  size: number;
  mimeType: string;
}

const LOCAL_UPLOAD_DIR = path.resolve(process.cwd(), "storage", "uploads");

function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME &&
      (process.env.R2_ENDPOINT || process.env.R2_ACCOUNT_ID)
  );
}

function getR2Client(): S3Client {
  const endpoint =
    process.env.R2_ENDPOINT ||
    `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  return new S3Client({
    region: "auto",
    endpoint,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  });
}

function getSigningSecret(): string {
  return (
    process.env.STORAGE_SIGNING_SECRET ||
    process.env.BETTER_AUTH_SECRET ||
    "finvy-dev-storage-signing-secret"
  );
}

export function signLocalStorageToken(storageKey: string, userId: string, expiresAtMs: number): string {
  const payload = `${storageKey}:${userId}:${expiresAtMs}`;
  const sig = crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
  return `${expiresAtMs}.${sig}`;
}

export function verifyLocalStorageToken(
  storageKey: string,
  userId: string,
  token: string
): boolean {
  const [expStr, sig] = token.split(".");
  if (!expStr || !sig) return false;
  const expiresAtMs = Number(expStr);
  if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs) return false;
  const expected = signLocalStorageToken(storageKey, userId, expiresAtMs);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function putPrivateObject(params: {
  storageKey: string;
  body: Buffer;
  mimeType: string;
}): Promise<StorageObjectMetadata> {
  if (isR2Configured()) {
    const client = getR2Client();
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: params.storageKey,
        Body: params.body,
        ContentType: params.mimeType,
      })
    );
  } else {
    const targetPath = path.resolve(LOCAL_UPLOAD_DIR, params.storageKey);
    if (!targetPath.startsWith(LOCAL_UPLOAD_DIR)) {
      throw new Error("Invalid storage path");
    }
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, params.body);
  }

  return {
    storageKey: params.storageKey,
    size: params.body.byteLength,
    mimeType: params.mimeType,
  };
}

export async function getSignedReadUrl(params: {
  storageKey: string;
  userId: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const ttl = params.expiresInSeconds ?? 900; // 15 minutes
  if (isR2Configured()) {
    const client = getR2Client();
    const cmd = new GetObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME!,
      Key: params.storageKey,
    });
    return getSignedUrl(client, cmd, { expiresIn: ttl });
  }

  const expiresAtMs = Date.now() + ttl * 1000;
  const token = signLocalStorageToken(params.storageKey, params.userId, expiresAtMs);
  const encodedKey = encodeURIComponent(params.storageKey);
  return `/api/files/signed?key=${encodedKey}&token=${encodeURIComponent(token)}`;
}

export async function readLocalPrivateObject(storageKey: string): Promise<Buffer | null> {
  const targetPath = path.resolve(LOCAL_UPLOAD_DIR, storageKey);
  if (!targetPath.startsWith(LOCAL_UPLOAD_DIR)) {
    return null;
  }
  try {
    return await fs.readFile(targetPath);
  } catch {
    return null;
  }
}

export async function deletePrivateObject(storageKey: string): Promise<void> {
  if (isR2Configured()) {
    const client = getR2Client();
    await client.send(
      new DeleteObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: storageKey,
      })
    );
  } else {
    const targetPath = path.resolve(LOCAL_UPLOAD_DIR, storageKey);
    if (targetPath.startsWith(LOCAL_UPLOAD_DIR)) {
      await fs.rm(targetPath, { force: true }).catch(() => {});
    }
  }
}
