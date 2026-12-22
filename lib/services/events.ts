import { withSystem, type Queryable } from "../db";
import { AppError, toAppError } from "../errors";
import { eventInputSchema, eventUpdateSchema, firstIssue, type EventInput } from "../validation";
import { isValidTimezone, parseEventInstant, iso } from "../deadlines";
import type { EventStatus } from "../state";
import type {
  AdminCountsDTO,
  AdminEventView,
  AdminParticipantDTO,
  EventDTO,
  GenerationDTO,
  InvitationDTO,
  NotificationRowDTO,
  OrganiserEventListItem,
} from "../types";
import { processPendingEmails, tickDatabase } from "./tick";
import { mapInvitationRow } from "./participants";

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

function parseDate(value: string, tz: string, label: string): Date {
  try {
    return parseEventInstant(value, tz);
  } catch (e) {
    const code = (e as Error).message === "INVALID_TIMEZONE" ? "INVALID_TIMEZONE" : "INVALID_DATE";
    throw new AppError(code, `Enter a valid ${label}.`);
  }
}

export async function createEvent(userId: string, raw: unknown): Promise<EventDTO> {
  const parsed = eventInputSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("INVALID_INPUT", firstIssue(parsed.error));
  const input = parsed.data;
  if (!isValidTimezone(input.timezone)) throw new AppError("INVALID_TIMEZONE");
  const open = parseDate(input.registration_open_at, input.timezone, "registration opening date and time");
  const close = parseDate(input.registration_close_at, input.timezone, "registration closing date and time");
  const deadline = parseDate(input.submission_deadline, input.timezone, "submission deadline");
  const delivery = parseDate(input.delivery_at, input.timezone, "delivery date and time");
  const now = new Date();
  if (close.getTime() <= now.getTime()) throw new AppError("INVALID_DATE", "Registration must close in the future.");
  if (open.getTime() >= close.getTime()) throw new AppError("INVALID_DATE", "Registration must close after it opens.");
  if (close.getTime() > deadline.getTime())
    throw new AppError("INVALID_DATE", "The submission deadline must be on or after registration closes.");
  if (deadline.getTime() > delivery.getTime())
    throw new AppError("INVALID_DATE", "The delivery time must be on or after the submission deadline.");

  const status: EventStatus = open.getTime() <= now.getTime() ? "REGISTRATION_OPEN" : "DRAFT";
  return withSystem(async (q) => {
    const res = await q.query<Record<string, any>>(
      `insert into events(name, description, welcome_message, organiser_id,
        registration_open_at, registration_close_at, submission_deadline, delivery_at,
        timezone, status, identity_reveal_enabled, min_participants, max_message_length)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       returning *`,
      [
        input.name,
        input.description ?? "",
        input.welcome_message ?? "",
        userId,
        open,
        close,
        deadline,
        delivery,
        input.timezone,
        status,
        Boolean(input.identity_reveal_enabled),
        input.min_participants ?? 3,
        input.max_message_length ?? 4000,
      ]
    );
    const ev = res.rows[0];
    await audit(q, ev.id, userId, "EVENT_CREATED", "event", ev.id, { name: ev.name });
    return mapEventRow(ev);
  });
}

