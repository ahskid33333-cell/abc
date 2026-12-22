import { withSystem, type Queryable } from "../db";
import { AppError, toAppError } from "../errors";
import {
  emailField,
  firstIssue,
  inviteSchema,
  joinSchema,
  participantInputSchema,
  normalizeEmail,
} from "../validation";
import { appUrl, invitationEmail, sendEmail, type EmailResult } from "../email";
import { audit, isUuid, lockEvent, requireOrganiser } from "./common";
import { newInvitationToken, insertSession, insertUser, authenticatePassword, hashPassword } from "../auth";
import type { InvitationDTO } from "../types";
import type { SessionUser } from "../auth";
import { tickDatabase } from "./tick";

const INVITATION_TTL_DAYS = 14;

export function mapInvitationRow(r: Record<string, any>): InvitationDTO {
  const revoked = r.revoked_at !== null && r.revoked_at !== undefined;
  const expires = r.expires_at ? new Date(r.expires_at).getTime() : 0;
  const state: InvitationDTO["state"] = revoked ? "REVOKED" : expires <= Date.now() ? "EXPIRED" : "ACTIVE";
  return {
    id: r.id,
    event_id: r.event_id,
    token: r.token,
    link_path: `/join/${r.token}`,
    invited_email: r.invited_email ?? null,
    created_at: r.created_at ? new Date(r.created_at).toISOString() : null,
    expires_at: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    revoked_at: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
    uses: Number(r.uses || 0),
    state,
  };
}

async function requireManagedEvent(q: Queryable, eventId: string, userId: string) {
  const ev = await lockEvent(q, eventId);
  requireOrganiser(ev, userId);
  return ev;
}

function registrationBlocked(ev: Record<string, any>): void {
  if (ev.status === "CANCELLED") throw new AppError("EVENT_CANCELLED");
  if (ev.assignments_generated_at) {
    throw new AppError("REGISTRATION_CLOSED", "Registration is closed — assignments have already been made.");
  }
  if (ev.status !== "REGISTRATION_OPEN") {
    throw new AppError("REGISTRATION_NOT_OPEN");
  }
  const now = Date.now();
  if (now < new Date(ev.registration_open_at).getTime()) throw new AppError("REGISTRATION_NOT_OPEN");
  if (now >= new Date(ev.registration_close_at).getTime()) throw new AppError("REGISTRATION_CLOSED");
}

async function insertInvitation(
  q: Queryable,
  eventId: string,
  userId: string,
  invitedEmail: string | null
): Promise<Record<string, any>> {
  const token = newInvitationToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const res = await q.query<Record<string, any>>(
    `insert into invitations(event_id, token, invited_email, invited_email_normalized, created_by, expires_at)
     values ($1,$2,$3,$4,$5,$6) returning *`,
    [eventId, token, invitedEmail, invitedEmail ? normalizeEmail(invitedEmail) : null, userId, expiresAt]
  );
  return res.rows[0];
}

export interface CreateInvitationResult {
  invitation: InvitationDTO;
  email: EmailResult;
  participant: { id: string; name: string; email: string; status: string } | null;
}

