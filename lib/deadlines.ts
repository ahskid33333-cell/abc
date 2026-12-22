/**
 * Timezone- and DST-aware date helpers.
 * All instants are stored in UTC (`timestamptz`); wall-clock values entered by an
 * organiser are interpreted in the event's chosen IANA timezone.
 */

export function isValidTimezone(tz: string): boolean {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function offsetMs(instant: Date, tz: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts: Record<string, string> = {};
  for (const p of dtf.formatToParts(instant)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour) % 24,
    Number(parts.minute),
    Number(parts.second)
  );
  return asUtc - instant.getTime();
}

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Converts a wall-clock datetime ("YYYY-MM-DDTHH:mm") in `tz` into a UTC Date.
 * Handles DST transitions by re-evaluating the offset at the resolved instant.
 */
export function zonedToUtc(local: string, tz: string): Date {
  if (!isValidTimezone(tz)) throw new Error("INVALID_TIMEZONE");
  const m = LOCAL_RE.exec(local.trim());
  if (!m) throw new Error("INVALID_DATE");
  const [, y, mo, d, h, mi, s] = m;
  const wall = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s || "0"));
  const guess = new Date(wall);
  const off1 = offsetMs(guess, tz);
  let ts = wall - off1;
  const off2 = offsetMs(new Date(ts), tz);
  if (off2 !== off1) ts = wall - off2;
  const out = new Date(ts);
  if (Number.isNaN(out.getTime())) throw new Error("INVALID_DATE");
  // Reject non-existent wall times (spring-forward gap)
  if (toLocalInput(out, tz) !== local.slice(0, 16)) {
    // Allow seconds to differ silently; for gaps the wall time will not match
    const roundTrip = toLocalInput(out, tz);
    const wanted = `${y}-${mo}-${d}T${h}:${mi}`;
    if (roundTrip !== wanted) throw new Error("INVALID_DATE");
  }
  return out;
}

/** Formats an instant as "YYYY-MM-DDTHH:mm" in `tz` for datetime-local inputs. */
export function toLocalInput(value: Date | string, tz: string): string {
  const date = value instanceof Date ? value : new Date(value);
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts: Record<string, string> = {};
  for (const p of dtf.formatToParts(date)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`;
}

export function formatInTimezone(
  value: Date | string,
  tz: string,
  opts?: Intl.DateTimeFormatOptions
): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(opts || {}),
  }).format(date).replace(",", "");
}

export function formatDateInTimezone(value: Date | string, tz: string): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** Accepts either an ISO instant (with Z/offset) or a wall-clock string + timezone. */
export function parseEventInstant(value: string, tz: string): Date {
  if (typeof value !== "string" || !value.trim()) throw new Error("INVALID_DATE");
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})$/.test(v)) {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) throw new Error("INVALID_DATE");
    return d;
  }
  return zonedToUtc(v, tz);
}

export function isPast(value: Date | string, now: Date = new Date()): boolean {
  const d = value instanceof Date ? value : new Date(value);
  return d.getTime() <= now.getTime();
}

export function iso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Common IANA zones offered in the event creation form. */
export const COMMON_TIMEZONES = [
  "UTC",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Stockholm",
  "Europe/Warsaw",
  "Europe/Lisbon",
  "Europe/Athens",
  "Europe/Helsinki",
  "Europe/Moscow",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Sao_Paulo",
  "America/Mexico_City",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Australia/Melbourne",
  "Pacific/Auckland",
  "Africa/Johannesburg",
  "Africa/Lagos",
  "Africa/Nairobi",
];
