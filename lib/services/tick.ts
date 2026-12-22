import { withSystem } from "../db";
import { appUrl, emailProviderConfigured, letterArrivedEmail, sendEmail } from "../email";
import { purgeExpiredSessions } from "../auth";

export interface PendingDeliveryEmail {
  delivery_id: string;
  event_id: string;
  event_name: string;
  recipient_name: string;
  recipient_email: string;
}

export interface EmailBatchSummary {
  sent: number;
  failed: number;
  skipped: number;
  pending: number;
  provider_configured: boolean;
}

/** Runs the pure-SQL time-based state machine (open/close, ready, auto-delivery). */
export async function tickDatabase() {
  return withSystem(async (q) => {
    const r = await q.query<{ r: unknown }>("select fn_tick_events() as r");
    return r.rows[0]?.r ?? {};
  });
}

/**
 * Sends pending "a letter has arrived" notifications at most once per delivery.
 * Without a configured email provider every delivery is marked SKIPPED so the
 * letter remains available in the recipient's dashboard and is never retried in
 * a loop.
 */
export async function processPendingEmails(): Promise<EmailBatchSummary> {
  const pending = await withSystem(async (q) => {
    const r = await q.query<{ r: PendingDeliveryEmail[] }>("select fn_list_pending_delivery_emails(100) as r");
    return r.rows[0]?.r ?? [];
  });
  const configured = emailProviderConfigured();
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const item of pending) {
    let status: "SENT" | "FAILED" | "SKIPPED";
    let providerId: string | null = null;
    let error: string | null = null;
    if (!configured) {
      status = "SKIPPED";
      error = "Email provider is not configured";
    } else {
      const link = `${appUrl()}/events/${item.event_id}/letter`;
      const tpl = letterArrivedEmail({
        recipientName: item.recipient_name,
        eventName: item.event_name,
        eventId: item.event_id,
        link,
      });
      const res = await sendEmail({ to: item.recipient_email, ...tpl });
      status = res.status;
      providerId = res.providerId || null;
      error = res.error || null;
    }
    const claimed = await withSystem(async (q) => {
      const marked = await q.query<{ r: boolean }>(
        "select fn_mark_delivery_email($1,$2,$3,$4) as r",
        [item.delivery_id, status, providerId, error]
      );
      const didMark = Boolean(marked.rows[0]?.r);
      if (didMark) {
        await q.query(
          `insert into notifications(event_id, participant_id, kind, recipient_email, status, provider_message_id, error)
           select d.event_id, d.recipient_participant_id, 'LETTER_DELIVERED', p.email, $2, $3, $4
           from deliveries d join participants p on p.id = d.recipient_participant_id
           where d.id = $1`,
          [item.delivery_id, status, providerId, error]
        );
      }
      return didMark;
    });
    if (!claimed) continue;
    if (status === "SENT") sent += 1;
    else if (status === "FAILED") failed += 1;
    else skipped += 1;
  }

  return { sent, failed, skipped, pending: pending.length, provider_configured: configured };
}

/** Full scheduler tick: state transitions, idempotent delivery, email notifications, session cleanup. */
export async function runTick() {
  const state = await tickDatabase();
  const emails = await processPendingEmails();
  let sessions_purged = 0;
  try {
    sessions_purged = await purgeExpiredSessions();
  } catch {
    /* housekeeping is best-effort */
  }
  return { state, emails, sessions_purged };
}
