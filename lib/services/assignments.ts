import { randomUUID } from "node:crypto";
import { withSystem, type Queryable } from "../db";
import { AppError, toAppError } from "../errors";
import { generateDerangement, validateAssignmentSet, type AssignmentPair, type ParticipantRef } from "../assignment";
import { audit, isUuid, lockEvent, requireOrganiser } from "./common";
import { tickDatabase } from "./tick";

export interface GenerationResult {
  run_number: number;
  participant_count: number;
  kind: "INITIAL" | "RECOVERY";
}

async function registeredParticipants(q: Queryable, eventId: string): Promise<ParticipantRef[]> {
  const r = await q.query<{ id: string; name: string }>(
    "select id, name from participants where event_id = $1 and status = 'REGISTERED' order by created_at, id",
    [eventId]
  );
  return r.rows;
}

async function recordFailure(eventId: string, actorId: string, kind: "INITIAL" | "RECOVERY", reason: string) {
  try {
    await withSystem(async (q) => {
      await q.query("select fn_record_generation_failure($1,$2,$3,$4,$5)", [
        eventId,
        actorId,
        randomUUID(),
        kind,
        reason.slice(0, 400),
      ]);
    });
  } catch {
    /* failure bookkeeping must never mask the original error */
  }
}

function buildPairs(participants: ParticipantRef[]): AssignmentPair[] {
  if (participants.length < 3) throw new Error("TOO_FEW_PARTICIPANTS");
  // Attempt loop: draw a fresh derangement and validate the complete set before it ever touches the database.
  let lastReason = "ASSIGNMENT_ENGINE_FAILED";
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const pairs = generateDerangement(participants);
      const check = validateAssignmentSet(participants, pairs);
      if (check.ok) return pairs;
      lastReason = check.errors.join(",");
    } catch (e) {
      lastReason = (e as Error).message;
    }
  }
  throw new Error(lastReason);
}

/**
 * Initial draw. Requires registration to be closed, at least three registered
 * participants, and no previous assignment set. The database function re-validates
 * every invariant and saves the full set in one transaction.
 */
export async function generateAssignments(actorId: string, eventId: string): Promise<GenerationResult> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  await tickDatabase();

  const participants = await withSystem(async (q) => {
    const ev = await lockEvent(q, eventId);
    requireOrganiser(ev, actorId);
    if (ev.status === "CANCELLED") throw new AppError("EVENT_CANCELLED");
    if (ev.assignments_locked_at || ev.assignments_generated_at) throw new AppError("ASSIGNMENTS_LOCKED");
    if (ev.status !== "REGISTRATION_CLOSED") throw new AppError("REGISTRATION_NOT_CLOSED");
    const parts = await registeredParticipants(q, eventId);
    const min = Math.max(3, Number(ev.min_participants));
    if (parts.length < min) {
      throw new AppError("TOO_FEW_PARTICIPANTS", `At least ${min} registered participants are needed.`);
    }
    return parts;
  });

  let pairs: AssignmentPair[];
  try {
    pairs = buildPairs(participants);
  } catch (e) {
    await recordFailure(eventId, actorId, "INITIAL", (e as Error).message);
    throw new AppError("ASSIGNMENT_ENGINE_FAILED");
  }

  const runId = randomUUID();
  try {
    const result = await withSystem(async (q) => {
      const r = await q.query<{ r: GenerationResult }>("select fn_generate_assignments($1,$2,$3::jsonb,$4,$5) as r", [
        eventId,
        actorId,
        JSON.stringify(pairs),
        runId,
        "INITIAL",
      ]);
      return r.rows[0].r;
    });
    return result;
  } catch (e) {
    const mapped = toAppError(e);
    if (mapped.code === "ASSIGNMENTS_LOCKED" || mapped.code === "REGISTRATION_NOT_CLOSED" || mapped.code === "EVENT_CANCELLED" || mapped.code === "TOO_FEW_PARTICIPANTS" || mapped.code === "PARTICIPANT_SET_MISMATCH" || mapped.code === "FORBIDDEN" || mapped.code === "EVENT_NOT_FOUND") {
      throw mapped;
    }
    // Unique-constraint races or unexpected database errors never leave partial assignments behind.
    await recordFailure(eventId, actorId, "INITIAL", mapped.code);
    throw new AppError("ASSIGNMENT_ENGINE_FAILED");
  }
}

