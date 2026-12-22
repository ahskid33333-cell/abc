"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Dices,
  ExternalLink,
  Mail,
  RefreshCw,
  Rocket,
  Send,
  Users,
  XCircle,
} from "lucide-react";
import { api, errorMessage, useLoader, useMe } from "@/lib/client";
import {
  Badge,
  Card,
  ConfirmDialog,
  ErrorBanner,
  LoadingBlock,
  Notice,
  PageHeading,
  SignedOut,
  Spinner,
} from "@/components/ui";
import OrganiserTabs from "@/components/OrganiserTabs";
import { STATUS_DESCRIPTIONS, STATUS_LABELS, STATUS_TONES, when } from "@/lib/ui";
import type { AdminEventView, EventDTO } from "@/lib/types";

type Action = "publish" | "close_registration" | "cancel" | "complete" | "archive" | "release";

const CONFIRM_COPY: Record<Action, { title: string; body: string; confirm: string; danger?: boolean }> = {
  publish: {
    title: "Open registration now?",
    body: "Participants will be able to join with their invitation links as soon as registration opens.",
    confirm: "Open registration",
  },
  close_registration: {
    title: "Close registration now?",
    body: "No one else will be able to join. You can then draw names for the exchange.",
    confirm: "Close registration",
  },
  cancel: {
    title: "Cancel this event?",
    body: "Letters will no longer be written or delivered. This can’t be undone — cancelled events can only be archived.",
    confirm: "Cancel event",
    danger: true,
  },
  complete: {
    title: "Mark this event as complete?",
    body: "Completing archives the exchange and makes identity reveal available if you enabled it.",
    confirm: "Mark complete",
  },
  archive: {
    title: "Archive this event?",
    body: "Archived events move to the bottom of your list and can no longer be changed.",
    confirm: "Archive event",
  },
  release: {
    title: "Deliver all letters now?",
    body: "Every submitted letter becomes readable by its recipient immediately, and arrival emails are sent. This can’t be undone.",
    confirm: "Deliver letters now",
  },
};

