"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Clock, Eye, Feather, Lock, Save, Send } from "lucide-react";
import { api, errorMessage, useLoader, useMe } from "@/lib/client";
import { Badge, Card, ConfirmDialog, ErrorBanner, LoadingBlock, Notice, PageHeading, SignedOut, Spinner } from "@/components/ui";
import { firstName, when } from "@/lib/ui";
import type { ParticipantViewDTO } from "@/lib/types";

interface SaveResult {
  status: "DRAFT" | "SUBMITTED";
  submitted_at: string | null;
  updated_at: string | null;
  already_submitted: boolean;
}

export default function WriteLetterPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = typeof params?.eventId === "string" ? params.eventId : "";
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const { data, error, loading, reload } = useLoader<ParticipantViewDTO>(user ? `/api/participant/events/${eventId}` : null);

  const [content, setContent] = useState("");
  const [initialised, setInitialised] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"draft" | "submit" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [needsRegenerate, setNeedsRegenerate] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/dashboard/${eventId}/write`);
  }, [meLoading, user, router, eventId]);

  // Seed the editor once from the server copy.
  useEffect(() => {
    if (!data || initialised) return;
    setContent(data.message.content || "");
    setSavedAt(data.message.updated_at);
    setInitialised(true);
  }, [data, initialised]);

  useEffect(() => {
    function beforeUnload(e: BeforeUnloadEvent) {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  const maxLength = data?.message.max_length ?? 4000;
  const remaining = maxLength - content.length;
  const tooLong = remaining < 0;
  const empty = content.trim().length === 0;

  const save = useCallback(
    async (submit: boolean) => {
      if (busy) return;
      setSaveError(null);
      setNeedsRegenerate(null);
      setBusy(submit ? "submit" : "draft");
      try {
        const res = await api<SaveResult>(`/api/participant/events/${eventId}/message`, {
          method: "PUT",
          body: { content, submit },
        });
        setDirty(false);
        setSavedAt(res.updated_at);
        setConfirmOpen(false);
        if (submit || res.status === "SUBMITTED") {
          setSubmitted(true);
        }
        await reload();
      } catch (e) {
        const msg = errorMessage(e);
        setSaveError(msg);
        setConfirmOpen(false);
        if (/redraw|reassign|regenerat/i.test(msg)) setNeedsRegenerate(msg);
      } finally {
        setBusy(null);
      }
    },
    [busy, content, eventId, reload]
  );

  const heading = useMemo(() => {
    if (!data) return "Write your letter";
    return data.assignment ? `A letter for ${data.assignment.recipient_first_name}` : "Write your letter";
  }, [data]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  if (loading) return <LoadingBlock label="Unrolling the paper…" />;
  if (error) {
    return (
      <div>
        <PageHeading title="Event unavailable" back={{ href: "/dashboard", label: "Back to your letters" }} />
        <ErrorBanner message={error.message} onRetry={() => void reload()} />
      </div>
    );
  }
  if (!data) return null;

  const ev = data.event;
  const deadline = when(data.message.deadline, ev.timezone);
  const back = { href: `/dashboard/${eventId}`, label: "Back to event" };

  if (submitted || data.message.status === "SUBMITTED") {
    return (
      <div className="mx-auto max-w-2xl fade-up">
        <PageHeading eyebrow={ev.name} title="Your letter is safely sealed" back={back} />
        <Card className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-lavender-100 text-lavender-600">
            <Feather className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="font-display text-2xl text-plum-700">Sent with kindness</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-mist-600">
            {data.assignment
              ? `${data.assignment.recipient_first_name} will receive your letter on ${when(ev.delivery_at, ev.timezone)}. `
              : ""}
            Your letter is locked now and can no longer be edited. You can re-read your own copy any time.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Link href={`/dashboard/${eventId}/preview`} className="btn-secondary">
              <Eye className="h-4 w-4" aria-hidden="true" />
              View my submitted letter
            </Link>
            <Link href={`/dashboard/${eventId}`} className="btn-primary">
              Back to event
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (!data.assignment) {
    return (
      <div className="mx-auto max-w-2xl fade-up">
        <PageHeading eyebrow={ev.name} title="Not quite yet" back={back} />
        <Notice tone="lavender" title="Names haven't been drawn yet">
          Your recipient will appear here once the organiser draws names. Check back after registration closes.
        </Notice>
        <Link href={back.href} className="btn-secondary mt-5">
          Back to event
        </Link>
      </div>
    );
  }

  if (data.message.locked) {
    return (
      <div className="mx-auto max-w-2xl fade-up">
        <PageHeading eyebrow={ev.name} title="The deadline has passed" back={back} />
        <Notice tone="amber" title={`Writing closed on ${deadline}`}>
          Letters can no longer be edited after the submission deadline. If something went wrong, contact your organiser directly.
        </Notice>
        {data.message.content.trim().length > 0 && (
          <Card className="mt-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-lavender-600">Your saved draft</p>
            <div className="whitespace-pre-wrap font-display text-lg leading-relaxed text-plum-700">{data.message.content}</div>
          </Card>
        )}
        <Link href={back.href} className="btn-secondary mt-5">
          Back to event
        </Link>
      </div>
    );
  }

  const recipientName = data.assignment.recipient_first_name;
  const recipientFull = firstName(data.assignment.recipient_name);

  return (
    <div className="mx-auto max-w-2xl fade-up">
      <PageHeading
        eyebrow={ev.name}
        title={heading}
        back={back}
        actions={<Badge tone={data.message.status === "DRAFT" ? "lavender" : "mist"}>Draft</Badge>}
      />

      <Card className="mb-4 flex flex-col gap-2 border-lavender-200 bg-lavender-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-plum-700">
          You&rsquo;re writing a personal letter to <span className="font-semibold">{recipientFull}</span>. Nobody else will
          read it — not even the organiser.
        </p>
        <p className="flex items-center gap-1.5 text-xs text-mist-500">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Submit by {deadline}
        </p>
      </Card>

      <div className="mb-4 rounded-2xl bg-lavender-50 px-4 py-3 text-xs leading-relaxed text-plum-600">
        A few gentle prompts if you get stuck: a memory you share, something you admire about {recipientName}, a small wish for their
        year, or simply what you&rsquo;d say if you handed them a cup of tea. Write like you talk — it&rsquo;s more personal than perfect.
      </div>

      <div className="mb-3">
        <h2 className="font-display text-lg text-plum-700">Dear {recipientName},</h2>
      </div>

      <textarea
        ref={textareaRef}
        aria-label={`Your letter to ${recipientName}`}
        className="input min-h-[320px] text-base leading-relaxed sm:min-h-[380px]"
        value={content}
        onChange={(e) => {
          setContent(e.target.value);
          setDirty(true);
          setSavedAt(null);
        }}
        placeholder={`Write from the heart. You can use paragraph breaks and line breaks — they'll be kept just as you write them.\n\nDear ${recipientName}, ...`}
        spellCheck
        maxLength={maxLength + 500}
      />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={tooLong ? "font-semibold text-rose-600" : remaining < 100 ? "text-amber-600" : "text-mist-500"}>
          {content.length.toLocaleString()} / {maxLength.toLocaleString()} characters
          {tooLong ? " — shorten your letter to submit" : remaining < 100 ? ` — ${remaining} left` : ""}
        </span>
        <span className="text-mist-500" aria-live="polite">
          {busy === "draft"
            ? "Saving…"
            : dirty
              ? "Unsaved changes"
              : savedAt
                ? `Draft saved · ${new Date(savedAt).toLocaleTimeString()}`
                : ""}
        </span>
      </div>

      {saveError && (
        <div className="mt-4">
          <ErrorBanner message={saveError} />
        </div>
      )}
      {needsRegenerate && (
        <div className="mt-4">
          <Notice tone="amber" title="Your recipient changed">
            The organiser redrew names, so your recipient is now {recipientName}. Your draft text is still here — please review it
            before submitting.
          </Notice>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void save(false)}
          disabled={busy !== null || empty || tooLong || !dirty}
        >
          {busy === "draft" ? <Spinner /> : <Save className="h-4 w-4" aria-hidden="true" />}
          Save draft
        </button>
        <Link href={`/dashboard/${eventId}/preview`} className="btn-secondary" onClick={(e) => dirty && e.preventDefault()} aria-disabled={dirty}>
          <Eye className="h-4 w-4" aria-hidden="true" />
          Preview
        </Link>
        <button
          type="button"
          className="btn-primary sm:ml-auto"
          onClick={() => setConfirmOpen(true)}
          disabled={busy !== null || empty || tooLong}
        >
          {busy === "submit" ? <Spinner /> : <Send className="h-4 w-4" aria-hidden="true" />}
          Submit final letter
        </button>
      </div>
      <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-mist-500">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Saving a draft keeps it private and editable. Submitting locks your letter for good — you can&rsquo;t edit it after submitting,
        even before the deadline. Save a draft first if you want to preview.
      </p>
      {dirty && (
        <p className="mt-2 text-xs text-amber-700">
          You have unsaved changes — save your draft before opening the preview so you can see the latest version.
        </p>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={`Send your letter to ${recipientName}?`}
        confirmLabel="Submit final letter"
        cancelLabel="Keep editing"
        tone="primary"
        busy={busy === "submit"}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void save(true)}
      >
        <p>
          Once submitted your letter is final: it can&rsquo;t be edited, and it will be delivered to {recipientFull} on{" "}
          {when(ev.delivery_at, ev.timezone)}.
        </p>
        <p className="mt-2 text-xs text-mist-500">Tip: preview it first if you haven&rsquo;t. Use &ldquo;Keep editing&rdquo; to go back.</p>
      </ConfirmDialog>
    </div>
  );
}