export async function updateEvent(userId: string, eventId: string, raw: unknown): Promise<EventDTO> {
  const parsed = eventUpdateSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("INVALID_INPUT", firstIssue(parsed.error));
  const patch = parsed.data;
  if (Object.keys(patch).length === 0) throw new AppError("INVALID_INPUT", "Nothing to update.");

  return withSystem(async (q) => {
    const row = await lockEvent(q, eventId);
    requireOrganiser(row, userId);
    const cur = mapEventRow(row);
    if (cur.status === "CANCELLED" || cur.status === "COMPLETED" || cur.archived_at) {
      throw new AppError("EVENT_NOT_EDITABLE");
    }
    const now = new Date();
    const tz = patch.timezone ?? cur.timezone;
    if (patch.timezone !== undefined && !isValidTimezone(tz)) throw new AppError("INVALID_TIMEZONE");

    const finalOpen =
      patch.registration_open_at !== undefined
        ? parseDate(patch.registration_open_at, tz, "registration opening date and time")
        : new Date(cur.registration_open_at);
    const finalClose =
      patch.registration_close_at !== undefined
        ? parseDate(patch.registration_close_at, tz, "registration closing date and time")
        : new Date(cur.registration_close_at);
    const finalDeadline =
      patch.submission_deadline !== undefined
        ? parseDate(patch.submission_deadline, tz, "submission deadline")
        : new Date(cur.submission_deadline);
    const finalDelivery =
      patch.delivery_at !== undefined
        ? parseDate(patch.delivery_at, tz, "delivery date and time")
        : new Date(cur.delivery_at);
    const finalMin = patch.min_participants ?? cur.min_participants;
    const finalMaxLen = patch.max_message_length ?? cur.max_message_length;
    const finalReveal = patch.identity_reveal_enabled ?? cur.identity_reveal_enabled;
    const finalName = patch.name !== undefined ? patch.name.trim() : cur.name;
    const finalDesc = patch.description !== undefined ? patch.description : cur.description;
    const finalWelcome = patch.welcome_message !== undefined ? patch.welcome_message : cur.welcome_message;

    const assignmentsExist = cur.assignments_generated_at !== null;
    const releasedOrDelivered = cur.released_at !== null || cur.status === "DELIVERED";
    const registrationChanged =
      tz !== cur.timezone ||
      finalOpen.getTime() !== new Date(cur.registration_open_at).getTime() ||
      finalClose.getTime() !== new Date(cur.registration_close_at).getTime() ||
      finalMin !== cur.min_participants;
    const deadlineChanged = finalDeadline.getTime() !== new Date(cur.submission_deadline).getTime();
    const deliveryChanged = finalDelivery.getTime() !== new Date(cur.delivery_at).getTime();
    const maxLenChanged = finalMaxLen !== cur.max_message_length;

    if (registrationChanged) {
      if (assignmentsExist) throw new AppError("REGISTRATION_LOCKED");
      if (finalClose.getTime() <= now.getTime())
        throw new AppError("INVALID_DATE", "Registration must close in the future.");
      if (finalOpen.getTime() >= finalClose.getTime())
        throw new AppError("INVALID_DATE", "Registration must close after it opens.");
    }
    if (deadlineChanged) {
      if (releasedOrDelivered) throw new AppError("EVENT_NOT_EDITABLE", "The submission deadline can't change after release.");
      if (finalDeadline.getTime() <= now.getTime()) throw new AppError("DEADLINE_PASSED");
      if (finalDeadline.getTime() > finalDelivery.getTime()) throw new AppError("DEADLINE_AFTER_DELIVERY");
    }
    if (!assignmentsExist && finalClose.getTime() > finalDeadline.getTime()) {
      throw new AppError("INVALID_DATE", "The submission deadline must be on or after registration closes.");
    }
    if (deliveryChanged) {
      if (releasedOrDelivered) throw new AppError("EVENT_NOT_EDITABLE", "The delivery time can't change after release.");
      if (finalDelivery.getTime() < finalDeadline.getTime()) throw new AppError("DEADLINE_AFTER_DELIVERY");
      if (finalDelivery.getTime() <= now.getTime())
        throw new AppError("INVALID_DATE", "The delivery time must be in the future.");
    }
    if (maxLenChanged) {
      if (cur.status === "DELIVERED") throw new AppError("EVENT_NOT_EDITABLE");
      const m = await q.query<{ m: number }>(
        "select coalesce(max(char_length(content)), 0)::int as m from messages where event_id = $1",
        [eventId]
      );
      if (Number(m.rows[0]?.m || 0) > finalMaxLen) {
        throw new AppError("INVALID_INPUT", "A letter already written is longer than that limit.");
      }
    }

    let nextStatus: EventStatus = cur.status;
    if (!assignmentsExist) {
      if (nextStatus === "DRAFT" && finalOpen.getTime() <= now.getTime() && now.getTime() < finalClose.getTime()) {
        nextStatus = "REGISTRATION_OPEN";
      } else if (nextStatus === "REGISTRATION_OPEN" && now.getTime() >= finalClose.getTime()) {
        nextStatus = "REGISTRATION_CLOSED";
      } else if (nextStatus === "REGISTRATION_CLOSED" && finalOpen.getTime() <= now.getTime() && now.getTime() < finalClose.getTime()) {
        nextStatus = "REGISTRATION_OPEN";
      }
    } else if (deadlineChanged && cur.status === "READY_FOR_DELIVERY" && finalDeadline.getTime() > now.getTime()) {
      nextStatus = "MESSAGE_SUBMISSION";
    } else if (cur.status === "MESSAGE_SUBMISSION" && now.getTime() >= finalDeadline.getTime()) {
      nextStatus = "READY_FOR_DELIVERY";
    }

    const changedKeys = Object.keys(patch);
    const res = await q.query<Record<string, any>>(
      `update events set name=$2, description=$3, welcome_message=$4,
         registration_open_at=$5, registration_close_at=$6, submission_deadline=$7, delivery_at=$8,
         timezone=$9, status=$10, identity_reveal_enabled=$11, min_participants=$12, max_message_length=$13,
         updated_at=now()
       where id=$1 returning *`,
      [
        eventId,
        finalName,
        finalDesc,
        finalWelcome,
        finalOpen,
        finalClose,
        finalDeadline,
        finalDelivery,
        tz,
        nextStatus,
        finalReveal,
        finalMin,
        finalMaxLen,
      ]
    );
    await audit(q, eventId, userId, "EVENT_UPDATED", "event", eventId, { keys: changedKeys });
    return mapEventRow(res.rows[0]);
  });
}