export default function OrganiserEventPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = params.eventId;
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const { data, error, loading, reload } = useLoader<AdminEventView>(user ? `/api/events/${eventId}` : null);

  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionOk, setActionOk] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [reminderNote, setReminderNote] = useState<string | null>(null);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/organiser/${eventId}`);
  }, [meLoading, user, router, eventId]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  if (loading) return <LoadingBlock label="Opening the organiser dashboard…" />;

  if (error || !data) {
    return (
      <div>
        <PageHeading title="Event unavailable" back={{ href: "/organiser", label: "Back to your events" }} />
        <ErrorBanner message={error?.message || "We couldn’t find that event."} onRetry={() => void reload()} />
      </div>
    );
  }

  const { event, counts, notifications, generations, pending_recovery } = data;
  const status = event.status;
  const cancelled = status === "CANCELLED";
  const assignmentsExist = Boolean(event.assignments_generated_at);
  const canPublish = status === "DRAFT";
  const canCloseReg = status === "REGISTRATION_OPEN";
  const canGenerate = status === "REGISTRATION_CLOSED" && !assignmentsExist;
  const canRelease = status === "READY_FOR_DELIVERY" || status === "MESSAGE_SUBMISSION";
  const canComplete = status === "DELIVERED";
  const canArchive = (status === "COMPLETED" || status === "CANCELLED") && !event.archived_at;
  const canCancel = !cancelled && !["COMPLETED", "DELIVERED"].includes(status) && !event.archived_at;
  const canRemind = ["ASSIGNED", "MESSAGE_SUBMISSION", "READY_FOR_DELIVERY"].includes(status);

  async function runAction(action: Action) {
    setConfirm(null);
    setBusy(action);
    setActionError(null);
    setActionOk(null);
    try {
      await api<{ event?: EventDTO; result?: unknown }>(`/api/events/${eventId}/action`, {
        method: "POST",
        body: { action },
      });
      const messages: Record<Action, string> = {
        publish: "Registration is now open.",
        close_registration: "Registration closed. You can draw names when you’re ready.",
        cancel: "The event has been cancelled.",
        complete: "The event is complete.",
        archive: "The event has been archived.",
        release: "All available letters have been delivered.",
      };
      setActionOk(messages[action]);
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function generate(initial: boolean) {
    setBusy(initial ? "generate" : "recover");
    setActionError(null);
    setActionOk(null);
    setRecoverOpen(false);
    try {
      if (initial) {
        await api(`/api/events/${eventId}/assignments`, { method: "POST" });
        setActionOk("Names have been drawn and locked. Every participant now has a recipient.");
      } else {
        await api(`/api/events/${eventId}/assignments`, { method: "PUT", body: { confirm: true } });
        setActionOk("Names have been redrawn for the remaining participants.");
      }
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function sendReminders() {
    setBusy("remind");
    setActionError(null);
    setReminderNote(null);
    try {
      const res = await api<{
        summary: { total: number; sent: number; failed: number; skipped: number; provider_configured: boolean };
      }>(`/api/events/${eventId}/reminders`, { method: "POST" });
      const s = res.summary;
      setReminderNote(
        s.total === 0
          ? "Everyone who needs to has already submitted. No reminders were needed."
          : `Reminders: ${s.sent} sent, ${s.skipped} skipped, ${s.failed} failed.` +
              (s.failed > 0 && !s.provider_configured
                ? " Email delivery isn’t configured, so reminders couldn’t be sent."
                : "")
      );
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const stats: { label: string; value: number; hint?: string }[] = [
    { label: "Registered", value: counts.registered },
    { label: "Pending invitations", value: counts.invited },
    { label: "Withdrawn", value: counts.withdrawn },
    { label: "Letters submitted", value: counts.submitted },
    { label: "Drafts in progress", value: counts.draft },
    { label: "Not started", value: counts.not_started },
    { label: "Recipients assigned", value: counts.recipients_assigned },
    { label: "Letters delivered", value: counts.letters_delivered },
    { label: "Letters opened", value: counts.letters_read },
  ];

  return (
    <div className="fade-up">
      <PageHeading
        eyebrow="Organiser"
        title={event.name}
        description={STATUS_DESCRIPTIONS[status]}
        back={{ href: "/organiser", label: "All events" }}
        actions={<Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>}
      />
      <OrganiserTabs eventId={eventId} />

      {actionError ? (
        <div className="mb-4">
          <ErrorBanner message={actionError} />
        </div>
      ) : null}
      {actionOk ? (
        <div className="mb-4">
          <Notice tone="green" title="Done">
            {actionOk}
          </Notice>
        </div>
      ) : null}
      {reminderNote ? (
        <div className="mb-4">
          <Notice tone="lavender" title="Reminders">
            {reminderNote}
          </Notice>
        </div>
      ) : null}
      {cancelled ? (
        <div className="mb-4">
          <Notice tone="amber" title="This event was cancelled">
            Nothing further will be delivered. You can archive it from this page.
          </Notice>
        </div>
      ) : null}
      {event.archived_at ? (
        <div className="mb-4">
          <Notice tone="lavender" title="Archived">
            This event is archived and read-only.
          </Notice>
        </div>
      ) : null}

      {pending_recovery ? (
        <Card className="mb-5 border-amber-200 bg-amber-50/80">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-3">
              <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
              <div>
                <h2 className="font-display text-lg text-plum-900">A participant withdrew after names were drawn</h2>
                <p className="mt-1 text-sm text-mist-700">
                  The remaining assignments are paused and still intact. If letters haven’t been released yet, you can
                  redraw names for the people who are still taking part. Once letters are released, the exchange stays as
                  it was — no one will be matched with someone who left.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy !== null || status === "DELIVERED" || status === "COMPLETED"}
              onClick={() => setRecoverOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === "recover" ? <Spinner /> : <RefreshCw className="h-4 w-4" aria-hidden />}
              Redraw names
            </button>
          </div>
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-5">
          <Card>
            <h2 className="mb-4 font-display text-xl text-plum-900">Progress</h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {stats.map((s) => (
                <div key={s.label} className="rounded-2xl bg-lavender-50/70 px-4 py-3">
                  <dt className="text-xs font-medium uppercase tracking-wide text-mist-500">{s.label}</dt>
                  <dd className="mt-1 text-2xl font-semibold text-plum-900">{s.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-mist-500">
              For everyone’s privacy this dashboard only shows counts — never letter contents or who wrote for whom.
            </p>
          </Card>

          <Card>
            <h2 className="mb-4 font-display text-xl text-plum-900">Next steps</h2>
            <div className="flex flex-col gap-3">
              {canPublish ? (
                <NextStep
                  icon={<Rocket className="h-5 w-5" aria-hidden />}
                  title="Open registration"
                  body={
                    event.registration_open_at && new Date(event.registration_open_at).getTime() > Date.now()
                      ? "Registration opens automatically at the scheduled time, or you can open it now."
                      : "Registration is ready to open for your invited friends."
                  }
                  action={
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => setConfirm("publish")}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-plum-700 px-4 py-2 text-sm font-medium text-white hover:bg-plum-800 disabled:opacity-60"
                    >
                      {busy === "publish" ? <Spinner /> : <Rocket className="h-4 w-4" aria-hidden />} Open registration
                    </button>
                  }
                />
              ) : null}

              {canCloseReg ? (
                <NextStep
                  icon={<CheckCircle2 className="h-5 w-5" aria-hidden />}
                  title="Close registration"
                  body={`Registration closes automatically at ${when(event.registration_close_at, event.timezone)}, or you can close it now.`}
                  action={
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => setConfirm("close_registration")}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 hover:bg-lavender-50 disabled:opacity-60"
                    >
                      {busy === "close_registration" ? <Spinner /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Close
                      now
                    </button>
                  }
                />
              ) : null}

              {canGenerate ? (
                <NextStep
                  icon={<Dices className="h-5 w-5" aria-hidden />}
                  title="Draw names"
                  body={`${counts.registered} people are registered (at least ${event.min_participants} are needed). Names are drawn once, securely on the server, and then locked.`}
                  action={
                    <button
                      type="button"
                      disabled={busy !== null || counts.registered < event.min_participants}
                      onClick={() => generate(true)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-plum-700 px-4 py-2 text-sm font-medium text-white hover:bg-plum-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy === "generate" ? <Spinner /> : <Dices className="h-4 w-4" aria-hidden />} Draw names
                    </button>
                  }
                />
              ) : null}

              {canRemind ? (
                <NextStep
                  icon={<BellRing className="h-5 w-5" aria-hidden />}
                  title="Nudge late writers"
                  body={`${counts.not_started + counts.draft} people haven’t finished their letter yet. Send them a gentle reminder.`}
                  action={
                    <button
                      type="button"
                      disabled={busy !== null || counts.not_started + counts.draft === 0}
                      onClick={sendReminders}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 hover:bg-lavender-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy === "remind" ? <Spinner /> : <Send className="h-4 w-4" aria-hidden />} Send reminders
                    </button>
                  }
                />
              ) : null}

              {canRelease ? (
                <NextStep
                  icon={<Send className="h-5 w-5" aria-hidden />}
                  title={
                    status === "MESSAGE_SUBMISSION"
                      ? "Letters aren’t due yet"
                      : "Deliver letters"
                  }
                  body={
                    status === "MESSAGE_SUBMISSION"
                      ? `Delivery is scheduled for ${when(event.delivery_at, event.timezone)}. You can deliver early once the writing deadline has passed so every last letter can be included.`
                      : `Letters go out automatically at ${when(event.delivery_at, event.timezone)}, or you can deliver them now. ${counts.pending_letters} submitted letter(s) are waiting.`
                  }
                  action={
                    <button
                      type="button"
                      disabled={busy !== null || status !== "READY_FOR_DELIVERY"}
                      onClick={() => setConfirm("release")}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-plum-700 px-4 py-2 text-sm font-medium text-white hover:bg-plum-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy === "release" ? <Spinner /> : <Send className="h-4 w-4" aria-hidden />} Deliver now
                    </button>
                  }
                />
              ) : null}

              {canComplete ? (
                <NextStep
                  icon={<CheckCircle2 className="h-5 w-5" aria-hidden />}
                  title="Finish the exchange"
                  body="All letters have been delivered. Mark the event complete to wrap it up and, if you enabled it, let everyone see who wrote for whom."
                  action={
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => setConfirm("complete")}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-plum-700 px-4 py-2 text-sm font-medium text-white hover:bg-plum-800 disabled:opacity-60"
                    >
                      {busy === "complete" ? <Spinner /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Mark complete
                    </button>
                  }
                />
              ) : null}

              {status === "COMPLETED" ? (
                <NextStep
                  icon={<Mail className="h-5 w-5" aria-hidden />}
                  title={
                    event.identity_reveal_enabled
                      ? "Identity reveal is on"
                      : "Identity reveal stayed off"
                  }
                  body={
                    event.identity_reveal_enabled
                      ? "You and your participants can now choose to see who wrote for whom."
                      : "Letters remain anonymous for everyone, as you planned. You can still change this before archiving."
                  }
                  action={
                    <Link
                      href={`/organiser/${eventId}/complete`}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 hover:bg-lavender-50"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden /> Open the finish page
                    </Link>
                  }
                />
              ) : null}

              {!canPublish && !canCloseReg && !canGenerate && !canRemind && !canRelease && !canComplete && status !== "COMPLETED" && !cancelled ? (
                <p className="text-sm text-mist-600">
                  Nothing to do just now. We check the clock every few minutes and move the event along automatically.
                </p>
              ) : null}
            </div>
          </Card>

          <Card>
            <h2 className="mb-4 font-display text-xl text-plum-900">People &amp; updates</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Link
                href={`/organiser/${eventId}/participants`}
                className="flex items-center gap-3 rounded-2xl border border-lavender-100 bg-lavender-50/60 p-4 transition hover:bg-lavender-100/70"
              >
                <Users className="h-5 w-5 text-plum-700" aria-hidden />
                <span>
                  <span className="block font-medium text-plum-900">Manage people</span>
                  <span className="block text-sm text-mist-600">Invitations, reminders and removals</span>
                </span>
              </Link>
              <Link
                href={`/organiser/${eventId}/settings`}
                className="flex items-center gap-3 rounded-2xl border border-lavender-100 bg-lavender-100/40 p-4 transition hover:bg-lavender-100/70"
              >
                <CalendarDays className="h-5 w-5 text-plum-700" aria-hidden />
                <span>
                  <span className="block font-medium text-plum-900">Event settings</span>
                  <span className="block text-sm text-mist-600">Dates, welcome message and reveal</span>
                </span>
              </Link>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <h2 className="mb-4 font-display text-xl text-plum-900">Key dates</h2>
            <ul className="space-y-3 text-sm">
              <DateRow label="Registration opens" value={when(event.registration_open_at, event.timezone)} />
              <DateRow label="Registration closes" value={when(event.registration_close_at, event.timezone)} />
              <DateRow label="Submission deadline" value={when(event.submission_deadline, event.timezone)} />
              <DateRow label="Delivery" value={when(event.delivery_at, event.timezone)} />
            </ul>
            <p className="mt-3 text-xs text-mist-500">All times shown in {event.timezone.replace(/_/g, " ")}.</p>
          </Card>

          {generations.length > 0 ? (
            <Card>
              <h2 className="mb-3 font-display text-xl text-plum-900">Name-drawing history</h2>
              <ul className="space-y-2 text-sm">
                {generations.map((g) => (
                  <li key={g.id} className="flex items-start justify-between gap-3 rounded-xl bg-lavender-50/60 px-3 py-2">
                    <span>
                      <span className="font-medium text-plum-900">
                        Run #{g.run_number} · {g.kind === "RECOVERY" ? "redraw" : "initial"}
                      </span>
                      <span className="block text-xs text-mist-500">
                        {g.participant_count} participants · {when(g.created_at, event.timezone)}
                      </span>
                    </span>
                    <Badge tone={g.status === "SUCCESS" ? "green" : g.status === "FAILED" ? "rose" : "amber"}>
                      {g.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <h2 className="mb-3 font-display text-xl text-plum-900">Recent emails</h2>
            {notifications.length === 0 ? (
              <p className="text-sm text-mist-600">No emails have been sent for this event yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {notifications.slice(0, 12).map((n) => (
                  <li key={n.id} className="flex items-start justify-between gap-3 rounded-xl bg-lavender-50/60 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block font-medium text-plum-900">
                        {n.kind.replace(/_/g, " ").toLowerCase()}
                        {n.participant_name ? ` · ${n.participant_name}` : ""}
                      </span>
                      <span className="block text-xs text-mist-500">{when(n.created_at, event.timezone)}</span>
                      {n.error ? <span className="mt-1 block break-words text-xs text-rose-600">{n.error}</span> : null}
                    </span>
                    <Badge tone={n.status === "SENT" ? "green" : n.status === "FAILED" ? "rose" : "amber"}>
                      {n.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-mist-500">
              Email entries never contain letter text or who is writing for whom.
            </p>
          </Card>

          {canCancel || canArchive ? (
            <Card>
              <h2 className="mb-3 font-display text-xl text-plum-900">Careful actions</h2>
              <div className="flex flex-col gap-2">
                {canCancel ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setConfirm("cancel")}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                  >
                    {busy === "cancel" ? <Spinner /> : <XCircle className="h-4 w-4" aria-hidden />} Cancel event
                  </button>
                ) : null}
                {canArchive ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setConfirm("archive")}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 transition hover:bg-lavender-50 disabled:opacity-60"
                  >
                    {busy === "archive" ? <Spinner /> : <Archive className="h-4 w-4" aria-hidden />} Archive event
                  </button>
                ) : null}
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm ? CONFIRM_COPY[confirm].title : ""}
        confirmLabel={confirm ? CONFIRM_COPY[confirm].confirm : "Confirm"}
        cancelLabel="Not yet"
        tone={confirm && CONFIRM_COPY[confirm].danger ? "danger" : "primary"}
        busy={busy !== null}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) void runAction(confirm);
        }}
      >
        <p>{confirm ? CONFIRM_COPY[confirm].body : ""}</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={recoverOpen}
        title="Redraw names for the remaining participants?"
        confirmLabel="Redraw names"
        cancelLabel="Keep current assignments"
        busy={busy !== null}
        onCancel={() => setRecoverOpen(false)}
        onConfirm={() => void generate(false)}
      >
        <p>
          Every remaining participant will be given a new secret recipient. This is only allowed before letters are
          released and only after a withdrawal, and it replaces the previous assignments.
        </p>
      </ConfirmDialog>
    </div>
  );
}

function NextStep({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  action: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-lavender-100 bg-white/70 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex gap-3">
        <span className="mt-0.5 shrink-0 text-plum-700">{icon}</span>
        <div>
          <h3 className="font-medium text-plum-900">{title}</h3>
          <p className="mt-0.5 text-sm text-mist-600">{body}</p>
        </div>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

function DateRow({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="text-mist-600">{label}</span>
      <span className="text-right font-medium text-plum-900">{value}</span>
    </li>
  );
}
