import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db as defaultDb, schema, type AppDb } from "./db/index.js";
import { ensureUserProvisioned } from "./db/provision.js";
import { sendTransactionalEmail } from "./services/email.js";

export function createAuth(database: AppDb = defaultDb) {
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const googleConfigured = Boolean(googleClientId && googleClientSecret);

  const baseTrustedOrigins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:8787",
    "http://127.0.0.1:8787",
    process.env.APP_URL?.trim(),
    process.env.BETTER_AUTH_URL?.trim(),
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : undefined,
  ].filter((v): v is string => Boolean(v));

  const trustedOrigins = (request?: Request): string[] => {
    const origins = [...baseTrustedOrigins];
    const reqOrigin = request?.headers.get("origin");
    if (reqOrigin) {
      const isDevOrLan =
        process.env.NODE_ENV !== "production" ||
        /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/.test(
          reqOrigin
        );
      const isVercelOrigin =
        Boolean(process.env.VERCEL) && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(reqOrigin);
      if (isDevOrLan || isVercelOrigin) {
        origins.push(reqOrigin);
      }
    }
    return origins;
  };

  const baseURL =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL.trim()}`
      : "http://localhost:5173");

  return betterAuth({
    database: drizzleAdapter(database, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    secret:
      process.env.BETTER_AUTH_SECRET?.trim() ||
      "finvy-dev-only-secret-change-in-production-32chars",
    baseURL,
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
      async sendResetPassword({ user, url }) {
        await sendTransactionalEmail({
          to: user.email,
          subject: "Reset your FINVY password",
          debugUrl: url,
          text: `Hi ${user.name},\n\nReset your FINVY password using this link: ${url}\n\nIf you did not request this, ignore this email.`,
          html: `<div style="font-family:sans-serif;padding:24px;background:#080A16;color:#fff;border-radius:12px;">
            <h2 style="color:#168BFF;">FINVY Password Reset</h2>
            <p>Hi ${user.name},</p>
            <p>Click below to reset your FINVY password:</p>
            <p><a href="${url}" style="display:inline-block;padding:12px 20px;background:linear-gradient(135deg,#168BFF,#782BFF);color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a></p>
            <p style="color:#A4A9C4;font-size:12px;">If you did not request this, you can safely ignore this email.</p>
          </div>`,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      async sendVerificationEmail({ user, url }) {
        await sendTransactionalEmail({
          to: user.email,
          subject: "Verify your FINVY email address",
          debugUrl: url,
          text: `Welcome to FINVY! Verify your email here: ${url}`,
          html: `<div style="font-family:sans-serif;padding:24px;background:#080A16;color:#fff;border-radius:12px;">
            <h2 style="color:#24D5F5;">Verify Your FINVY Email</h2>
            <p>Hi ${user.name},</p>
            <p>Confirm your email address to secure your FINVY account:</p>
            <p><a href="${url}" style="display:inline-block;padding:12px 20px;background:linear-gradient(135deg,#168BFF,#782BFF);color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">Verify Email</a></p>
          </div>`,
        });
      },
    },
    ...(googleConfigured
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId!,
              clientSecret: googleClientSecret!,
            },
          },
        }
      : {}),
    user: {
      deleteUser: {
        enabled: true,
      },
      changeEmail: {
        enabled: true,
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 60 * 5,
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (createdUser) => {
            await ensureUserProvisioned(database, {
              id: createdUser.id,
              name: createdUser.name,
              email: createdUser.email,
              image: createdUser.image,
            });
          },
        },
      },
    },
  });
}

export const auth = createAuth(defaultDb);
export type AppAuth = ReturnType<typeof createAuth>;