export async function publishEvent(userId: string, eventId: string): Promise<EventDTO> {
  return withSystem(async (q) => {
    const row = await lockEvent(q, eventId);
    requireOrganiser(row, userId);
    if (row.status === "REGISTRATION_OPEN") return mapEventRow(row);
    if (row.assignments_generated_at || !["DRAFT", "REGISTRATION_CLOSED"].includes(row.status)) {
      throw new AppError("EVENT_NOT_EDITABLE", "Registration can't be opened at this stage of the event.");
    }
    const now = new Date();
    if (new Date(row.registration_close_at).getTime() <= now.getTime()) {
      throw new AppError("REGISTRATION_CLOSED", "Registration has already closed. Extend the closing date in settings first.");
    }
    const openAt = new Date(row.registration_open_at).getTime() < now.getTime() ? row.registration_open_at : now;
    const res = await q.query<Record<string, any>>(
      "update events set status='REGISTRATION_OPEN', registration_open_at=$2, updated_at=now() where id=$1 returning *",
      [eventId, openAt]
    );
    await audit(q, eventId, userId, "REGISTRATION_OPENED", "event", eventId);
    return mapEventRow(res.rows[0]);
  });
}

export async function closeRegistration(userId: string, eventId: string): Promise<EventDTO> {
  return withSystem(async (q) => {
    const row = await lockEvent(q, eventId);
    requireOrganiser(row, userId);
    if (row.status === "REGISTRATION_CLOSED" || row.assignments_generated_at) return mapEventRow(row);
    if (row.status !== "REGISTRATION_OPEN") throw new AppError("REGISTRATION_NOT_OPEN");
    const res = await q.query<Record<string, any>>(
      "update events set status='REGISTRATION_CLOSED', updated_at=now() where id=$1 returning *",
      [eventId]
    );
    await audit(q, eventId, userId, "REGISTRATION_CLOSED", "event", eventId);
    return mapEventRow(res.rows[0]);
  });
}

export async function cancelEvent(userId: string, eventId: string): Promise<EventDTO> {
  return withSystem(async (q) => {
    const row = await lockEvent(q, eventId);
    requireOrganiser(row, userId);
    if (row.status === "CANCELLED") return mapEventRow(row);
    if (row.status === "DELIVERED" || row.status === "COMPLETED") {
      throw new AppError("EVENT_LOCKED", "Letters were already delivered — this event can no longer be cancelled.");
    }
    const res = await q.query<Record<string, any>>(
      "update events set status='CANCELLED', cancelled_at=now(), updated_at=now() where id=$1 returning *",
      [eventId]
    );
    await audit(q, eventId, userId, "EVENT_CANCELLED", "event", eventId);
    return mapEventRow(res.rows[0]);
  });
}

export async function completeEvent(userId: string, eventId: string): Promise<{ status: EventStatus }> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  return withSystem(async (q) => {
    const r = await q.query<{ r: { status: EventStatus } }>("select fn_complete_event($1,$2) as r", [eventId, userId]);
    return r.rows[0].r;
  });
}

