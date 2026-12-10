/**
 * Email dispatch service for verification and password reset.
 * Uses Resend when RESEND_API_KEY is configured; otherwise stores & logs in development.
 */

export interface SentEmailRecord {
  to: string;
  subject: string;
  url?: string;
  sentAt: string;
}

export const devEmailOutbox: SentEmailRecord[] = [];

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  debugUrl?: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "FINVY <no-reply@finvy.app>";

  if (apiKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error("[email] Resend delivery error:", res.status, body);
      throw new Error("Failed to send email");
    }
    return;
  }

  devEmailOutbox.push({
    to: params.to,
    subject: params.subject,
    url: params.debugUrl,
    sentAt: new Date().toISOString(),
  });
  if (devEmailOutbox.length > 50) devEmailOutbox.shift();

  console.info(
    `[email:dev] To=${params.to} Subject="${params.subject}"${
      params.debugUrl ? ` Link=${params.debugUrl}` : ""
    }`
  );
}
