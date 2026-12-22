"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, Feather, Gift, Inbox, Mail, Plus, Users } from "lucide-react";
import { useLoader, useMe } from "@/lib/client";
import { Badge, Card, EmptyState, ErrorBanner, LoadingBlock, PageHeading, SignedOut, Spinner } from "@/components/ui";
import { STATUS_LABELS, STATUS_TONES, SUBMISSION_LABELS, when } from "@/lib/ui";
import type { MyEventDTO } from "@/lib/types";

export default function DashboardPage() {
  const { user, loading: meLoading, failed } = useMe();
  const router = useRouter();
  const { data, error, loading, reload } = useLoader<{ events: MyEventDTO[]; user: { id: string; name: string; email: string } }>(
    user ? "/api/me/events" : null
  );

  useEffect(() => {
    if (!meLoading && !user) router.replace("/login?next=/dashboard");
  }, [meLoading, user, router]);

  if (meLoading) return <LoadingBlock label="Opening your letter box…" />;
  if (failed) return <ErrorBanner message="We couldn't check your session. Please refresh the page." />;
  if (!user) return <SignedOut />;

  const events = data?.events || [];
  const participating = events.filter((e) => e.participant_status && e.participant_status !== "INVITED" && e.participant_status !== "WITHDRAWN" && e.status !== "CANCELLED");
  const hosted = events.filter((e) => e.is_organiser);

  return (
    <div className="fade-up">
      <PageHeading
        eyebrow={`Hello, ${user.name.split(/\s+/)[0]}`}
        title="Your letters"
        description="Every Secret Santa event you&rsquo;re part of, in one calm place."
        actions={
          <Link href="/organiser" className="btn-secondary btn-sm">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Host an event
          </Link>
        }
      />

      {error && <div className="mb-5"><ErrorBanner message={error.message} onRetry={() => void reload()} /></div>}

      {loading ? (
        <LoadingBlock label="Gathering your events…" />
      ) : participating.length === 0 ? (
        <EmptyState
          icon={<Gift className="h-7 w-7" />}
          title="No events yet"
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link href="/organiser" className="btn-primary">
                Host an event
              </Link>
            </div>
          }
        >
          <p>
            When a friend organises an event and sends you an invitation link, register with it and the event will appear
            here — ready for you to write and read letters.
          </p>
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {participating.map((ev) => {
            const assigned = ev.assignment_ready;
            const sub = SUBMISSION_LABELS[ev.message_status] || SUBMISSION_LABELS.NOT_ASSIGNED;
            return (
              <Card key={ev.id} className="flex flex-col">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-xl text-plum-700">{ev.name}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-mist-500">
                      <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                      Letters arrive {when(ev.delivery_at, ev.timezone)}
                    </p>
                  </div>
                  <Badge tone={STATUS_TONES[ev.status]}>{STATUS_LABELS[ev.status]}</Badge>
                </div>

                <dl className="mb-4 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-2xl bg-lavender-50 px-3 py-2">
                    <dt className="text-mist-500">Your letter</dt>
                    <dd className="mt-0.5 font-medium text-plum-700">{assigned ? sub.label : "Waiting for names"}</dd>
                  </div>
                  <div className="rounded-2xl bg-lavender-50 px-3 py-2">
                    <dt className="text-mist-500">Writing deadline</dt>
                    <dd className="mt-0.5 font-medium text-plum-700">{when(ev.submission_deadline, ev.timezone)}</dd>
                  </div>
                </dl>

                <div className="mt-auto flex flex-wrap gap-2">
                  {ev.letter_available ? (
                    <Link href={`/dashboard/${ev.id}/letter`} className="btn-primary btn-sm">
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                      {ev.letter_read ? "Re-read your letter" : "Open your letter"}
                    </Link>
                  ) : assigned && ev.message_status !== "SUBMITTED" && ev.status !== "DELIVERED" && ev.status !== "COMPLETED" ? (
                    <Link href={`/dashboard/${ev.id}/write`} className="btn-primary btn-sm">
                      <Feather className="h-3.5 w-3.5" aria-hidden="true" />
                      {ev.message_status === "DRAFT" ? "Keep writing" : "Write your letter"}
                    </Link>
                  ) : null}
                  <Link href={`/dashboard/${ev.id}`} className="btn-secondary btn-sm">
                    View event
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {hosted.length > 0 && (
        <section className="mt-10">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl text-plum-700">Events you organise</h2>
            <Link href="/organiser" className="link text-sm">
              Open organiser view
            </Link>
          </div>
          <div className="space-y-2">
            {hosted.map((ev) => (
              <Link
                key={ev.id}
                href={`/organiser/${ev.id}`}
                className="card flex items-center justify-between gap-3 p-4 transition hover:border-lavender-300"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lavender-100 text-lavender-600">
                    <Users className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-plum-700">{ev.name}</span>
                    <span className="block text-xs text-mist-500">{STATUS_LABELS[ev.status]}</span>
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={STATUS_TONES[ev.status]}>{STATUS_LABELS[ev.status]}</Badge>
                  <ArrowRight className="h-4 w-4 text-mist-400" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