/**
 * Controlled recovery: only after a participant withdrew and only while the
 * event is still in ASSIGNED (nobody has written or submitted a letter, and
 * nothing has been delivered). The caller must pass an explicit confirmation.
 */
export async function recoverAssignments(actorId: string, eventId: string, raw: unknown): Promise<GenerationResult> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  const confirm = Boolean(raw && typeof raw === "object" && (raw as Record<string, unknown>).confirm === true);
  if (!confirm) throw new AppError("RECOVERY_NOT_ALLOWED", "Please confirm that you want to redraw names.");

  await tickDatabase();

  const participants = await withSystem(async (q) => {
    const ev = await lockEvent(q, eventId);
    requireOrganiser(ev, actorId);
    if (ev.status === "CANCELLED") throw new AppError("EVENT_CANCELLED");
    if (ev.assignments_generated_at == null) throw new AppError("NO_ASSIGNMENTS");
    if (ev.status !== "ASSIGNED") throw new AppError("RECOVERY_NOT_ALLOWED");
    const written = await q.query(
      "select 1 from messages where event_id = $1 and (status = 'SUBMITTED' or btrim(content) <> '') limit 1",
      [eventId]
    );
    if (written.rows.length > 0) throw new AppError("RECOVERY_LOCKED_MESSAGES_EXIST");
    const delivered = await q.query("select 1 from deliveries where event_id = $1 limit 1", [eventId]);
    if (delivered.rows.length > 0) throw new AppError("RECOVERY_LOCKED_DELIVERIES_EXIST");
    const withdrawn = await q.query<{ n: number }>(
      "select count(*)::int as n from participants where event_id = $1 and status = 'WITHDRAWN'",
      [eventId]
    );
    if (Number(withdrawn.rows[0]?.n ?? 0) < 1) {
      throw new AppError("RECOVERY_NOT_ALLOWED", "Nobody has withdrawn, so there is no reason to redraw names.");
    }
    const parts = await registeredParticipants(q, eventId);
    const min = Math.max(3, Number(ev.min_participants));
    if (parts.length < min) {
      throw new AppError("TOO_FEW_PARTICIPANTS", `At least ${min} registered participants are needed.`);
    }
    return parts;
  });

  let pairs: AssignmentPair[];
  try {
    pairs = buildPairs(participants);
  } catch (e) {
    await recordFailure(eventId, actorId, "RECOVERY", (e as Error).message);
    throw new AppError("ASSIGNMENT_ENGINE_FAILED");
  }

  const runId = randomUUID();
  try {
    const result = await withSystem(async (q) => {
      const r = await q.query<{ r: GenerationResult }>("select fn_generate_assignments($1,$2,$3::jsonb,$4,$5) as r", [
        eventId,
        actorId,
        JSON.stringify(pairs),
        runId,
        "RECOVERY",
      ]);
      return r.rows[0].r;
    });
    return result;
  } catch (e) {
    const mapped = toAppError(e);
    if (mapped.code.startsWith("RECOVERY_") || mapped.code === "TOO_FEW_PARTICIPANTS" || mapped.code === "PARTICIPANT_SET_MISMATCH" || mapped.code === "FORBIDDEN" || mapped.code === "EVENT_NOT_FOUND" || mapped.code === "EVENT_CANCELLED") {
      throw mapped;
    }
    await recordFailure(eventId, actorId, "RECOVERY", mapped.code);
    throw new AppError("ASSIGNMENT_ENGINE_FAILED");
  }
}

/** Manual release by the organiser, followed by idempotent notification sending. */
export async function releaseEventNow(actorId: string, eventId: string) {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  await tickDatabase();
  let result: unknown;
  try {
    result = await withSystem(async (q) => {
      const r = await q.query<{ r: unknown }>("select fn_release_event($1,$2) as r", [eventId, actorId]);
      return r.rows[0].r;
    });
  } catch (e) {
    throw toAppError(e);
  }
  const { processPendingEmails } = await import("./tick");
  const emails = await processPendingEmails();
  return { delivery: result, emails };
}

// Re-exported so admin services can append a single audit entry after an action.
export { audit };