export async function archiveEvent(userId: string, eventId: string): Promise<EventDTO> {
  return withSystem(async (q) => {
    const row = await lockEvent(q, eventId);
    requireOrganiser(row, userId);
    if (row.status !== "COMPLETED" && row.status !== "CANCELLED") {
      throw new AppError("EVENT_NOT_EDITABLE", "Only completed or cancelled events can be archived.");
    }
    const res = await q.query<Record<string, any>>(
      "update events set archived_at = coalesce(archived_at, now()), updated_at = now() where id=$1 returning *",
      [eventId]
    );
    await audit(q, eventId, userId, "EVENT_ARCHIVED", "event", eventId);
    return mapEventRow(res.rows[0]);
  });
}

export async function releaseEvent(actorId: string, eventId: string) {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  let result: unknown;
  try {
    result = await withSystem(async (q) => {
      const r = await q.query<{ r: unknown }>("select fn_release_event($1,$2) as r", [eventId, actorId]);
      return r.rows[0].r;
    });
  } catch (e) {
    throw toAppError(e);
  }
  const emails = await processPendingEmails();
  return { delivery: result, emails };
}

export async function listOrganiserEvents(userId: string): Promise<OrganiserEventListItem[]> {
  return withSystem(async (q) => {
    const res = await q.query<Record<string, any>>(
      `select e.*,
        (select count(*) from participants p where p.event_id = e.id and p.status = 'REGISTERED')::int as registered_count,
        (select count(*) from participants p where p.event_id = e.id and p.status = 'INVITED')::int as invited_count,
        (select count(*) from messages m where m.event_id = e.id and m.status = 'SUBMITTED')::int as submitted_count
       from events e
       where e.organiser_id = $1
       order by (e.status in ('COMPLETED','CANCELLED')) asc, e.delivery_at desc`,
      [userId]
    );
    return res.rows.map((r) => ({
      ...mapEventRow(r),
      registered_count: Number(r.registered_count),
      invited_count: Number(r.invited_count),
      submitted_count: Number(r.submitted_count),
    }));
  });
}

export async function getAdminView(userId: string, eventId: string): Promise<AdminEventView> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  await tickDatabase();
  return withSystem(async (q) => {
    const evRow = (await q.query<Record<string, any>>("select * from events where id = $1", [eventId])).rows[0];
    if (!evRow) throw new AppError("EVENT_NOT_FOUND");
    requireOrganiser(evRow, userId);
    const event = mapEventRow(evRow);

    const statsRes = await q.query<{ r: { participants: AdminParticipantDTO[]; counts: AdminCountsDTO } }>(
      "select fn_event_admin_stats($1,$2) as r",
      [eventId, userId]
    );
    const stats = statsRes.rows[0].r;

    const invRows = await q.query<Record<string, any>>(
      "select * from invitations where event_id = $1 order by created_at desc",
      [eventId]
    );
    const invitations: InvitationDTO[] = invRows.rows.map((r) => mapInvitationRow(r));

    const genRows = await q.query<Record<string, any>>(
      "select * from assignment_generations where event_id = $1 order by run_number desc",
      [eventId]
    );
    const generations: GenerationDTO[] = genRows.rows.map((r) => ({
      id: r.id,
      run_number: Number(r.run_number),
      kind: r.kind,
      participant_count: Number(r.participant_count),
      status: r.status,
      failure_reason: r.failure_reason ?? null,
      created_at: iso(r.created_at) ?? "",
    }));

    const notifRows = await q.query<Record<string, any>>(
      `select n.id, n.kind, n.status, n.error, n.created_at, p.name as participant_name
       from notifications n left join participants p on p.id = n.participant_id
       where n.event_id = $1 order by n.created_at desc limit 50`,
      [eventId]
    );
    const notifications: NotificationRowDTO[] = notifRows.rows.map((r) => ({
      id: String(r.id),
      kind: r.kind,
      status: r.status,
      error: r.error ?? null,
      created_at: iso(r.created_at) ?? "",
      participant_name: r.participant_name ?? null,
    }));

    const pending_recovery =
      event.assignments_generated_at !== null && (stats.counts.withdrawn > 0 || event.status === "ASSIGNED" ? stats.counts.withdrawn > 0 : false);

    return {
      event,
      counts: stats.counts,
      participants: stats.participants,
      invitations,
      generations,
      notifications,
      pending_recovery,
    };
  });
}
