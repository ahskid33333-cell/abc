"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Lock, PencilLine, Send } from "lucide-react";
import { api, errorMessage, useLoader, useMe } from "@/lib/client";
import { Badge, Card, ConfirmDialog, ErrorBanner, LoadingBlock, Notice, PageHeading, SignedOut, Spinner } from "@/components/ui";
import { LetterContent } from "@/components/LetterPaper";
import { when } from "@/lib/ui";
import type { ParticipantViewDTO } from "@/lib/types";

export default function PreviewLetterPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = typeof params?.eventId === "string" ? params.eventId : "";
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const { data, error, loading, reload } = useLoader<ParticipantViewDTO>(user ? `/api/participant/events/${eventId}` : null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/dashboard/${eventId}/preview`);
  }, [meLoading, user, router, eventId]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  if (loading) return <LoadingBlock label="Folding the letter…" />;
  if (error || !data) {
    return (
      <div>
        <PageHeading title="Preview unavailable" back={{ href: `/dashboard/${eventId}`, label: "Back to event" }} />
        <ErrorBanner message={error?.message || "We couldn't open this letter."} onRetry={() => void reload()} />
      </div>
    );
  }

  const ev = data.event;
  const back = { href: `/dashboard/${eventId}`, label: "Back to event" };
  const content = data.message.content || "";
  const isSubmitted = data.message.status === "SUBMITTED";
  const locked = data.message.locked;

  if (!data.assignment) {
    return (
      <div className="mx-auto max-w-2xl fade-up">
        <PageHeading eyebrow={ev.name} title="Nothing to preview yet" back={back} />
        <Notice tone="lavender" title="Your recipient hasn't been assigned yet">
          Come back after the organiser draws names.
        </Notice>
      </div>
    );
  }

  if (content.trim().length === 0) {
    return (
      <div className="mx-auto max-w-2xl fade-up">
        <PageHeading eyebrow={ev.name} title="Nothing written yet" back={back} />
        <Notice tone="lavender" title="Your letter is empty">
          Write something first, then come back to preview how it will feel for {data.assignment.recipient_first_name}.
        </Notice>
        {!locked && (
          <Link href={`/dashboard/${eventId}/write`} className="btn-primary mt-5">
            Start writing
          </Link>
        )}
      </div>
    );
  }

  async function submit() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/api/participant/events/${eventId}/message`, {
        method: "PUT",
        body: { content, submit: true },
      });
      setConfirmOpen(false);
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
      setConfirmOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl fade-up">
      <PageHeading
        eyebrow={ev.name}
        title="Preview"
        description={`This is how your letter will read for ${data.assignment.recipient_name}.`}
        back={back}
        actions={
          isSubmitted ? (
            <Badge tone="green">Submitted</Badge>
          ) : (
            <Badge tone={locked ? "amber" : "lavender"}>{locked ? "Locked" : "Draft preview"}</Badge>
          )
        }
      />

      <div className="letter-paper">
        <p className="mb-5 font-display text-2xl text-plum-700">Dear {data.assignment.recipient_first_name},</p>
        <LetterContent content={content} />
        <p className="mt-8 border-t border-dashed border-lavender-200 pt-4 font-display text-lg italic text-mist-500">
          With warmth, from someone who&rsquo;s glad you&rsquo;re here
        </p>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-mist-500">
        Your signature stays anonymous — the sender&rsquo;s name and email are never shown to the recipient.
      </p>

      {actionError && (
        <div className="mt-4">
          <ErrorBanner message={actionError} />
        </div>
      )}

      {isSubmitted && (
        <div className="mt-5">
          <Notice tone="green" title="This letter is submitted">
            It will be delivered on {when(ev.delivery_at, ev.timezone)}. Submitted letters can&rsquo;t be edited.
          </Notice>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link href={`/dashboard/${eventId}/write`} className="btn-secondary">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to writing
        </Link>
        {!isSubmitted && !locked && (
          <button type="button" className="btn-primary sm:ml-auto" onClick={() => setConfirmOpen(true)} disabled={busy}>
            {busy ? <Spinner /> : <Send className="h-4 w-4" aria-hidden="true" />}
            Submit final letter
          </button>
        )}
      </div>
      <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-mist-500">
        {!isSubmitted && !locked ? (
          <>
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Submitting locks your letter for good. Deadline: {when(data.message.deadline, ev.timezone)}.
          </>
        ) : (
          <>
            <PencilLine className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {isSubmitted ? "Submitted letters are final." : `Writing closed on ${when(data.message.deadline, ev.timezone)}.`}
          </>
        )}
      </p>

      <ConfirmDialog
        open={confirmOpen}
        title={`Submit your letter to ${data.assignment.recipient_first_name}?`}
        confirmLabel="Submit final letter"
        cancelLabel="Keep reviewing"
        tone="primary"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void submit()}
      >
        <p>
          After submitting you can&rsquo;t edit it any more. It will be delivered on {when(ev.delivery_at, ev.timezone)}.
        </p>
        {!isSubmitted && (
          <p className="mt-2 text-xs text-mist-500">Want a small change? Choose &ldquo;Keep reviewing&rdquo; and edit first.</p>
        )}
      </ConfirmDialog>
    </div>
  );
}
