export class AppError extends Error {
  code: string;
  status: number;
  constructor(code: string, message?: string, status?: number) {
    super(message || code);
    this.code = code;
    this.status = status || ERROR_MAP[code]?.status || 500;
  }
}

const ERROR_MAP: Record<string, { status: number; message: string }> = {
  UNAUTHENTICATED: { status: 401, message: "Please sign in to continue." },
  INVALID_CREDENTIALS: { status: 401, message: "That email and password combination doesn't match our records." },
  FORBIDDEN: { status: 403, message: "You don't have access to this." },
  NOT_FOUND: { status: 404, message: "We couldn't find what you were looking for." },
  EVENT_NOT_FOUND: { status: 404, message: "This event doesn't exist." },
  PARTICIPANT_NOT_FOUND: { status: 404, message: "That participant no longer exists." },
  LETTER_NOT_AVAILABLE: { status: 404, message: "Your letter isn't available yet." },
  EVENT_CANCELLED: { status: 409, message: "This event has been cancelled." },
  ASSIGNMENTS_LOCKED: { status: 409, message: "Assignments have already been generated and locked." },
  REGISTRATION_NOT_CLOSED: { status: 409, message: "Close registration before generating assignments." },
  RECOVERY_NOT_ALLOWED: { status: 409, message: "Assignments can only be regenerated before any message has been written." },
  RECOVERY_LOCKED_MESSAGES_EXIST: {
    status: 409,
    message: "Messages have already been started, so assignments can no longer be changed.",
  },
  RECOVERY_LOCKED_DELIVERIES_EXIST: { status: 409, message: "Letters have already been delivered." },
  TOO_FEW_PARTICIPANTS: { status: 409, message: "At least 3 registered participants are needed." },
  INVALID_ASSIGNMENT_SET: { status: 500, message: "The assignment set failed validation and was not saved." },
  PARTICIPANT_SET_MISMATCH: { status: 409, message: "The participant list changed. Refresh and try again." },
  DUPLICATE_GIVER: { status: 500, message: "The assignment set failed validation and was not saved." },
  DUPLICATE_RECIPIENT: { status: 500, message: "The assignment set failed validation and was not saved." },
  SELF_ASSIGNMENT: { status: 500, message: "The assignment set failed validation and was not saved." },
  ASSIGNMENT_ENGINE_FAILED: {
    status: 500,
    message: "We couldn't generate valid assignments. Nothing was saved — you can safely try again.",
  },
  MESSAGE_TOO_LONG: { status: 422, message: "Your letter is longer than the allowed limit." },
  MESSAGE_ALREADY_SUBMITTED: { status: 409, message: "Your letter has already been submitted and can no longer be changed." },
  SUBMISSION_CLOSED: { status: 409, message: "The submission deadline has passed, so the letter can no longer be edited." },
  EMPTY_MESSAGE: { status: 422, message: "Write something before submitting your letter." },
  NOT_A_PARTICIPANT: { status: 403, message: "You aren't a participant in this event." },
  NOT_ASSIGNED: { status: 409, message: "Recipients haven't been assigned yet." },
  ASSIGNMENTS_STALE: { status: 409, message: "The organiser is updating assignments after a participant left. Please try again shortly." },
  ALREADY_DELIVERED: { status: 409, message: "The letters have already been delivered." },
  NO_SUBMITTED_MESSAGES: { status: 409, message: "No letters have been submitted yet." },
  NOT_READY_FOR_DELIVERY: { status: 409, message: "This event isn't ready for delivery." },
  NO_ASSIGNMENTS: { status: 409, message: "Generate assignments first." },
  REVEAL_DISABLED: { status: 403, message: "Identity reveal isn't enabled for this event." },
  EVENT_NOT_COMPLETED: { status: 409, message: "Identity reveal opens once the event is completed." },
  EVENT_NOT_DELIVERED: { status: 409, message: "Letters must be delivered before completing the event." },
  EVENT_LOCKED: { status: 409, message: "This event can no longer be changed." },
  WITHDRAWAL_LOCKED: {
    status: 409,
    message: "This participant can no longer be removed: messages have already been written or submitted.",
  },
  USE_REMOVE_BEFORE_ASSIGNMENTS: { status: 409, message: "Remove this participant instead — assignments haven't been generated yet." },
  WITHDRAWAL_NOT_ALLOWED: { status: 409, message: "This participant can't be withdrawn at this stage." },
  EMAIL_TAKEN: { status: 409, message: "An account with this email already exists. Sign in instead." },
  ALREADY_REGISTERED: { status: 409, message: "This email is already registered for this event." },
  DUPLICATE_EMAIL: { status: 409, message: "Someone with this email is already on the participant list." },
  INVITE_INVALID: { status: 404, message: "This invitation link isn't valid." },
  INVITE_EXPIRED: { status: 410, message: "This invitation link has expired." },
  INVITE_REVOKED: { status: 410, message: "This invitation link is no longer active." },
  INVITE_EMAIL_MISMATCH: { status: 403, message: "This invitation was sent to a different email address." },
  INVITE_EVENT_CLOSED: { status: 409, message: "Registration for this event is closed." },
  INVITE_EVENT_NOT_OPEN: { status: 409, message: "Registration for this event isn't open yet." },
  REGISTRATION_CLOSED: { status: 409, message: "Registration for this event is closed." },
  REGISTRATION_NOT_OPEN: { status: 409, message: "Registration is not open for this event." },
  NOT_ORGANISER: { status: 403, message: "Only the organiser can do that." },
  INVALID_INPUT: { status: 422, message: "Please check the details you entered." },
  INVALID_TIMEZONE: { status: 422, message: "That timezone isn't recognised." },
  INVALID_DATE: { status: 422, message: "One of the dates or times isn't valid." },
  EVENT_NOT_EDITABLE: { status: 409, message: "This event can no longer be edited." },
  REGISTRATION_LOCKED: { status: 409, message: "Registration settings can't change once assignments exist." },
  DEADLINE_PASSED: { status: 422, message: "The new deadline must be in the future." },
  DEADLINE_AFTER_DELIVERY: { status: 422, message: "The submission deadline must be on or before the delivery time." },
  RATE_LIMITED: { status: 429, message: "Too many attempts. Please wait a moment and try again." },
};

