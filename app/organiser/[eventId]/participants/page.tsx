"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { BellRing, Copy, Link2, Mail, Trash2, UserMinus, UserPlus } from "lucide-react";
import { api, errorMessage, useLoader, useMe } from "@/lib/client";
import {
  Badge,
  Card,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingBlock,
  Notice,
  PageHeading,
  SignedOut,
  Spinner,
} from "@/components/ui";
import OrganiserTabs from "@/components/OrganiserTabs";
import { STATUS_LABELS, STATUS_TONES, maskEmail, when, type Tone } from "@/lib/ui";
import type { AdminEventView, AdminParticipantDTO, InvitationDTO } from "@/lib/types";

const SUBMISSION_TONE: Record<AdminParticipantDTO["submission_status"], Tone> = {
  NOT_APPLICABLE: "mist",
  NOT_ASSIGNED: "mist",
  NOT_STARTED: "amber",
  DRAFT: "lavender",
  SUBMITTED: "green",
};

const SUBMISSION_LABEL: Record<AdminParticipantDTO["submission_status"], string> = {
  NOT_APPLICABLE: "Not applicable",
  NOT_ASSIGNED: "No recipient yet",
  NOT_STARTED: "Not started",
  DRAFT: "Draft saved",
  SUBMITTED: "Letter submitted",
};

function inviteUrl(inv: InvitationDTO): string {
  const path = inv.link_path || `/join/${inv.token}`;
  if (typeof window === "undefined") return path;
  return `${window.location.origin}${path}`;
}