/** Creates a shareable invitation link (optionally bound to an email and emailed). */
export async function createInvitation(userId: string, eventId: string, raw: unknown): Promise<CreateInvitationResult> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  const parsed = inviteSchema.safeParse(raw || {});
  if (!parsed.success) throw new AppError("INVALID_INPUT", firstIssue(parsed.error));
  const email = parsed.data.email ? parsed.data.email.trim() : null;

  return withSystem(async (q) => {
    const ev = await requireManagedEvent(q, eventId, userId);
    registrationBlocked(ev);

    let participant: CreateInvitationResult["participant"] = null;
    if (email) {
      const norm = normalizeEmail(email);
      const existing = await q.query<Record<string, any>>(
        "select * from participants where event_id = $1 and email_normalized = $2",
        [eventId, norm]
      );
      const row = existing.rows[0];
      if (row && row.status === "REGISTERED") throw new AppError("DUPLICATE_EMAIL");
      if (!row) {
        const inserted = await q.query<Record<string, any>>(
          `insert into participants(event_id, name, email, email_normalized, status)
           values ($1,$2,$3,$4,'INVITED') returning *`,
          [eventId, email.split("@")[0].slice(0, 120), email, norm]
        );
        participant = {
          id: inserted.rows[0].id,
          name: inserted.rows[0].name,
          email: inserted.rows[0].email,
          status: inserted.rows[0].status,
        };
      } else {
        participant = { id: row.id, name: row.name, email: row.email, status: row.status };
      }
    }

    const inv = await insertInvitation(q, eventId, userId, email);
    const link = `${appUrl()}${mapInvitationRow(inv).link_path}`;
    let emailResult: EmailResult = { status: "SKIPPED" };
    if (email && parsed.data.send_email) {
      const organiser = await q.query<{ name: string }>("select name from users where id = $1", [userId]);
      emailResult = await sendEmail({
        to: email,
        ...invitationEmail({ eventName: ev.name, organiserName: organiser.rows[0]?.name || "Your organiser", link }),
      });
    }
    await q.query(
      `insert into notifications(event_id, participant_id, kind, status, error)
       values ($1,$2,'INVITATION',$3,$4)`,
      [eventId, participant?.id ?? null, email ? emailResult.status : "SKIPPED", emailResult.error ?? null]
    );
    await audit(q, eventId, userId, "INVITATION_CREATED", "invitation", inv.id, { email_bound: Boolean(email) });
    return { invitation: mapInvitationRow(inv), email: emailResult, participant };
  });
}

export async function revokeInvitation(userId: string, eventId: string, invitationId: string): Promise<InvitationDTO> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  if (!isUuid(invitationId)) throw new AppError("NOT_FOUND");
  return withSystem(async (q) => {
    await requireManagedEvent(q, eventId, userId);
    const res = await q.query<Record<string, any>>(
      "update invitations set revoked_at = coalesce(revoked_at, now()) where id = $1 and event_id = $2 returning *",
      [invitationId, eventId]
    );
    if (!res.rows[0]) throw new AppError("NOT_FOUND");
    await audit(q, eventId, userId, "INVITATION_REVOKED", "invitation", invitationId);
    return mapInvitationRow(res.rows[0]);
  });
}

export interface AddParticipantResult {
  participant: { id: string; name: string; email: string; status: string };
  invitation: InvitationDTO | null;
  email: EmailResult;
}

/** Manual add by the organiser: creates an invited participant plus a personal join link. */
export async function addParticipant(userId: string, eventId: string, raw: unknown): Promise<AddParticipantResult> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  const parsed = participantInputSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("INVALID_INPUT", firstIssue(parsed.error));
  const name = parsed.data.name.trim();
  const email = parsed.data.email.trim();
  const norm = normalizeEmail(email);
  const sendInvite = Boolean((raw as Record<string, unknown>)?.send_email);

  return withSystem(async (q) => {
    const ev = await requireManagedEvent(q, eventId, userId);
    registrationBlocked(ev);
    const dup = await q.query("select 1 from participants where event_id = $1 and email_normalized = $2", [eventId, norm]);
    if (dup.rows.length) throw new AppError("DUPLICATE_EMAIL", "That email is already on the participant list.");

    const ins = await q.query<Record<string, any>>(
      `insert into participants(event_id, name, email, email_normalized, status)
       values ($1,$2,$3,$4,'INVITED') returning *`,
      [eventId, name, email, norm]
    );
    const inv = await insertInvitation(q, eventId, userId, email);
    await q.query("update participants set invitation_id = $2 where id = $1", [ins.rows[0].id, inv.id]);

    let emailResult: EmailResult = { status: "SKIPPED" };
    if (sendInvite) {
      const organiser = await q.query<{ name: string }>("select name from users where id = $1", [userId]);
      const link = `${appUrl()}${mapInvitationRow(inv).link_path}`;
      emailResult = await sendEmail({
        to: email,
        ...invitationEmail({ eventName: ev.name, organiserName: organiser.rows[0]?.name || "Your organiser", link }),
      });
      await q.query(
        `insert into notifications(event_id, participant_id, kind, status, error)
         values ($1,$2,'INVITATION',$3,$4)`,
        [eventId, ins.rows[0].id, emailResult.status, emailResult.error ?? null]
      );
    }
    await audit(q, eventId, userId, "PARTICIPANT_ADDED", "participant", ins.rows[0].id);
    return {
      participant: {
        id: ins.rows[0].id,
        name: ins.rows[0].name,
        email: ins.rows[0].email,
        status: ins.rows[0].status,
      },
      invitation: mapInvitationRow({ ...inv, invited_email: email }),
      email: emailResult,
    };
  });
}

