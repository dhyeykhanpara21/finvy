import crypto from "node:crypto";
import { auditLogs } from "../db/schema.js";
import type { AppDb } from "../db/index.js";

export async function writeAuditLog(
  db: AppDb,
  params: {
    userId: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      metadata: JSON.stringify(params.metadata ?? {}),
    });
  } catch (err) {
    // Audit logging must not leak sensitive data or crash user flow if secondary log fails
    console.error("[audit] failed to write audit log:", (err as Error).message);
  }
}
