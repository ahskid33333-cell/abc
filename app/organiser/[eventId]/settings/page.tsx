"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, errorMessage, useLoader, useMe } from "@/lib/client";
import { Card, ErrorBanner, LoadingBlock, Notice, PageHeading, SignedOut } from "@/components/ui";
import OrganiserTabs from "@/components/OrganiserTabs";
import EventForm, { valuesFromEvent } from "@/components/EventForm";
import { STATUS_DESCRIPTIONS, STATUS_LABELS, STATUS_TONES } from "@/lib/ui";
import type { AdminEventView, EventDTO } from "@/lib/types";
import { Badge } from "@/components/ui";

export default function EventSettingsPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = params.eventId;
  const router = useRouter();
  const { user, loading: meLoading } = useMe();
  const { data, error, loading, reload } = useLoader<AdminEventView>(user ? `/api/events/${eventId}` : null);
  const [saved, setSaved] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!meLoading && !user) router.replace(`/login?next=/organiser/${eventId}/settings`);
  }, [meLoading, user, router, eventId]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;
  if (loading) return <LoadingBlock label="Loading settings…" />;
  if (error || !data) {
    return (
      <div>
        <PageHeading title="Event unavailable" back={{ href: "/organiser", label: "All events" }} />
        <ErrorBanner message={error?.message || "We couldn’t find that event."} onRetry={() => void reload()} />
      </div>
    );
  }

  const event = data.event;
  const assignmentsExist = Boolean(event.assignments_generated_at);
  const released = Boolean(event.released_at) || event.status === "DELIVERED" || event.status === "COMPLETED";
  const readOnly = Boolean(event.archived_at) || event.status === "CANCELLED";

  return (
    <div className="fade-up">
      <PageHeading
        eyebrow={event.name}
        title="Event settings"
        description={STATUS_DESCRIPTIONS[event.status]}
        back={{ href: `/organiser/${eventId}`, label: "Event overview" }}
        actions={<Badge tone={STATUS_TONES[event.status]}>{STATUS_LABELS[event.status]}</Badge>}
      />
      <OrganiserTabs eventId={eventId} />

      {readOnly ? (
        <div className="mb-4">
          <Notice tone="lavender" title="This event is read-only">
            {event.status === "CANCELLED"
              ? "Cancelled events can’t be edited."
              : "Archived events can’t be edited."}
          </Notice>
        </div>
      ) : null}
      {saved ? (
        <div className="mb-4">
          <Notice tone="green" title="Saved">
            {saved}
          </Notice>
        </div>
      ) : null}
      {saveError ? (
        <div className="mb-4">
          <ErrorBanner message={saveError} />
        </div>
      ) : null}

      {readOnly ? (
        <Card>
          <h2 className="mb-3 font-display text-xl text-plum-900">Event details</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-mist-500">Name</dt>
              <dd className="font-medium text-plum-900">{event.name}</dd>
            </div>
            <div>
              <dt className="text-mist-500">Timezone</dt>
              <dd className="font-medium text-plum-900">{event.timezone.replace(/_/g, " ")}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-mist-500">Description</dt>
              <dd className="text-plum-900">{event.description || "—"}</dd>
            </div>
          </dl>
        </Card>
      ) : (
        <>
          <div className="mb-4">
            <Notice tone="lavender" title="What’s still editable">
              {assignmentsExist
                ? released
                  ? "Names have been drawn and letters released, so the registration window, timezone, minimum participants, deadline and delivery time are locked. You can still update the wording and identity reveal."
                  : "Names have been drawn, so the registration window, timezone and minimum participants are locked. You can still adjust the deadline (before delivery) and the event wording."
                : "You can change everything here until names are drawn. Registration opens and closes automatically at the times you set."}
            </Notice>
          </div>
          <EventForm
            initial={valuesFromEvent(event)}
            submitLabel="Save changes"
            locked={{
              timezone: assignmentsExist,
              registration_open_at: assignmentsExist,
              registration_close_at: assignmentsExist,
              min_participants: assignmentsExist,
              submission_deadline: released,
              delivery_at: released,
              max_message_length: event.status === "DELIVERED",
            }}
            onSubmit={async (payload) => {
              setSaved(null);
              setSaveError(null);
              try {
                const res = await api<{ event: EventDTO }>(`/api/events/${eventId}`, {
                  method: "PATCH",
                  body: payload,
                });
                setSaved(`Your changes were saved. The event is now: ${STATUS_LABELS[res.event.status]}.`);
                await reload();
              } catch (err) {
                const message = errorMessage(err);
                setSaveError(message);
                throw err;
              }
            }}
          />
          <div className="mt-6">
            <Card>
              <h2 className="mb-2 font-display text-lg text-plum-900">Need to stop the exchange?</h2>
              <p className="text-sm text-mist-600">
                Cancelling and archiving are done from the overview page, so you can review the event’s current state
                first.{" "}
                <a href={`/organiser/${eventId}`} className="font-medium text-plum-700 underline">
                  Go to the overview
                </a>
                .
              </p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
