import { withSystem } from "../db";
import { AppError } from "../errors";
import { appUrl, emailProviderConfigured, reminderEmail, sendEmail } from "../email";
import { formatInTimezone, iso } from "../deadlines";
import { audit, isUuid, lockEvent, requireOrganiser } from "./common";
import { tickDatabase } from "./tick";

export interface ReminderSummary {
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  provider_configured: boolean;
}

/**
 * Nudges registered participants who have not submitted yet. Every attempt is
 * recorded in the notifications table. When no email provider is configured the
 * attempts are recorded as SKIPPED and the organiser can still see who is missing.
 */
export async function sendReminders(actorId: string, eventId: string): Promise<ReminderSummary> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  await tickDatabase();

  const info = await withSystem(async (q) => {
    const ev = await lockEvent(q, eventId);
    requireOrganiser(ev, actorId);
    if (ev.status === "CANCELLED") throw new AppError("EVENT_CANCELLED");
    if (ev.assignments_generated_at == null) throw new AppError("NO_ASSIGNMENTS");
    const deadline = new Date(ev.submission_deadline).getTime();
    if (!["ASSIGNED", "MESSAGE_SUBMISSION"].includes(ev.status) || deadline <= Date.now()) {
      throw new AppError("SUBMISSION_CLOSED", "The submission deadline has passed, so reminders are no longer needed.");
    }
    const rows = await q.query<{ id: string; name: string; email: string }>(
      `select p.id, p.name, p.email
         from participants p
         join assignments a on a.event_id = p.event_id and a.giver_id = p.id
         left join messages m on m.assignment_id = a.id
        where p.event_id = $1 and p.status = 'REGISTERED'
          and (m.id is null or m.status = 'DRAFT')
        order by lower(p.name)`,
      [eventId]
    );
    return { ev, pending: rows.rows };
  });

  const configured = emailProviderConfigured();
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const deadlineLabel = formatInTimezone(info.ev.submission_deadline, info.ev.timezone);

  for (const p of info.pending) {
    let status: "SENT" | "FAILED" | "SKIPPED";
    let providerId: string | null = null;
    let error: string | null = null;
    if (!configured) {
      status = "SKIPPED";
      error = "Email provider is not configured";
    } else {
      const link = `${appUrl()}/events/${eventId}/write`;
      const tpl = reminderEmail({
        participantName: p.name,
        eventName: info.ev.name,
        deadline: deadlineLabel,
        link,
      });
      const res = await sendEmail({ to: p.email, ...tpl });
      status = res.status;
      providerId = res.providerId ?? null;
      error = res.error ?? null;
    }
    await withSystem(async (q) => {
      await q.query(
        `insert into notifications(event_id, participant_id, kind, recipient_email, status, provider_message_id, error)
         values ($1,$2,'REMINDER',$3,$4,$5,$6)`,
        [eventId, p.id, p.email, status, providerId, error]
      );
      await audit(q, eventId, actorId, "REMINDER_SENT", "participant", p.id, { status });
    });
    if (status === "SENT") sent += 1;
    else if (status === "FAILED") failed += 1;
    else skipped += 1;
  }

  return { total: info.pending.length, sent, failed, skipped, provider_configured: configured };
}

export { iso };
