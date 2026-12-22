"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Archive, CheckCircle2, PartyPopper, Settings2 } from "lucide-react";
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
import RevealPanel from "@/components/RevealPanel";
import { STATUS_DESCRIPTIONS, STATUS_LABELS, STATUS_TONES, when } from "@/lib/ui";
import type { AdminEventView, EventDTO } from "@/lib/types";

export default function CompletePage() {
  const params = useParams<{ eventId: string }>();
  const eventId = params.eventId;
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const { data, error, loading, reload } = useLoader<AdminEventView>(user ? `/api/events/${eventId}` : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionOk, setActionOk] = useState<string | null>(null);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/organiser/${eventId}/complete`);
  }, [meLoading, user, router, eventId]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  if (loading) return <LoadingBlock label="Checking how the exchange finished…" />;
  if (error || !data) {
    return (
      <div>
        <PageHeading title="Event unavailable" back={{ href: "/organiser", label: "All events" }} />
        <ErrorBanner message={error?.message || "We couldn’t find that event."} onRetry={() => void reload()} />
      </div>
    );
  }

  const { event, counts } = data;
  const status = event.status;
  const completed = status === "COMPLETED";
  const delivered = completed || status === "DELIVERED";
  const archived = Boolean(event.archived_at);

  async function act(action: "complete" | "archive") {
    setConfirmComplete(false);
    setConfirmArchive(false);
    setBusy(action);
    setActionError(null);
    setActionOk(null);
    try {
      await api<{ event?: EventDTO }>(`/api/events/${eventId}/action`, { method: "POST", body: { action } });
      setActionOk(action === "complete" ? "The exchange is complete. 🎉" : "The event has been archived.");
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function toggleReveal(enabled: boolean) {
    setBusy("reveal");
    setActionError(null);
    setActionOk(null);
    try {
      await api<{ event: EventDTO }>(`/api/events/${eventId}`, {
        method: "PATCH",
        body: { identity_reveal_enabled: enabled },
      });
      setActionOk(enabled ? "Identity reveal is now enabled." : "Identity reveal is now switched off.");
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fade-up">
      <PageHeading
        eyebrow={event.name}
        title="Finishing up"
        description={STATUS_DESCRIPTIONS[status]}
        back={{ href: `/organiser/${eventId}`, label: "Event overview" }}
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

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-5">
          <Card>
            <h2 className="mb-4 font-display text-xl text-plum-900">How it went</h2>
            <dl className="grid grid-cols-2 gap-3">
              <Stat label="People who joined" value={counts.registered} />
              <Stat label="Letters submitted" value={counts.submitted} />
              <Stat label="Letters delivered" value={counts.letters_delivered} />
              <Stat label="Letters opened" value={counts.letters_read} />
            </dl>
            {counts.missing_letters > 0 && delivered ? (
              <p className="mt-3 text-xs text-mist-500">
                {counts.missing_letters} participant(s) didn’t receive a letter because none was submitted for them.
              </p>
            ) : null}
          </Card>

          <Card>
            <h2 className="mb-2 font-display text-xl text-plum-900">Completion</h2>
            {completed ? (
              <div className="space-y-3">
                <p className="flex items-start gap-2 text-sm text-mist-700">
                  <PartyPopper className="mt-0.5 h-5 w-5 shrink-0 text-plum-700" aria-hidden />
                  <span>
                    This exchange is complete. Letters remain readable for everyone who received one
                    {event.completed_at ? ` (finished ${when(event.completed_at, event.timezone)}).` : "."}
                  </span>
                </p>
                {!archived ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setConfirmArchive(true)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 hover:bg-lavender-50 disabled:opacity-60"
                  >
                    {busy === "archive" ? <Spinner /> : <Archive className="h-4 w-4" aria-hidden />} Archive event
                  </button>
                ) : (
                  <Notice tone="lavender" title="Archived">
                    This event has been archived and now lives quietly at the bottom of your list.
                  </Notice>
                )}
              </div>
            ) : status === "DELIVERED" ? (
              <div className="space-y-3">
                <p className="text-sm text-mist-700">
                  Every available letter has been delivered. Marking the event complete wraps it up; if identity reveal is
                  enabled, it becomes available to you and your participants.
                </p>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setConfirmComplete(true)}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-plum-700 px-5 py-3 font-medium text-white shadow-soft hover:bg-plum-800 disabled:opacity-60"
                >
                  {busy === "complete" ? <Spinner /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Mark complete
                </button>
              </div>
            ) : status === "CANCELLED" ? (
              <div className="space-y-3">
                <p className="text-sm text-mist-700">This event was cancelled, so there’s nothing to complete.</p>
                {!archived ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setConfirmArchive(true)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 hover:bg-lavender-50 disabled:opacity-60"
                  >
                    {busy === "archive" ? <Spinner /> : <Archive className="h-4 w-4" aria-hidden />} Archive event
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-mist-700">
                Letters are scheduled for {when(event.delivery_at, event.timezone)}. Once they’ve been delivered (and the
                organiser delivery step has run), you can mark the exchange as complete here.
              </p>
            )}
          </Card>

          <Card>
            <h2 className="mb-2 font-display text-xl text-plum-900">Identity reveal</h2>
            <p className="mb-3 text-sm text-mist-600">
              When on, everyone who took part can choose to see who wrote for whom after the event is completed. Until
              then, letters stay completely anonymous.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone={event.identity_reveal_enabled ? "green" : "mist"}>
                {event.identity_reveal_enabled ? "Reveal enabled" : "Reveal off"}
              </Badge>
              {!completed && !archived && status !== "CANCELLED" ? (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void toggleReveal(!event.identity_reveal_enabled)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 hover:bg-lavender-50 disabled:opacity-60"
                >
                  {busy === "reveal" ? <Spinner /> : <Settings2 className="h-4 w-4" aria-hidden />}
                  {event.identity_reveal_enabled ? "Switch reveal off" : "Enable reveal"}
                </button>
              ) : null}
              <Link
                href={`/organiser/${eventId}/settings`}
                className="text-sm font-medium text-plum-700 underline"
              >
                Edit in settings
              </Link>
            </div>
          </Card>
        </div>

        <div>
          {completed ? (
            event.identity_reveal_enabled ? (
              <RevealPanel eventId={eventId} />
            ) : (
              <Card>
                <h2 className="mb-2 font-display text-xl text-plum-900">Who wrote for whom stays a secret</h2>
                <p className="text-sm text-mist-600">
                  Identity reveal wasn’t enabled for this event, so nobody — organisers included — can see the pairings
                  through the app. If you’d like to reveal them now, switch reveal on above.
                </p>
              </Card>
            )
          ) : (
            <Card>
              <h2 className="mb-2 font-display text-xl text-plum-900">Optional identity reveal</h2>
              <p className="text-sm text-mist-600">
                The reveal appears here once the exchange is complete and reveal is enabled. Letters stay anonymous
                until then.
              </p>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmComplete}
        title="Mark this exchange complete?"
        confirmLabel="Mark complete"
        cancelLabel="Not yet"
        busy={busy !== null}
        onCancel={() => setConfirmComplete(false)}
        onConfirm={() => void act("complete")}
      >
        <p>
          Completing wraps up the event. Letters stay available to read, and identity reveal (if enabled) becomes
          available to participants.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmArchive}
        title="Archive this event?"
        confirmLabel="Archive"
        cancelLabel="Keep it visible"
        busy={busy !== null}
        onCancel={() => setConfirmArchive(false)}
        onConfirm={() => void act("archive")}
      >
        <p>
          Archived events move to the bottom of your list and can’t be edited any longer. Participants can still read the
          letters they received.
        </p>
      </ConfirmDialog>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-lavender-50/70 px-4 py-3">
      <dt className="text-xs font-medium uppercase tracking-wide text-mist-500">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-plum-900">{value}</dd>
    </div>
  );
}