/** Remove a participant — only permitted before assignments are generated. */
export async function removeParticipant(userId: string, eventId: string, participantId: string): Promise<void> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  if (!isUuid(participantId)) throw new AppError("PARTICIPANT_NOT_FOUND");
  return withSystem(async (q) => {
    const ev = await requireManagedEvent(q, eventId, userId);
    if (ev.status === "CANCELLED") throw new AppError("EVENT_CANCELLED");
    if (ev.assignments_generated_at) {
      throw new AppError(
        "USE_REMOVE_BEFORE_ASSIGNMENTS",
        "Assignments already exist. Use the withdrawal workflow instead of removing this participant."
      );
    }
    if (ev.status === "DELIVERED" || ev.status === "COMPLETED") throw new AppError("EVENT_LOCKED");
    const res = await q.query<Record<string, any>>(
      "delete from participants where id = $1 and event_id = $2 returning *",
      [participantId, eventId]
    );
    if (!res.rows[0]) throw new AppError("PARTICIPANT_NOT_FOUND");
    await q.query("delete from notifications where participant_id = $1", [participantId]);
    await audit(q, eventId, userId, "PARTICIPANT_REMOVED", "participant", participantId, {
      email: res.rows[0].email,
    });
  });
}

/**
 * Controlled withdrawal after assignments: marks the participant WITHDRAWN and
 * flags that the assignment set needs explicit organiser recovery. Never
 * silently regenerates assignments.
 */
export async function withdrawParticipant(
  userId: string,
  eventId: string,
  participantId: string
): Promise<{ status: string; requires_regeneration: boolean }> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  if (!isUuid(participantId)) throw new AppError("PARTICIPANT_NOT_FOUND");
  try {
    return await withSystem(async (q) => {
      const r = await q.query<{ r: { status: string; requires_regeneration: boolean } }>(
        "select fn_withdraw_participant($1,$2,$3) as r",
        [eventId, userId, participantId]
      );
      return r.rows[0].r;
    });
  } catch (e) {
    throw toAppError(e);
  }
}

/** A participant can step out on their own only before assignments exist. */
export async function withdrawOwnParticipation(userId: string, eventId: string): Promise<{ status: string }> {
  if (!isUuid(eventId)) throw new AppError("EVENT_NOT_FOUND");
  return withSystem(async (q) => {
    const evRes = await q.query<Record<string, any>>("select * from events where id = $1 for update", [eventId]);
    const ev = evRes.rows[0];
    if (!ev) throw new AppError("EVENT_NOT_FOUND");
    if (ev.status === "CANCELLED") throw new AppError("EVENT_CANCELLED");
    if (ev.status === "DELIVERED" || ev.status === "COMPLETED") throw new AppError("EVENT_LOCKED");
    const part = await q.query<Record<string, any>>(
      "select * from participants where event_id = $1 and user_id = $2 and status = 'REGISTERED'",
      [eventId, userId]
    );
    if (!part.rows[0]) throw new AppError("NOT_A_PARTICIPANT");
    if (ev.assignments_generated_at) {
      throw new AppError(
        "WITHDRAWAL_NOT_ALLOWED",
        "Assignments have already been made. Ask your organiser to withdraw you from the event."
      );
    }
    await q.query(
      "update participants set status = 'WITHDRAWN', withdrawn_at = now(), updated_at = now() where id = $1",
      [part.rows[0].id]
    );
    await audit(q, eventId, userId, "PARTICIPANT_WITHDREW_SELF", "participant", part.rows[0].id);
    return { status: "WITHDRAWN" };
  });
}

export interface InvitationInfo {
  valid: boolean;
  state: "ACTIVE" | "EXPIRED" | "REVOKED" | "INVALID";
  event: {
    id: string;
    name: string;
    description: string;
    welcome_message: string;
    timezone: string;
    registration_open_at: string;
    registration_close_at: string;
    submission_deadline: string;
    delivery_at: string;
    organiser_name: string;
  } | null;
  invited_email: string | null;
  registration_open: boolean;
  reason: string | null;
}