export default function ParticipantsPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = params.eventId;
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const { data, error, loading, reload } = useLoader<AdminEventView>(user ? `/api/events/${eventId}` : null);

  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionOk, setActionOk] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [sendInviteEmail, setSendInviteEmail] = useState(true);
  const [lastInvite, setLastInvite] = useState<InvitationDTO | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<AdminParticipantDTO | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState<AdminParticipantDTO | null>(null);
  const [reminderNote, setReminderNote] = useState<string | null>(null);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/organiser/${eventId}/participants`);
  }, [meLoading, user, router, eventId]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  if (loading) return <LoadingBlock label="Loading participants…" />;
  if (error || !data) {
    return (
      <div>
        <PageHeading title="Event unavailable" back={{ href: "/organiser", label: "All events" }} />
        <ErrorBanner message={error?.message || "We couldn’t find that event."} onRetry={() => void reload()} />
      </div>
    );
  }

  const { event, participants, invitations, counts, pending_recovery } = data;
  const status = event.status;
  const cancelled = status === "CANCELLED";
  const archived = Boolean(event.archived_at);
  const assignmentsExist = Boolean(event.assignments_generated_at);
  const released = Boolean(event.released_at) || status === "DELIVERED" || status === "COMPLETED";
  const canAddPeople = !archived && !cancelled && ["DRAFT", "REGISTRATION_OPEN", "REGISTRATION_CLOSED"].includes(status) && !assignmentsExist;
  const activeInvites = invitations.filter((i) => i.state === "ACTIVE");

  async function addParticipant(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy("add");
    setActionError(null);
    setActionOk(null);
    setLastInvite(null);
    try {
      const res = await api<{ invitation: InvitationDTO; email?: { status: string } }>(
        `/api/events/${eventId}/invitations`,
        {
          method: "POST",
          body: {
            email: inviteEmail.trim() || undefined,
            name: inviteName.trim() || undefined,
            send_email: sendInviteEmail,
          },
        }
      );
      setLastInvite(res.invitation);
      setInviteEmail("");
      setInviteName("");
      const emailStatus = res.email?.status;
      setActionOk(
        emailStatus === "SENT"
          ? "Invitation created and emailed."
          : sendInviteEmail
            ? "Invitation created. The email couldn’t be sent — copy the link and share it yourself."
            : "Invitation created. Share the link with your friend."
      );
      await reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function revokeInvite(inv: InvitationDTO) {
    setBusy(`revoke:${inv.id}`);
    setActionError(null);
    setActionOk(null);
    try {
      await api(`/api/events/${eventId}/invitations/${inv.id}`, { method: "DELETE" });
      setActionOk("Invitation link revoked.");
      await reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function removeParticipant(p: AdminParticipantDTO) {
    setConfirmRemove(null);
    setBusy(`remove:${p.id}`);
    setActionError(null);
    setActionOk(null);
    try {
      await api(`/api/events/${eventId}/participants/${p.id}`, { method: "DELETE" });
      setActionOk(`${p.name} was removed from the event.`);
      await reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function withdrawParticipant(p: AdminParticipantDTO) {
    setConfirmWithdraw(null);
    setBusy(`withdraw:${p.id}`);
    setActionError(null);
    setActionOk(null);
    try {
      const res = await api<{ result: { status: string; requires_regeneration: boolean } }>(
        `/api/events/${eventId}/participants/${p.id}`,
        { method: "POST", body: { action: "withdraw" } }
      );
      setActionOk(
        res.result.requires_regeneration
          ? `${p.name} has withdrawn. Names were drawn already — review the situation on the overview page before redrawing.`
          : `${p.name} has withdrawn.`
      );
      await reload();
    } catch (err) {
      setActionError(errorMessage(err));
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
          ? "Everyone who needs to has already submitted."
          : `Reminders: ${s.sent} sent, ${s.skipped} skipped, ${s.failed} failed.` +
              (s.failed > 0 ? " Some reminders couldn’t be emailed." : "")
      );
      await reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const inputBase =
    "w-full rounded-2xl border border-lavender-200 bg-white/90 px-4 py-3 text-base text-plum-900 placeholder:text-mist-500 outline-none transition focus:border-lavender-400 focus:ring-4 focus:ring-lavender-100";

  return (
    <div className="fade-up">
      <PageHeading
        eyebrow={event.name}
        title="People"
        description="Invite friends, keep track of who has joined, and follow submission progress without ever reading a letter."
        back={{ href: `/organiser/${eventId}`, label: "Event overview" }}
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
      {pending_recovery ? (
        <div className="mb-4">
          <Notice tone="amber" title="A withdrawn participant changed the circle">
            Names were drawn before someone left.{" "}
            <Link href={`/organiser/${eventId}`} className="font-medium underline">
              Review the redraw option on the overview page
            </Link>
            .
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-5">
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl text-plum-900">Participants</h2>
              <div className="flex flex-wrap gap-2 text-sm text-mist-600">
                <Badge tone="green">{counts.registered} registered</Badge>
                <Badge tone="amber">{counts.invited} invited</Badge>
                {counts.withdrawn > 0 ? <Badge tone="mist">{counts.withdrawn} withdrawn</Badge> : null}
              </div>
            </div>

            {participants.length === 0 ? (
              <EmptyState icon={<UserPlus className="h-6 w-6" aria-hidden />} title="No one has joined yet">
                <p>Create an invitation link and share it with the people you want to include.</p>
              </EmptyState>
            ) : (
              <ul className="space-y-3">
                {participants.map((p) => {
                  const canRemoveNow = !archived && !cancelled && !assignmentsExist;
                  const canWithdrawNow = !archived && !cancelled && assignmentsExist && !released;
                  return (
                    <li
                      key={p.id}
                      className="rounded-2xl border border-lavender-100 bg-white/80 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-plum-900">{p.name}</p>
                          <p className="truncate text-sm text-mist-600">{p.email}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Badge tone={p.status === "REGISTERED" ? "green" : p.status === "INVITED" ? "amber" : "mist"}>
                              {p.status === "REGISTERED" ? "Registered" : p.status === "INVITED" ? "Invited" : "Withdrawn"}
                            </Badge>
                            <Badge tone={SUBMISSION_TONE[p.submission_status]}>{SUBMISSION_LABEL[p.submission_status]}</Badge>
                            {p.has_letter ? (
                              <Badge tone={p.letter_read ? "green" : "lavender"}>
                                {p.letter_read ? "Opened their letter" : "Letter delivered"}
                              </Badge>
                            ) : null}
                          </div>
                          {p.submitted_at ? (
                            <p className="mt-2 text-xs text-mist-500">
                              Submitted {when(p.submitted_at, event.timezone)}
                            </p>
                          ) : null}
                        </div>
                        {canRemoveNow && p.status !== "WITHDRAWN" ? (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => setConfirmRemove(p)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                          >
                            {busy === `remove:${p.id}` ? <Spinner /> : <Trash2 className="h-4 w-4" aria-hidden />} Remove
                          </button>
                        ) : null}
                        {canWithdrawNow && p.status === "REGISTERED" ? (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => setConfirmWithdraw(p)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm font-medium text-amber-700 transition hover:bg-amber-50 disabled:opacity-50"
                          >
                            {busy === `withdraw:${p.id}` ? <Spinner /> : <UserMinus className="h-4 w-4" aria-hidden />}{" "}
                            Mark withdrawn
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {assignmentsExist && !released && !archived && !cancelled ? (
              <p className="mt-4 text-xs text-mist-500">
                Names have been drawn, so participants can no longer be removed outright. If someone has to leave, mark
                them withdrawn instead — you’ll stay in control of any redraw.
              </p>
            ) : null}
          </Card>

          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl text-plum-900">Invitation links</h2>
              {["ASSIGNED", "MESSAGE_SUBMISSION", "READY_FOR_DELIVERY"].includes(status) ? (
                <button
                  type="button"
                  disabled={busy !== null || counts.not_started + counts.draft === 0}
                  onClick={sendReminders}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 hover:bg-lavender-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy === "remind" ? <Spinner /> : <BellRing className="h-4 w-4" aria-hidden />} Remind unfinished writers
                </button>
              ) : null}
            </div>

            {activeInvites.length === 0 ? (
              <p className="text-sm text-mist-600">No active invitation links. Links you create appear here.</p>
            ) : (
              <ul className="space-y-3">
                {activeInvites.map((inv) => (
                  <li key={inv.id} className="rounded-2xl border border-lavender-100 bg-lavender-50/50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-medium text-plum-900">
                          <Link2 className="h-4 w-4 shrink-0" aria-hidden />
                          {inv.invited_email ? maskEmail(inv.invited_email) : "Open link (share privately)"}
                        </p>
                        <p className="mt-1 break-all rounded-lg bg-white/80 px-2 py-1 font-mono text-xs text-mist-700">
                          {typeof window !== "undefined" ? inviteUrl(inv) : inv.link_path}
                        </p>
                        <p className="mt-1 text-xs text-mist-500">
                          Created {when(inv.created_at, event.timezone)}
                          {inv.expires_at ? ` · expires ${when(inv.expires_at, event.timezone)}` : ""}
                          {inv.uses > 0 ? ` · joined ${inv.uses} time(s)` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <CopyButton value={typeof window !== "undefined" ? inviteUrl(inv) : inv.link_path} />
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => revokeInvite(inv)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          {busy === `revoke:${inv.id}` ? <Spinner /> : <Trash2 className="h-4 w-4" aria-hidden />} Revoke
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <h2 className="mb-1 font-display text-xl text-plum-900">Add someone</h2>
            <p className="mb-4 text-sm text-mist-600">
              Creates a unique invitation link. If you add an email address they’ll receive the link directly (when
              email is configured), and only that address can use it.
            </p>
            {canAddPeople ? (
              <form onSubmit={addParticipant} className="space-y-4">
                <Field label="Their name" optional hint="Used to greet them; they can adjust it when they join.">
                  <input
                    className={inputBase}
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Alex"
                    maxLength={120}
                  />
                </Field>
                <Field label="Email address" optional hint="Optional but recommended — it locks the link to their address.">
                  <input
                    type="email"
                    className={inputBase}
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="alex@example.com"
                    maxLength={254}
                  />
                </Field>
                <label className="flex cursor-pointer items-start gap-3 text-sm text-mist-700">
                  <input
                    type="checkbox"
                    className="mt-1 h-5 w-5 rounded border-lavender-300 text-plum-700 focus:ring-lavender-300"
                    checked={sendInviteEmail}
                    onChange={(e) => setSendInviteEmail(e.target.checked)}
                  />
                  <span>Email them the invitation link (requires an email address)</span>
                </label>
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-plum-700 px-5 py-3 font-medium text-white shadow-soft transition hover:bg-plum-800 disabled:opacity-60"
                >
                  {busy === "add" ? <Spinner /> : <Mail className="h-4 w-4" aria-hidden />} Create invitation
                </button>
              </form>
            ) : (
              <Notice tone="lavender" title="Adding people is closed">
                {cancelled
                  ? "This event was cancelled."
                  : archived
                    ? "This event is archived."
                    : assignmentsExist
                      ? "Names have already been drawn, so new invitation links can’t be used."
                      : `Registration is ${STATUS_LABELS[status].toLowerCase()}. Invitation links no longer accept new participants.`}
              </Notice>
            )}
            {lastInvite ? (
              <div className="mt-4 rounded-2xl border border-lavender-200 bg-lavender-50/70 p-4">
                <p className="mb-2 flex items-center gap-2 text-sm font-medium text-plum-900">
                  <Copy className="h-4 w-4" aria-hidden /> Latest invitation link
                </p>
                <p className="break-all rounded-lg bg-white/80 px-2 py-1 font-mono text-xs text-mist-700">
                  {typeof window !== "undefined" ? inviteUrl(lastInvite) : lastInvite.link_path}
                </p>
                <div className="mt-2">
                  <CopyButton value={typeof window !== "undefined" ? inviteUrl(lastInvite) : lastInvite.link_path} />
                </div>
              </div>
            ) : null}
          </Card>

          <Card>
            <h2 className="mb-3 font-display text-xl text-plum-900">Submission progress</h2>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-green-50 px-2 py-3">
                <dt className="text-xs text-green-700">Submitted</dt>
                <dd className="text-2xl font-semibold text-green-800">{counts.submitted}</dd>
              </div>
              <div className="rounded-xl bg-lavender-50 px-2 py-3">
                <dt className="text-xs text-plum-700">Drafts</dt>
                <dd className="text-2xl font-semibold text-plum-900">{counts.draft}</dd>
              </div>
              <div className="rounded-xl bg-amber-50 px-2 py-3">
                <dt className="text-xs text-amber-700">Not started</dt>
                <dd className="text-2xl font-semibold text-amber-800">{counts.not_started}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-mist-500">
              Status only — letter contents and sender/recipient pairings are never shown in the organiser interface.
            </p>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemove !== null}
        title={confirmRemove ? `Remove ${confirmRemove.name}?` : "Remove participant?"}
        confirmLabel="Remove"
        tone="danger"
        busy={busy !== null}
        onCancel={() => setConfirmRemove(null)}
        onConfirm={() => {
          if (confirmRemove) void removeParticipant(confirmRemove);
        }}
      >
        <p>
          They will be taken off the list and their invitation link will stop working. Names haven’t been drawn yet, so
          no assignments are affected.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmWithdraw !== null}
        title={confirmWithdraw ? `Mark ${confirmWithdraw.name} as withdrawn?` : "Mark participant as withdrawn?"}
        confirmLabel="Mark withdrawn"
        busy={busy !== null}
        onCancel={() => setConfirmWithdraw(null)}
        onConfirm={() => {
          if (confirmWithdraw) void withdrawParticipant(confirmWithdraw);
        }}
      >
        <p>
          Names have already been drawn. Their secret santa will be paused, and you’ll get the option to redraw names for
          the remaining people before letters are released. Assignments are never regenerated silently.
        </p>
      </ConfirmDialog>
    </div>
  );
}
