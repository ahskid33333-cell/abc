"use client";

import { Sparkles, Users } from "lucide-react";
import { Badge, Card, EmptyState, ErrorBanner, LoadingBlock, Notice } from "./ui";
import { useLoader } from "@/lib/client";
import type { RevealDTO } from "@/lib/types";

/**
 * Optional identity reveal. Shows who wrote for whom, but only after the event
 * has been completed AND the organiser enabled the reveal. The API enforces
 * both rules; the UI merely explains what is happening.
 */
export default function RevealPanel({ eventId, enabled }: { eventId: string; enabled?: boolean }) {
  const { data, error, loading, reload } = useLoader<{ reveal: RevealDTO }>(`/api/participant/events/${eventId}/reveal`);

  if (loading) return <LoadingBlock label="Checking the reveal…" />;
  if (error) {
    const code = (error as { code?: string }).code || "";
    if (code === "REVEAL_NOT_ENABLED" || code === "REVEAL_DISABLED") {
      return (
        <Notice tone="lavender" title="Identity reveal isn&rsquo;t enabled for this event">
          Whatever was written for you stays anonymous — it is only the sender&rsquo;s choice to share their name.
        </Notice>
      );
    }
    if (code === "EVENT_NOT_COMPLETED" || code === "REVEAL_NOT_AVAILABLE" || code === "EVENT_NOT_DELIVERED") {
      return (
        <Notice tone="lavender" title="Not yet — the reveal opens after delivery">
          Once the event is completed, and if the organiser enabled the reveal, you&rsquo;ll see who drew your name here. Reload this
          page after the event has finished.
          <button type="button" className="link mt-2 block text-sm" onClick={() => void reload()}>
            Check again
          </button>
        </Notice>
      );
    }
    return <ErrorBanner message={error.message} onRetry={() => void reload()} />;
  }

  const reveal = data?.reveal;
  if (!reveal) {
    return (
      <EmptyState icon={<Users className="h-7 w-7" />} title="Nothing to reveal">
        <p>The organiser needs to complete the event before names can be revealed.</p>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      {enabled === false && (
        <Notice tone="lavender" title="About this reveal">
          The organiser has enabled identity reveal for this completed event.
        </Notice>
      )}
      {reveal.my_sender_name && (
        <Card className="border-lavender-300 bg-lavender-50/80 text-center">
          <Sparkles className="mx-auto mb-2 h-5 w-5 text-lavender-600" aria-hidden="true" />
          <p className="text-sm text-mist-600">The letter you received was written by</p>
          <p className="mt-1 font-display text-3xl text-plum-700">{reveal.my_sender_name}</p>
        </Card>
      )}
      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-display text-xl text-plum-700">Who wrote for whom</h2>
          <Badge tone="lavender">{reveal.event_name}</Badge>
        </div>
        {reveal.pairs.length === 0 ? (
          <p className="text-sm text-mist-600">No pairs to show.</p>
        ) : (
          <ul className="divide-y divide-lavender-100">
            {reveal.pairs.map((p, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                <span className="font-medium text-plum-700">{p.giver_name}</span>
                <span className="text-mist-400" aria-hidden="true">
                  wrote a letter for
                </span>
                <span className="font-medium text-plum-700">{p.recipient_name}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
