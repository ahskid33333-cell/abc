"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, Plus, Sparkles, Users } from "lucide-react";
import { useLoader, useMe } from "@/lib/client";
import { Badge, Card, EmptyState, ErrorBanner, LoadingBlock, PageHeading, SignedOut } from "@/components/ui";
import { STATUS_LABELS, STATUS_TONES, when } from "@/lib/ui";
import type { OrganiserEventListItem } from "@/lib/types";

export default function OrganiserHome() {
  const { user, loading: meLoading } = useMe();
  const router = useRouter();
  const { data, error, loading, reload } = useLoader<{ events: OrganiserEventListItem[] }>(user ? "/api/events" : null);

  useEffect(() => {
    if (!meLoading && !user) router.replace("/login?next=/organiser");
  }, [meLoading, user, router]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;

  const events = data?.events ?? [];

  return (
    <div className="fade-up">
      <PageHeading
        eyebrow="Organiser"
        title="Events you’re hosting"
        description="Create an event, invite your friends and let the letters find their way."
        actions={
          <Link
            href="/organiser/new"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-plum-700 px-5 py-3 font-medium text-white shadow-soft transition hover:bg-plum-800 focus:outline-none focus:ring-4 focus:ring-lavender-200"
          >
            <Plus className="h-4 w-4" aria-hidden /> New event
          </Link>
        }
      />

      {loading ? <LoadingBlock label="Gathering your events…" /> : null}
      {error ? <ErrorBanner message={error.message} onRetry={() => void reload()} /> : null}

      {!loading && !error && events.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" aria-hidden />}
          title="No events yet"
          action={
            <Link
              href="/organiser/new"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-plum-700 px-5 py-3 font-medium text-white shadow-soft hover:bg-plum-800"
            >
              <Plus className="h-4 w-4" aria-hidden /> Create your first event
            </Link>
          }
        >
          <p>Start with a name, a few dates, and the people you want to bring together.</p>
        </EmptyState>
      ) : null}

      <div className="grid gap-4">
        {events.map((ev) => (
          <Card key={ev.id} className="transition hover:border-lavender-200 hover:shadow-letter">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <Badge tone={STATUS_TONES[ev.status]}>{STATUS_LABELS[ev.status]}</Badge>
                  {ev.archived_at ? <Badge tone="mist">Archived</Badge> : null}
                </div>
                <h2 className="truncate font-display text-2xl text-plum-900">{ev.name}</h2>
                {ev.description ? <p className="mt-1 line-clamp-2 text-sm text-mist-600">{ev.description}</p> : null}
              </div>
              <Link
                href={`/organiser/${ev.id}`}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-lavender-200 bg-white px-4 py-2 text-sm font-medium text-plum-800 transition hover:bg-lavender-50"
              >
                Manage <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div className="rounded-xl bg-lavender-50/70 px-3 py-2">
                <dt className="text-mist-500">Registered</dt>
                <dd className="font-semibold text-plum-900">
                  <Users className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                  {ev.registered_count}
                </dd>
              </div>
              <div className="rounded-xl bg-lavender-50/70 px-3 py-2">
                <dt className="text-mist-500">Invited</dt>
                <dd className="font-semibold text-plum-900">{ev.invited_count}</dd>
              </div>
              <div className="rounded-xl bg-lavender-50/70 px-3 py-2">
                <dt className="text-mist-500">Letters submitted</dt>
                <dd className="font-semibold text-plum-900">{ev.submitted_count}</dd>
              </div>
              <div className="rounded-xl bg-lavender-50/70 px-3 py-2">
                <dt className="text-mist-500">Delivery</dt>
                <dd className="font-semibold text-plum-900">
                  <CalendarDays className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                  {when(ev.delivery_at, ev.timezone)}
                </dd>
              </div>
            </dl>
          </Card>
        ))}
      </div>
    </div>
  );
}