/** Public invitation lookup — reveals only the event's welcoming details. */
export async function getInvitationInfo(token: string): Promise<InvitationInfo> {
  await tickDatabase();
  if (!token || token.length < 20 || token.length > 128) {
    return { valid: false, state: "INVALID", event: null, invited_email: null, registration_open: false, reason: "INVITE_INVALID" };
  }
  const row = await withSystem(async (q) => {
    const res = await q.query<Record<string, any>>(
      `select i.*, e.id as e_id, e.name as e_name, e.description as e_description,
              e.welcome_message as e_welcome, e.timezone as e_timezone, e.status as e_status,
              e.registration_open_at, e.registration_close_at, e.submission_deadline, e.delivery_at,
              e.cancelled_at, e.assignments_generated_at, u.name as organiser_name
       from invitations i
       join events e on e.id = i.event_id
       join users u on u.id = e.organiser_id
       where i.token = $1`,
      [token]
    );
    return res.rows[0] || null;
  });
  if (!row) {
    return { valid: false, state: "INVALID", event: null, invited_email: null, registration_open: false, reason: "INVITE_INVALID" };
  }
  const inv = mapInvitationRow(row);
  const now = Date.now();
  let reason: string | null = null;
  if (inv.state === "REVOKED") reason = "INVITE_REVOKED";
  else if (inv.state === "EXPIRED") reason = "INVITE_EXPIRED";
  else if (row.e_status === "CANCELLED") reason = "EVENT_CANCELLED";
  else if (row.assignments_generated_at) reason = "REGISTRATION_CLOSED";
  else if (row.e_status === "DRAFT" || now < new Date(row.registration_open_at).getTime()) reason = "REGISTRATION_NOT_OPEN";
  else if (row.e_status !== "REGISTRATION_OPEN" || now >= new Date(row.registration_close_at).getTime())
    reason = "REGISTRATION_CLOSED";

  return {
    valid: reason === null,
    state: inv.state,
    invited_email: row.invited_email ?? null,
    registration_open: reason === null,
    reason,
    event: {
      id: row.e_id,
      name: row.e_name,
      description: row.e_description ?? "",
      welcome_message: row.e_welcome ?? "",
      timezone: row.e_timezone,
      registration_open_at: new Date(row.registration_open_at).toISOString(),
      registration_close_at: new Date(row.registration_close_at).toISOString(),
      submission_deadline: new Date(row.submission_deadline).toISOString(),
      delivery_at: new Date(row.delivery_at).toISOString(),
      organiser_name: row.organiser_name,
    },
  };
}

export interface JoinResult {
  user: SessionUser;
  sessionToken: string;
  event_id: string;
  event_name: string;
  participant_id: string;
}

/**
 * Joins an event through a valid invitation. Creates the account if needed,
 * authenticates returning accounts, enforces one registration per email per
 * event, and binds the invitation's reserved email when present.
 */
