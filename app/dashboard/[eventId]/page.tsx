"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CalendarDays, CheckCircle2, Clock, Feather, HeartHandshake, Inbox, Lock, PenLine, Sparkles, UserMinus } from "lucide-react";
import { api, errorMessage, useLoader, useMe } from "@/lib/client";
import { Badge, Card, ConfirmDialog, EmptyState, ErrorBanner, LoadingBlock, Notice, PageHeading, SignedOut, Spinner } from "@/components/ui";
import { STATUS_DESCRIPTIONS, STATUS_LABELS, STATUS_TONES, SUBMISSION_LABELS, when } from "@/lib/ui";
import type { ParticipantViewDTO } from "@/lib/types";

export default function ParticipantEventPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = typeof params?.eventId === "string" ? params.eventId : "";
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const { data, error, loading, reload } = useLoader<ParticipantViewDTO>(user ? `/api/participant/events/${eventId}` : null);

  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/dashboard/${eventId}`);
  }, [meLoading, user, router, eventId]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  if (loading) return <LoadingBlock label="Opening this event…" />;
  if (error) {
    return (
      <div>
        <PageHeading title="Event unavailable" back={{ href: "/dashboard", label: "Back to your letters" }} />
        <ErrorBanner message={error.message} onRetry={() => void reload()} />
        <div className="mt-5">
          <Link href="/dashboard" className="btn-secondary">
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }
  if (!data) return null;

  const ev = data.event;
  const sub = data.message;
  const subMeta = SUBMISSION_LABELS[sub.status] || SUBMISSION_LABELS.NOT_STARTED;
  const assigned = Boolean(data.assignment);

  async function withdraw() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/api/participant/events/${eventId}/withdraw`, { method: "POST" });
      setWithdrawn(true);
      setConfirmWithdraw(false);
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="fade-up">
      <PageHeading
        eyebrow={STATUS_LABELS[ev.status]}
        title={ev.name}
        description={ev.description || STATUS_DESCRIPTIONS[ev.status]}
        back={{ href: "/dashboard", label: "Back to your letters" }}
        actions={<Badge tone={STATUS_TONES[ev.status]}>{STATUS_LABELS[ev.status]}</Badge>}
      />

      {ev.status === "CANCELLED" && (
        <div className="mb-5">
          <Notice tone="amber" title="This event was cancelled">
            The organiser cancelled this event. Nothing further is needed from you.
          </Notice>
        </div>
      )}

      {withdrawn && (
        <div className="mb-5">
          <Notice tone="amber" title="You&rsquo;ve withdrawn from this event">
            The organiser can see that you stepped out and will decide how to continue with the draw.
          </Notice>
        </div>
      )}

      {actionError && (
        <div className="mb-5">
          <ErrorBanner message={actionError} />
        </div>
      )}

      {ev.welcome_message && (
        <Card className="mb-5 border-lavender-200 bg-lavender-50/80">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-lavender-600">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            A note from your organiser
          </p>
          <p className="whitespace-pre-wrap font-display text-lg leading-relaxed text-plum-700">{ev.welcome_message}</p>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-xl text-plum-700">
              <Feather className="h-5 w-5 text-lavender-600" aria-hidden="true" />
              Your letter to write
            </h2>
            <Badge tone={subMeta.tone}>{subMeta.label}</Badge>
          </div>

          {!assigned ? (
            <div className="space-y-3 text-sm leading-relaxed text-mist-600">
              <p>
                {ev.status === "REGISTRATION_OPEN"
                  ? "You're registered. Names haven't been drawn yet — your recipient will appear here once the organiser closes registration and draws names."
                  : ev.status === "REGISTRATION_CLOSED"
                    ? "Registration is closed. Your recipient will appear here as soon as the organiser draws names."
                    : "Your recipient hasn't been assigned yet. Check back soon."}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-mist-500">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Writing deadline: {when(ev.submission_deadline, ev.timezone)}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl bg-lavender-50 p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-lavender-600">You&rsquo;re writing for</p>
                <p className="mt-1 font-display text-3xl text-plum-700">{data.assignment!.recipient_first_name}</p>
                <p className="mt-1 text-xs text-mist-500">
                  Recipient: {data.assignment!.recipient_name} — keep it a secret until delivery.
                </p>
              </div>

              {sub.locked && sub.status === "SUBMITTED" && (
                <Notice tone="green" title="Letter submitted">
                  Your letter is locked in. It will be delivered on {when(ev.delivery_at, ev.timezone)}.
                </Notice>
              )}
              {sub.locked && sub.status !== "SUBMITTED" && (
                <Notice tone="amber" title="The deadline has passed">
                  The submission deadline was {when(ev.submission_deadline, ev.timezone)}, so your letter can no longer be
                  written or edited. If you didn&rsquo;t submit in time, let your organiser know.
                </Notice>
              )}
              {!sub.locked && sub.status !== "SUBMITTED" && (
                <p className="text-sm leading-relaxed text-mist-600">
                  Take your time. You can save drafts and keep editing until{" "}
                  <span className="font-medium text-plum-700">{when(ev.submission_deadline, ev.timezone)}</span>.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                {!sub.locked && sub.status !== "SUBMITTED" ? (
                  <>
                    <Link href={`/dashboard/${eventId}/write`} className="btn-primary">
                      <PenLine className="h-4 w-4" aria-hidden="true" />
                      {sub.status === "DRAFT" ? "Continue writing" : "Write your letter"}
                    </Link>
                    {sub.content.trim().length > 0 && (
                      <Link href={`/dashboard/${eventId}/preview`} className="btn-secondary">
                        Preview
                      </Link>
                    )}
                  </>
                ) : sub.status === "SUBMITTED" ? (
                  <Link href={`/dashboard/${eventId}/preview`} className="btn-secondary">
                    View your submitted letter
                  </Link>
                ) : null}
              </div>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-xl text-plum-700">
              <Inbox className="h-5 w-5 text-lavender-600" aria-hidden="true" />
              Your letter to receive
            </h2>
            {data.receiving.letter_available ? (
              <Badge tone="green">Arrived</Badge>
            ) : (
              <Badge tone="lavender">Waiting</Badge>
            )}
          </div>

          {data.receiving.letter_available ? (
            <div className="space-y-3 text-sm leading-relaxed text-mist-600">
              <p>
                <CheckCircle2 className="mr-1.5 inline h-4 w-4 text-emerald-600" aria-hidden="true" />
                A letter has arrived for you{data.receiving.read_at ? " — and you&rsquo;ve read it." : "."} It&rsquo;s for your eyes only.
              </p>
              <Link href={`/dashboard/${eventId}/letter`} className="btn-primary">
                Open your letter
              </Link>
            </div>
          ) : (
            <div className="space-y-3 text-sm leading-relaxed text-mist-600">
              <p>
                Someone in this group is writing a letter for you. It will appear here on{" "}
                <span className="font-medium text-plum-700">{when(ev.delivery_at, ev.timezone)}</span>
                {ev.timezone ? ` (${ev.timezone})` : ""} — no need to keep this page open.
              </p>
              <p className="flex items-center gap-1.5 text-xs text-mist-500">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Nobody else can open it. The sender stays anonymous{ev.identity_reveal_enabled ? " (unless the organiser reveals names after the event)." : "."}
              </p>
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-5">
        <h2 className="mb-3 flex items-center gap-2 font-display text-xl text-plum-700">
          <CalendarDays className="h-5 w-5 text-lavender-600" aria-hidden="true" />
          Key dates
        </h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            { label: "Registration closes", value: ev.registration_close_at },
            { label: "Writing deadline", value: ev.submission_deadline },
            { label: "Letters arrive", value: ev.delivery_at },
          ].map((d) => (
            <div key={d.label} className="rounded-2xl bg-lavender-50 px-4 py-3">
              <dt className="text-xs text-mist-500">{d.label}</dt>
              <dd className="mt-1 text-sm font-medium text-plum-700">{when(d.value, ev.timezone)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-mist-500">All times in {ev.timezone}.</p>
      </Card>

      {ev.status !== "CANCELLED" && !withdrawn && data.participant && (
        <Card className="mt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg text-plum-700">
                <UserMinus className="h-4 w-4 text-mist-500" aria-hidden="true" />
                Need to step out?
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-mist-600">
                {ev.status === "REGISTRATION_OPEN" || ev.status === "REGISTRATION_CLOSED"
                  ? "You can withdraw before names are drawn. The organiser will see that you left."
                  : ev.status === "ASSIGNED"
                    ? "Names have been drawn. If you withdraw now the organiser will need to redraw names — nothing is redrawn automatically."
                    : "Names are locked and letters are being written, so withdrawing now leaves a gap the organiser will need to handle. They will be notified."}
              </p>
            </div>
            <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => setConfirmWithdraw(true)}>
              Withdraw from event
            </button>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirmWithdraw}
        title="Withdraw from this event?"
        confirmLabel="Yes, withdraw me"
        cancelLabel="Stay in"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmWithdraw(false)}
        onConfirm={withdraw}
      >
        <p>
          You&rsquo;ll be removed from the draw and won&rsquo;t write or receive a letter.
          {ev.status !== "REGISTRATION_OPEN" && ev.status !== "REGISTRATION_CLOSED"
            ? " Because names have already been drawn, your recipient will be left without a letter until the organiser decides what to do."
            : ""}
        </p>
        <p className="mt-2">This can&rsquo;t be undone by you — the organiser would have to reinvite you.</p>
      </ConfirmDialog>
    </div>
  );
}
