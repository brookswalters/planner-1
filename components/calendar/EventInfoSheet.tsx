"use client";
import { Sheet } from "@/components/Sheet";
import { useData } from "@/components/DataProvider";
import { prettyDate } from "@/lib/time";
import { MeetingTags } from "./MeetingTags";

/** A meeting from one of your calendars (read-only there): tag it and add follow-ups. */
export function EventInfoSheet({ event, onClose }: { event: { title: string; day: string; when?: string | null }; onClose: () => void }) {
  const { today } = useData();
  return (
    <Sheet open onClose={onClose} title={event.title}>
      <div className="space-y-4">
        <p className="text-sm text-stone-500">
          {prettyDate(event.day, today)}
          {event.when ? ` · ${event.when}` : ""}
        </p>
        <MeetingTags title={event.title} day={event.day} />
      </div>
    </Sheet>
  );
}
