import type { MiddlewareHandler } from "hono";
import type { AppAuth } from "../auth.js";
import type { AppDb } from "../db/index.js";
import { ensureUserProvisioned } from "../db/provision.js";

export interface AppVariables {
  db: AppDb;
  auth: AppAuth;
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image?: string | null;
  };
  session: {
    id: string;
    token: string;
    userId: string;
    expiresAt: Date;
  };
}

export const requireAuth: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
  const auth = c.get("auth");
  const db = c.get("db");

  const sessionData = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (!sessionData || !sessionData.user || !sessionData.session) {
    return c.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, 401);
  }

  await ensureUserProvisioned(db, {
    id: sessionData.user.id,
    name: sessionData.user.name,
    email: sessionData.user.email,
    image: sessionData.user.image,
  });

  c.set("user", sessionData.user);
  c.set("session", sessionData.session);
  return next();
};
