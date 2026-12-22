"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Field, ErrorBanner, Card } from "./ui";
import { localInput } from "@/lib/ui";
import type { EventDTO } from "@/lib/types";

const TIMEZONES = [
  "UTC",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Lisbon",
  "Europe/Warsaw",
  "Europe/Stockholm",
  "Europe/Athens",
  "Europe/Helsinki",
  "Africa/Cairo",
  "Africa/Johannesburg",
  "Asia/Jerusalem",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
  "America/Sao_Paulo",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Vancouver",
];

export interface EventFormValues {
  name: string;
  description: string;
  welcome_message: string;
  timezone: string;
  registration_open_at: string;
  registration_close_at: string;
  submission_deadline: string;
  delivery_at: string;
  identity_reveal_enabled: boolean;
  min_participants: number;
  max_message_length: number;
}

function defaults(): EventFormValues {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const known = TIMEZONES.includes(tz) ? tz : "UTC";
  const now = new Date();
  const plus = (days: number, hours = 0) => new Date(now.getTime() + (days * 24 + hours) * 3600_000);
  return {
    name: "",
    description: "",
    welcome_message: "",
    timezone: known,
    registration_open_at: localInput(now, known),
    registration_close_at: localInput(plus(4), known),
    submission_deadline: localInput(plus(7), known),
    delivery_at: localInput(plus(8), known),
    identity_reveal_enabled: false,
    min_participants: 3,
    max_message_length: 4000,
  };
}

export function valuesFromEvent(ev: EventDTO): EventFormValues {
  return {
    name: ev.name,
    description: ev.description || "",
    welcome_message: ev.welcome_message || "",
    timezone: ev.timezone,
    registration_open_at: localInput(ev.registration_open_at, ev.timezone),
    registration_close_at: localInput(ev.registration_close_at, ev.timezone),
    submission_deadline: localInput(ev.submission_deadline, ev.timezone),
    delivery_at: localInput(ev.delivery_at, ev.timezone),
    identity_reveal_enabled: ev.identity_reveal_enabled,
    min_participants: ev.min_participants,
    max_message_length: ev.max_message_length,
  };
}

/**
 * Shared create/edit form for an event. `onSubmit` receives the exact payload the
 * API expects (datetimes stay as wall-clock strings interpreted in the event
 * timezone, so DST transitions are resolved server-side).
 */
