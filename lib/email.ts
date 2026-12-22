export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailResult {
  status: "SENT" | "FAILED" | "SKIPPED";
  providerId?: string;
  error?: string;
}

/**
 * Email delivery uses Resend when RESEND_API_KEY is configured. Without it,
 * notifications are recorded as SKIPPED and every letter remains available in
 * the recipient's authenticated dashboard.
 */
export function emailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim().length > 10);
}

export function emailFromAddress(): string {
  return process.env.EMAIL_FROM || "Secret Santa: Words Edition <onboarding@resend.dev>";
}

export function appUrl(): string {
  const raw = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return raw.replace(/\/$/, "");
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  if (!emailProviderConfigured()) return { status: "SKIPPED" };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFromAddress(),
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = await res.text();
    if (!res.ok) {
      return { status: "FAILED", error: `Resend error ${res.status}: ${text.slice(0, 300)}` };
    }
    let id: string | undefined;
    try {
      id = JSON.parse(text)?.id;
    } catch {
      /* ignore */
    }
    return { status: "SENT", providerId: id };
  } catch (e) {
    return { status: "FAILED", error: (e as Error).message.slice(0, 300) };
  }
}

export function letterArrivedEmail(input: { recipientName: string; eventName: string; eventId: string; link: string }) {
  const safeName = escapeHtml(input.recipientName);
  const safeEvent = escapeHtml(input.eventName);
  const safeLink = escapeHtml(input.link);
  return {
    subject: `A letter has arrived for you`,
    text: `Hi ${input.recipientName},\n\nSomeone has written you a letter for "${input.eventName}".\n\nOpen your private dashboard to read it:\n${input.link}\n\nWho wrote it is a secret.`,
    html: `<div style="font-family:Georgia,serif;color:#2c2142;line-height:1.6">
  <p>Hi ${safeName},</p>
  <p>Someone has written you a letter for <strong>${safeEvent}</strong>.</p>
  <p>Open your private dashboard to read it:</p>
  <p><a href="${safeLink}" style="color:#6c50a0">${safeLink}</a></p>
  <p style="color:#84808f">Who wrote it is a secret.</p>
</div>`,
  };
}

export function reminderEmail(input: { participantName: string; eventName: string; deadline: string; link: string }) {
  return {
    subject: `A gentle nudge: your letter for ${input.eventName}`,
    text: `Hi ${input.participantName},\n\nYour letter for "${input.eventName}" is still waiting to be written. The deadline is ${input.deadline}.\n\nWrite it here: ${input.link}`,
    html: `<div style="font-family:Georgia,serif;color:#2c2142;line-height:1.6">
  <p>Hi ${escapeHtml(input.participantName)},</p>
  <p>Your letter for <strong>${escapeHtml(input.eventName)}</strong> is still waiting to be written.</p>
  <p>The deadline is ${escapeHtml(input.deadline)}.</p>
  <p><a href="${escapeHtml(input.link)}" style="color:#6c50a0">Write your letter</a></p>
</div>`,
  };
}

export function invitationEmail(input: { eventName: string; organiserName: string; link: string }) {
  return {
    subject: `You're invited: ${input.eventName}`,
    text: `${input.organiserName} invited you to join "${input.eventName}" for a Secret Santa of words.\n\nJoin here: ${input.link}`,
    html: `<div style="font-family:Georgia,serif;color:#2c2142;line-height:1.6">
  <p>${escapeHtml(input.organiserName)} invited you to join <strong>${escapeHtml(input.eventName)}</strong> for a Secret Santa of words.</p>
  <p><a href="${escapeHtml(input.link)}" style="color:#6c50a0">Join the event</a></p>
</div>`,
  };
}