const SQLSTATE_MAP: Record<string, string> = {
  "23505": "DUPLICATE_RECORD",
  "23514": "INVALID_INPUT",
  "23503": "NOT_FOUND",
  "22P02": "INVALID_INPUT",
  "42501": "FORBIDDEN",
};

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const e = err as { message?: string; code?: string };
  const msg = (e?.message || "").trim();
  if (msg && ERROR_MAP[msg]) return new AppError(msg);
  // Function names often appear as "FOO" or "ERROR: FOO"
  for (const key of Object.keys(ERROR_MAP)) {
    if (msg === key || msg.endsWith(`: ${key}`) || msg.includes(` ${key}`)) {
      return new AppError(key);
    }
  }
  if (e?.code && SQLSTATE_MAP[e.code]) {
    return mapUniqueViolation(msg);
  }
  if (msg.startsWith("duplicate key value")) return mapUniqueViolation(msg);
  if (/permission denied|row-level security/i.test(msg)) {
    return new AppError("FORBIDDEN", "You don't have access to this.", 403);
  }
  return new AppError("INTERNAL_ERROR", "Something went wrong on our side. Please try again.", 500);
}

function mapUniqueViolation(msg: string): AppError {
  if (msg.includes("users_email_normalized_key") || msg.includes("users.email_normalized")) {
    return new AppError("EMAIL_TAKEN");
  }
  if (msg.includes("participants_event_email_unique") || msg.includes("participants_event_email")) {
    return new AppError("DUPLICATE_EMAIL");
  }
  if (msg.includes("participants_event_user_unique")) {
    return new AppError("ALREADY_REGISTERED");
  }
  if (msg.includes("assignments")) return new AppError("ASSIGNMENTS_LOCKED");
  return new AppError("INVALID_INPUT", "That record already exists.");
}

export function errorResponseBody(err: unknown): { status: number; body: { error: { code: string; message: string } } } {
  const e = toAppError(err);
  return {
    status: e.status,
    body: { error: { code: e.code, message: e.message || ERROR_MAP[e.code]?.message || "Something went wrong." } },
  };
}