export default function EventForm({
  initial,
  submitLabel,
  onSubmit,
  locked = {},
}: {
  initial?: Partial<EventFormValues>;
  submitLabel: string;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
  locked?: Partial<Record<keyof EventFormValues, boolean>>;
}) {
  const [values, setValues] = useState<EventFormValues>(() => ({ ...defaults(), ...initial }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof EventFormValues>(key: K, value: EventFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const tzOptions = useMemo(
    () => (TIMEZONES.includes(values.timezone) ? TIMEZONES : [values.timezone, ...TIMEZONES]),
    [values.timezone]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        name: values.name,
        description: values.description,
        welcome_message: values.welcome_message,
        timezone: values.timezone,
        registration_open_at: values.registration_open_at,
        registration_close_at: values.registration_close_at,
        submission_deadline: values.submission_deadline,
        delivery_at: values.delivery_at,
        identity_reveal_enabled: values.identity_reveal_enabled,
        min_participants: Number(values.min_participants) || 3,
        max_message_length: Number(values.max_message_length) || 4000,
      };
      await onSubmit(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const inputBase =
    "w-full rounded-2xl border border-lavender-200 bg-white/90 px-4 py-3 text-base text-plum-900 placeholder:text-mist-500 outline-none transition focus:border-lavender-400 focus:ring-4 focus:ring-lavender-100 disabled:bg-mist-100 disabled:text-mist-500";

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {error ? <ErrorBanner message={error} /> : null}

      <Card>
        <h2 className="mb-4 font-display text-xl text-plum-900">The event</h2>
        <div className="grid gap-4">
          <Field label="Event name" hint="Something your friends will recognise, like “Fireside Christmas 2026”.">
            <input
              className={inputBase}
              value={values.name}
              onChange={(e) => set("name", e.target.value)}
              maxLength={120}
              required
              placeholder="Secret Santa among the Smiths"
            />
          </Field>
          <Field label="Description" optional hint="A short line shown to participants on the invitation.">
            <textarea
              className={inputBase + " min-h-[80px] resize-y"}
              value={values.description}
              onChange={(e) => set("description", e.target.value)}
              maxLength={2000}
              placeholder="This year we're skipping the shop — let's write instead."
            />
          </Field>
          <Field label="Welcome message" optional hint="Displayed to participants on their dashboard.">
            <textarea
              className={inputBase + " min-h-[90px] resize-y"}
              value={values.welcome_message}
              onChange={(e) => set("welcome_message", e.target.value)}
              maxLength={2000}
              placeholder="A little kindness, secretly delivered."
            />
          </Field>
        </div>
      </Card>

      <Card>
        <h2 className="mb-1 font-display text-xl text-plum-900">Dates &amp; timezone</h2>
        <p className="mb-4 text-sm text-mist-600">
          All times are entered in the event’s own timezone, so daylight-saving changes are handled exactly.
        </p>
        <div className="grid gap-4">
          <Field
            label="Event timezone"
            hint={locked.timezone ? "Locked because names have already been drawn." : "Choose where the people celebrating are based."}
          >
            <select
              className={inputBase}
              value={values.timezone}
              disabled={busy || locked.timezone}
              onChange={(e) => set("timezone", e.target.value)}
            >
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Registration opens" error={values.registration_open_at ? null : "Pick a date and time."}>
              <input
                type="datetime-local"
                className={inputBase}
                value={values.registration_open_at}
                disabled={busy || locked.registration_open_at}
                onChange={(e) => set("registration_open_at", e.target.value)}
                required
              />
            </Field>
            <Field label="Registration closes" error={values.registration_close_at ? null : "Pick a date and time."}>
              <input
                type="datetime-local"
                className={inputBase}
                value={values.registration_close_at}
                disabled={busy || locked.registration_close_at}
                onChange={(e) => set("registration_close_at", e.target.value)}
                required
              />
            </Field>
            <Field
              label="Letter submission deadline"
              hint={locked.submission_deadline ? "Locked after letters are released." : "Participants can edit their letter until this moment."}
            >
              <input
                type="datetime-local"
                className={inputBase}
                value={values.submission_deadline}
                disabled={busy || locked.submission_deadline}
                onChange={(e) => set("submission_deadline", e.target.value)}
                required
              />
            </Field>
            <Field label="Letter delivery date" hint="Letters become readable automatically at this time.">
              <input
                type="datetime-local"
                className={inputBase}
                value={values.delivery_at}
                disabled={busy || locked.delivery_at}
                onChange={(e) => set("delivery_at", e.target.value)}
                required
              />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 font-display text-xl text-plum-900">Writing &amp; privacy</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Minimum participants" hint="At least three people are needed to draw names.">
            <input
              type="number"
              min={3}
              max={200}
              className={inputBase}
              value={values.min_participants}
              disabled={busy || locked.min_participants}
              onChange={(e) => set("min_participants", Number(e.target.value))}
            />
          </Field>
          <Field label="Maximum letter length" hint="Characters, including spaces. 2,000–10,000 is comfortable.">
            <input
              type="number"
              min={200}
              max={20000}
              className={inputBase}
              value={values.max_message_length}
              disabled={busy || locked.max_message_length}
              onChange={(e) => set("max_message_length", Number(e.target.value))}
            />
          </Field>
        </div>
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-lavender-100 bg-lavender-50/60 p-4">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 rounded border-lavender-300 text-plum-700 focus:ring-lavender-300"
            checked={values.identity_reveal_enabled}
            onChange={(e) => set("identity_reveal_enabled", e.target.checked)}
          />
          <span>
            <span className="block font-medium text-plum-900">Allow identity reveal when the event ends</span>
            <span className="block text-sm text-mist-600">
              Letters stay anonymous while they’re being written and delivered. If you tick this, both organisers and
              participants can choose to see who wrote for whom after the event is completed.
            </span>
          </span>
        </label>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-plum-700 px-6 py-3 font-medium text-white shadow-soft transition hover:bg-plum-800 focus:outline-none focus:ring-4 focus:ring-lavender-200 disabled:opacity-60"
        >
          {busy ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
