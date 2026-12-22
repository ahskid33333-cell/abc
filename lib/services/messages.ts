import { withSystem, withUser } from "../db";
import { AppError, toAppError } from "../errors";
import { firstIssue, messageSchema } from "../validation";
import { iso } from "../deadlines";
import type { LetterDTO, ParticipantViewDTO } from "../types";
import { isUuid } from "./common";
import { tickDatabase } from "./tick";

/**
 * Everything a participant is allowed to know about their own participation.
 * The responder is a SECURITY DEFINER function that only returns data derived
 * from the caller's own participant row — never another participant's message,
 * delivery or the complete assignment mapping.
 */
export async function getParticipantView(eventId: string, userId: string): Promise<ParticipantViewDTO> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  await tickDatabase();
  try {
    const res = await withUser(userId, (q) =>
      q.query<{ r: ParticipantViewDTO }>("select fn_event_participant_view($1,$2) as r", [eventId, userId])
    );
    const view = res.rows[0]?.r;
    if (!view) throw new AppError("NOT_A_PARTICIPANT");
    return view;
  } catch (e) {
    const mapped = toAppError(e);
    if (mapped.code === "FORBIDDEN") throw new AppError("NOT_A_PARTICIPANT");
    throw mapped;
  }
}

export interface SaveMessageResult {
  status: "DRAFT" | "SUBMITTED";
  submitted_at: string | null;
  updated_at: string | null;
  already_submitted: boolean;
}

/** Saves a draft or submits the final letter via the restricted database function. */
export async function saveMessage(eventId: string, userId: string, raw: unknown): Promise<SaveMessageResult> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  const parsed = messageSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("INVALID_INPUT", firstIssue(parsed.error));

  await tickDatabase();
  try {
    const res = await withSystem((q) =>
      q.query<{ r: SaveMessageResult }>("select fn_save_message($1,$2,$3,$4) as r", [
        eventId,
        userId,
        parsed.data.content,
        parsed.data.submit,
      ])
    );
    const out = res.rows[0].r;
    return {
      status: out.status,
      submitted_at: iso(out.submitted_at as unknown as string | Date | null),
      updated_at: iso(out.updated_at as unknown as string | Date | null),
      already_submitted: Boolean(out.already_submitted),
    };
  } catch (e) {
    throw toAppError(e);
  }
}

/** Returns the caller's own delivered letter, or null while nothing is available. */
export async function getMyLetter(eventId: string, userId: string): Promise<LetterDTO | null> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  await tickDatabase();
  const res = await withUser(userId, (q) =>
    q.query<{ r: Record<string, any> | null }>("select fn_get_my_letter($1,$2) as r", [eventId, userId])
  );
  const r = res.rows[0]?.r;
  if (!r) return null;
  return {
    id: r.id,
    content: r.content ?? "",
    delivered_at: iso(r.delivered_at) ?? "",
    read_at: iso(r.read_at),
    event_name: r.event_name ?? "",
    delivery_at: iso(r.delivery_at) ?? "",
  };
}

export async function markLetterRead(eventId: string, userId: string): Promise<{ read_at: string | null }> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  try {
    const res = await withUser(userId, (q) =>
      q.query<{ r: { read_at: string | null } }>("select fn_mark_letter_read($1,$2) as r", [eventId, userId])
    );
    const r = res.rows[0]?.r;
    return { read_at: iso(r?.read_at) };
  } catch (e) {
    throw toAppError(e);
  }
}
