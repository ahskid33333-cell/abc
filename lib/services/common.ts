import type { Queryable } from "../db";
import { AppError } from "../errors";
import { parseEventInstant, iso } from "../deadlines";
import type { EventDTO } from "../types";
import type { EventStatus } from "../state";

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function mapEventRow(r: Record<string, any>): EventDTO {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? "",
    welcome_message: r.welcome_message ?? "",
    organiser_id: r.organiser_id,
    registration_open_at: iso(r.registration_open_at)!,
    registration_close_at: iso(r.registration_close_at)!,
    submission_deadline: iso(r.submission_deadline)!,
    delivery_at: iso(r.delivery_at)!,
    timezone: r.timezone,
    status: r.status as EventStatus,
    identity_reveal_enabled: Boolean(r.identity_reveal_enabled),
    min_participants: Number(r.min_participants),
    max_message_length: Number(r.max_message_length),
    assignments_generated_at: iso(r.assignments_generated_at),
    assignments_locked_at: iso(r.assignments_locked_at),
    released_at: iso(r.released_at),
    delivered_at: iso(r.delivered_at),
    completed_at: iso(r.completed_at),
    cancelled_at: iso(r.cancelled_at),
    archived_at: iso(r.archived_at),
    created_at: iso(r.created_at) ?? "",
    updated_at: iso(r.updated_at) ?? "",
  };
}

export async function audit(
  q: Queryable,
  eventId: string | null,
  actorUserId: string | null,
  action: string,
  targetType: string | null,
  targetId: string | null,
  metadata: Record<string, unknown> = {}
) {
  await q.query(
    `insert into audit_events(event_id, actor_user_id, action, target_type, target_id, metadata)
     values ($1,$2,$3,$4,$5,$6::jsonb)`,
    [eventId, actorUserId, action, targetType, targetId, JSON.stringify(metadata)]
  );
}

export async function lockEvent(q: Queryable, eventId: string): Promise<Record<string, any>> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  const res = await q.query<Record<string, any>>("select * from events where id = $1 for update", [eventId]);
  if (!res.rows[0]) throw new AppError("EVENT_NOT_FOUND");
  return res.rows[0];
}

export function requireOrganiser(ev: Record<string, any>, userId: string) {
  if (ev.organiser_id !== userId) throw new AppError("NOT_ORGANISER");
}

export function parseDate(value: string, tz: string, label: string): Date {
  try {
    return parseEventInstant(value, tz);
  } catch (e) {
    const code = (e as Error).message === "INVALID_TIMEZONE" ? "INVALID_TIMEZONE" : "INVALID_DATE";
    throw new AppError(code, `Enter a valid ${label}.`);
  }
}
