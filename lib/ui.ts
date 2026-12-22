import type { EventStatus } from "./state";
import { formatDateInTimezone, formatInTimezone } from "./deadlines";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export type Tone = "lavender" | "plum" | "green" | "amber" | "rose" | "mist";

export const TONE_CLASSES: Record<Tone, string> = {
  lavender: "bg-lavender-100 text-plum-700",
  plum: "bg-plum-600 text-warmwhite",
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-800",
  rose: "bg-rose-50 text-rose-700",
  mist: "bg-beige text-mist-600",
};

export const STATUS_LABELS: Record<EventStatus, string> = {
  DRAFT: "Draft",
  REGISTRATION_OPEN: "Registration open",
  REGISTRATION_CLOSED: "Registration closed",
  ASSIGNED: "Names drawn",
  MESSAGE_SUBMISSION: "Letters in progress",
  READY_FOR_DELIVERY: "Ready to deliver",
  DELIVERED: "Letters delivered",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const STATUS_DESCRIPTIONS: Record<EventStatus, string> = {
  DRAFT: "Not visible to anyone yet. Registration hasn't opened.",
  REGISTRATION_OPEN: "Friends can join with the invitation link.",
  REGISTRATION_CLOSED: "Registration is closed. Names can now be drawn.",
  ASSIGNED: "Everyone has a recipient. Letters haven't been written yet.",
  MESSAGE_SUBMISSION: "People are writing their letters.",
  READY_FOR_DELIVERY: "The deadline has passed. Letters are waiting to be delivered.",
  DELIVERED: "Letters have arrived in everyone's dashboard.",
  COMPLETED: "This event is finished.",
  CANCELLED: "This event was cancelled.",
};

export const STATUS_TONES: Record<EventStatus, Tone> = {
  DRAFT: "mist",
  REGISTRATION_OPEN: "lavender",
  REGISTRATION_CLOSED: "lavender",
  ASSIGNED: "lavender",
  MESSAGE_SUBMISSION: "amber",
  READY_FOR_DELIVERY: "amber",
  DELIVERED: "green",
  COMPLETED: "green",
  CANCELLED: "rose",
};

export const SUBMISSION_LABELS: Record<string, { label: string; tone: Tone }> = {
  NOT_APPLICABLE: { label: "Not applicable", tone: "mist" },
  NOT_ASSIGNED: { label: "Waiting for names", tone: "mist" },
  NOT_STARTED: { label: "Not started", tone: "amber" },
  DRAFT: { label: "Draft saved", tone: "lavender" },
  SUBMITTED: { label: "Submitted", tone: "green" },
};

export const PARTICIPANT_STATUS_LABELS: Record<string, { label: string; tone: Tone }> = {
  INVITED: { label: "Invited", tone: "mist" },
  REGISTERED: { label: "Registered", tone: "green" },
  WITHDRAWN: { label: "Withdrawn", tone: "rose" },
};

export const NOTIFICATION_STATUS_TONES: Record<string, Tone> = {
  SENT: "green",
  FAILED: "rose",
  SKIPPED: "amber",
  PENDING: "lavender",
};

export const EMAIL_STATUS_LABELS: Record<string, string> = {
  SENT: "Email sent",
  SKIPPED: "Email skipped (no email provider configured)",
  FAILED: "Email could not be sent",
  PENDING: "Email pending",
};

/** "Sat 20 Dec 2025, 18:00" in the event's timezone. */
export function when(value: string | Date | null | undefined, tz: string): string {
  if (!value) return "—";
  try {
    return formatInTimezone(value, tz);
  } catch {
    return String(value);
  }
}

/** "20 December 2025" in the event's timezone. */
export function whenDate(value: string | Date | null | undefined, tz: string): string {
  if (!value) return "—";
  try {
    return formatDateInTimezone(value, tz);
  } catch {
    return String(value);
  }
}

/** Local datetime-input value ("YYYY-MM-DDTHH:mm") for an instant, in the event's timezone. */
export function localInput(value: string | Date | null | undefined, tz: string): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
    const p: Record<string, string> = {};
    for (const part of parts) if (part.type !== "literal") p[part.type] = part.value;
    return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
  } catch {
    return "";
  }
}

/** "something@gmail.com" -> "s•••@gmail.com" (used only for invitation hints). */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return email;
  const visible = local.slice(0, 1);
  return `${visible}${"•".repeat(Math.max(2, Math.min(5, local.length - 1)))}@${domain}`;
}

export function pluralize(n: number, one: string, many?: string): string {
  return `${n} ${n === 1 ? one : many || one + "s"}`;
}

export function firstName(full: string): string {
  const trimmed = (full || "").trim();
  if (!trimmed) return "";
  return trimmed.split(/\s+/)[0];
}

export function relativeTime(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  const diff = d.getTime() - Date.now();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const hours = Math.round(abs / 3600000);
  const days = Math.round(abs / 86400000);
  let body: string;
  if (mins < 1) body = "just now";
  else if (mins < 60) body = `${mins} min`;
  else if (hours < 48) body = `${hours} h`;
  else body = `${days} days`;
  if (mins < 1) return body;
  return diff > 0 ? `in ${body}` : `${body} ago`;
}