export async function joinViaInvitation(
  token: string,
  raw: unknown,
  userAgent?: string
): Promise<JoinResult> {
  if (!token || token.length < 20 || token.length > 128) throw new AppError("INVITE_INVALID");
  const parsed = joinSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("INVALID_INPUT", firstIssue(parsed.error));
  const name = parsed.data.name.trim();
  const email = parsed.data.email.trim();
  const norm = normalizeEmail(email);
  const mode = parsed.data.mode;
  const password = parsed.data.password ?? "";

  await tickDatabase();

  // Resolve the invitation first (outside the write transaction) so obvious
  // failures never touch account state.
  const pre = await withSystem(async (q) => {
    const res = await q.query<Record<string, any>>(
      `select i.*, e.organiser_id, e.status as e_status, e.name as e_name,
              e.registration_open_at, e.registration_close_at, e.assignments_generated_at, e.cancelled_at
       from invitations i join events e on e.id = i.event_id where i.token = $1`,
      [token]
    );
    return res.rows[0] || null;
  });
  if (!pre) throw new AppError("INVITE_INVALID");
  const inv = mapInvitationRow(pre);
  if (inv.state === "REVOKED") throw new AppError("INVITE_REVOKED");
  if (inv.state === "EXPIRED") throw new AppError("INVITE_EXPIRED");
  if (pre.e_status === "CANCELLED") throw new AppError("EVENT_CANCELLED");
  if (pre.assignments_generated_at) throw new AppError("REGISTRATION_CLOSED");
  const now = Date.now();
  if (pre.e_status === "DRAFT" || now < new Date(pre.registration_open_at).getTime())
    throw new AppError("REGISTRATION_NOT_OPEN");
  if (pre.e_status !== "REGISTRATION_OPEN" || now >= new Date(pre.registration_close_at).getTime())
    throw new AppError("REGISTRATION_CLOSED");
  if (pre.invited_email_normalized && pre.invited_email_normalized !== norm) {
    throw new AppError("INVITE_EMAIL_MISMATCH", "This invitation was made for a different email address.");
  }

  // Determine/verify the account.
  const existingUser = await withSystem(async (q) => {
    const res = await q.query<{ id: string; email: string; name: string; password_hash: string }>(
      "select id, email, name, password_hash from users where email_normalized = $1",
      [norm]
    );
    return res.rows[0] || null;
  });

  let user: SessionUser;
  if (existingUser) {
    if (!password) {
      if (mode === "login") throw new AppError("INVALID_INPUT", "Enter your password to sign in.");
      throw new AppError("EMAIL_TAKEN", "An account with this email already exists. Enter your password to sign in and join.");
    }
    user = await authenticatePassword(norm, password);
  } else {
    if (mode === "login") throw new AppError("INVALID_CREDENTIALS");
    if (password.length < 8) {
      throw new AppError("INVALID_INPUT", "Choose a password with at least 8 characters.");
    }
    void hashPassword; // hashing happens inside insertUser's transaction
    user = await insertUser({ name, email, emailNormalized: norm, password });
  }

  return withSystem(async (q) => {
    // Re-check the invitation under lock.
    const invNow = await q.query<Record<string, any>>(
      "select * from invitations where id = $1 for update",
      [inv.id]
    );
    const cur = mapInvitationRow(invNow.rows[0]);
    if (cur.state === "REVOKED") throw new AppError("INVITE_REVOKED");
    if (cur.state === "EXPIRED") throw new AppError("INVITE_EXPIRED");

    const ev = await lockEvent(q, pre.event_id as string);
    registrationBlocked(ev);

    const existing = await q.query<Record<string, any>>(
      "select * from participants where event_id = $1 and email_normalized = $2 for update",
      [ev.id, norm]
    );
    const row = existing.rows[0];
    let participantId: string;
    if (row) {
      if (row.status === "REGISTERED") {
        throw new AppError("ALREADY_REGISTERED", "That email is already registered for this event. Sign in to view your dashboard.");
      }
      if (row.status === "WITHDRAWN" && row.user_id !== user.id) {
        throw new AppError("DUPLICATE_EMAIL", "That email was already used on this event.");
      }
      const upd = await q.query<Record<string, any>>(
        `update participants
            set user_id = $2, name = coalesce(nullif(btrim(name), ''), $3), status = 'REGISTERED',
                invitation_id = $4, registered_at = coalesce(registered_at, now()), withdrawn_at = null,
                updated_at = now()
          where id = $1 returning id`,
        [row.id, user.id, name, inv.id]
      );
      participantId = upd.rows[0].id;
    } else {
      const ins = await q.query<Record<string, any>>(
        `insert into participants(event_id, user_id, name, email, email_normalized, status, invitation_id, registered_at)
         values ($1,$2,$3,$4,$5,'REGISTERED',$6, now()) returning id`,
        [ev.id, user.id, name, email, norm, inv.id]
      );
      participantId = ins.rows[0].id;
    }
    await q.query("update invitations set uses = uses + 1 where id = $1", [inv.id]);
    await audit(q, ev.id, user.id, "PARTICIPANT_REGISTERED", "participant", participantId);
    const sessionToken = await insertSession(q, user.id, userAgent);
    return { user, sessionToken, event_id: ev.id, event_name: ev.name, participant_id: participantId };
  });
}
