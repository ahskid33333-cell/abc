"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { api, useMe } from "@/lib/client";
import { LoadingBlock, PageHeading, SignedOut } from "@/components/ui";
import EventForm from "@/components/EventForm";
import type { EventDTO } from "@/lib/types";

export default function NewEventPage() {
  const { user, loading: meLoading } = useMe();
  const router = useRouter();

  useEffect(() => {
    if (!meLoading && !user) router.replace("/login?next=/organiser/new");
  }, [meLoading, user, router]);

  if (meLoading) return <LoadingBlock />;
  if (!user) return <SignedOut />;

  return (
    <div className="fade-up">
      <PageHeading
        eyebrow="New event"
        title="Set up your letter exchange"
        description="You can change any of these details later, until names are drawn."
        back={{ href: "/organiser", label: "Back to your events" }}
      />
      <EventForm
        submitLabel="Create event"
        onSubmit={async (payload) => {
          const res = await api<{ event: EventDTO }>("/api/events", { method: "POST", body: payload });
          router.push(`/organiser/${res.event.id}`);
        }}
      />
    </div>
  );
}
