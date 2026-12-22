"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Mail, MailOpen, Sparkles } from "lucide-react";
import { api, useLoader, useMe } from "@/lib/client";
import { Card, ErrorBanner, LoadingBlock, PageHeading, SignedOut, Spinner } from "@/components/ui";
import { LetterContent } from "@/components/LetterPaper";
import { when } from "@/lib/ui";
import type { LetterDTO, ParticipantViewDTO } from "@/lib/types";

export default function ReceivedLetterPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = typeof params?.eventId === "string" ? params.eventId : "";
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const { data, error, loading, reload } = useLoader<{ letter: LetterDTO | null }>(
    user ? `/api/participant/events/${eventId}/letter` : null
  );
  const view = useLoader<ParticipantViewDTO>(user ? `/api/participant/events/${eventId}` : null);
  const [opened, setOpened] = useState(false);
  const [readAt, setReadAt] = useState<string | null>(null);
  const marked = useRef(false);
  const [markError, setMarkError] = useState<string | null>(null);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/dashboard/${eventId}/letter`);
  }, [meLoading, user, router, eventId]);

  const letter = data?.letter ?? null;

  useEffect(() => {
    if (!letter || marked.current) return;
    if (letter.read_at) {
      setReadAt(letter.read_at);
      marked.current = true;
      return;
    }
    marked.current = true;
    (async () => {
      try {
        const res = await api<{ read_at: string | null }>(`/api/participant/events/${eventId}/letter`, {
          method: "POST",
          body: { action: "read" },
        });
        setReadAt(res.read_at);
      } catch (e) {
        setMarkError("Your letter is open, but we couldn't save your read status. It's still safely delivered.");
      }
    })();
  }, [letter, eventId]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  const back = { href: `/dashboard/${eventId}`, label: "Back to event" };

  if (loading) return <LoadingBlock label="Checking your letter box…" />;

  if (error) {
    return (
      <div className="mx-auto max-w-2xl fade-up">
        <PageHeading eyebrow={view.data?.event.name} title="Your letter" back={back} />
        <ErrorBanner message={error.message} onRetry={() => void reload()} />
      </div>
    );
  }

  if (!letter) {
    const ev = view.data?.event;
    return (
      <div className="mx-auto max-w-2xl fade-up">
        <PageHeading eyebrow={ev?.name} title="No letter yet" back={back} />
        <Card className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-lavender-100 text-lavender-600">
            <Mail className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="font-display text-2xl text-plum-700">Still on its way</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-mist-600">
            {view.loading
              ? "Checking when your letter will be delivered…"
              : ev
                ? `Your letter is due to arrive on ${when(ev.delivery_at, ev.timezone)}. There's nothing to do — it will appear right here the moment it's delivered.`
                : "Your letter hasn't arrived yet. Check back soon."}
          </p>
          {ev && (ev.status === "READY_FOR_DELIVERY" || ev.status === "DELIVERED" || ev.status === "COMPLETED") && (
            <p className="mt-3 text-xs text-mist-500">
              Delivery has been released by the system — if you expected a letter, ask your organiser to check on it.
            </p>
          )}
          <Link href={back.href} className="btn-secondary mt-6">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to event
          </Link>
        </Card>
      </div>
    );
  }

  const delivered = when(letter.delivered_at, view.data?.event.timezone || "UTC");
  const zone = view.data?.event.timezone || "UTC";

  return (
    <div className="mx-auto max-w-2xl fade-up">
      <PageHeading
        eyebrow={letter.event_name}
        title="A letter for you"
        description="Someone in your group wrote this just for you. Take your time."
        back={back}
        actions={
          <button type="button" className="btn-secondary btn-sm" onClick={() => setOpened((v) => !v)}>
            {opened ? <Mail className="h-3.5 w-3.5" aria-hidden="true" /> : <MailOpen className="h-3.5 w-3.5" aria-hidden="true" />}
            {opened ? "Show letter" : "Close envelope"}
          </button>
        }
      />

      {opened ? (
        <Card className="text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-lavender-100 text-lavender-600">
            <Mail className="h-8 w-8" aria-hidden="true" />
          </div>
          <p className="font-display text-lg text-plum-700">An envelope with your name on it</p>
          <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-mist-600">
            Folded gently, sealed with care. Open it when you&rsquo;re ready.
          </p>
          <button type="button" className="btn-primary mt-5" onClick={() => setOpened(false)}>
            <MailOpen className="h-4 w-4" aria-hidden="true" />
            Open the envelope
          </button>
        </Card>
      ) : (
        <>
          <div className="letter-paper fade-up">
            <p className="mb-6 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-lavender-600">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Delivered {delivered} ({zone})
            </p>
            <LetterContent content={letter.content} />
            <p className="mt-8 border-t border-dashed border-lavender-200 pt-4 font-display text-lg italic text-mist-500">
              With warmth, from someone in {letter.event_name}
            </p>
          </div>

          <Card className="mt-5">
            <p className="text-sm leading-relaxed text-mist-600">
              This letter was written anonymously. Its author&rsquo;s name isn&rsquo;t shown anywhere on this page, and it never can be
              found by refreshing or inspecting the page.
              {view.data?.event.identity_reveal_enabled
                ? " Once the organiser completes the event, they may reveal who wrote for whom in the optional reveal page."
                : " The organiser didn't enable an identity reveal for this event."}
            </p>
            {readAt && (
              <p className="mt-2 text-xs text-mist-500" aria-live="polite">
                Opened and marked as read · {new Date(readAt).toLocaleString()}
              </p>
            )}
            {markError && <p className="mt-2 text-xs text-amber-700">{markError}</p>}
          </Card>

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button type="button" className="btn-secondary" onClick={() => setOpened(true)}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              Fold it back into the envelope
            </button>
            {view.data?.event.status === "COMPLETED" && view.data.event.identity_reveal_enabled && (
              <Link href={`/dashboard/${eventId}/reveal`} className="btn-primary">
                See the reveal
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}
