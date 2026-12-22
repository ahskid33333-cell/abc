"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useLoader, useMe } from "@/lib/client";
import { Card, LoadingBlock, PageHeading, SignedOut } from "@/components/ui";
import RevealPanel from "@/components/RevealPanel";
import { when } from "@/lib/ui";
import type { ParticipantViewDTO } from "@/lib/types";

export default function RevealPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = typeof params?.eventId === "string" ? params.eventId : "";
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const view = useLoader<ParticipantViewDTO>(user ? `/api/participant/events/${eventId}` : null);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/dashboard/${eventId}/reveal`);
  }, [meLoading, user, router, eventId]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  if (view.loading) return <LoadingBlock label="Opening the reveal…" />;

  const ev = view.data?.event;
  const completed = ev?.status === "COMPLETED";

  return (
    <div className="mx-auto max-w-2xl fade-up">
      <PageHeading
        eyebrow={ev?.name || "Event reveal"}
        title="The reveal"
        description="When the event is complete and the organiser has chosen to reveal names, you can see who wrote for whom."
        back={{ href: `/dashboard/${eventId}`, label: "Back to event" }}
      />

      {!ev ? (
        <Card>
          <p className="text-sm text-mist-600">We couldn&rsquo;t find this event for your account.</p>
          <Link href="/dashboard" className="btn-secondary mt-4">
            Back to your letters
          </Link>
        </Card>
      ) : !completed ? (
        <Card>
          <h2 className="font-display text-xl text-plum-700">Not yet</h2>
          <p className="mt-2 text-sm leading-relaxed text-mist-600">
            The reveal opens after the event is completed — letters are delivered on {when(ev.delivery_at, ev.timezone)}, and the
            organiser marks the event complete afterwards.
          </p>
          <Link href={`/dashboard/${eventId}`} className="btn-secondary mt-5">
            Back to event
          </Link>
        </Card>
      ) : !ev.identity_reveal_enabled ? (
        <Card>
          <h2 className="font-display text-xl text-plum-700">Kept secret by choice</h2>
          <p className="mt-2 text-sm leading-relaxed text-mist-600">
            The organiser didn&rsquo;t enable identity reveal for this event, so sender identities stay private. That&rsquo;s part of the
            charm — someone wrote to you just because.
          </p>
          <Link href={`/dashboard/${eventId}`} className="btn-secondary mt-5">
            Back to event
          </Link>
        </Card>
      ) : (
        <RevealPanel eventId={eventId} enabled={ev.identity_reveal_enabled} />
      )}
    </div>
  );
}
