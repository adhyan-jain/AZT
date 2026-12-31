import Link from "next/link";
import { eventHref, eventKinds, eventStates, showEventDate, type EventListItem } from "@/lib/events";

export function EventList({ events }: { events: EventListItem[] }) {
  return (
    <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
      {events.map((event) => (
        <li key={event.slug} className="border-t border-border-dark py-3">
          <p className="text-meta font-semibold text-muted">
            {eventKinds[event.kind]}{event.state !== "PUBLISHED" && ` · ${eventStates[event.state]}`}
          </p>
          <h3 className="font-heading text-headline-list">
            <Link href={eventHref(event.slug)} className="flex min-h-11 items-center underline-offset-4 hover:underline">{event.title}</Link>
          </h3>
          <p><time dateTime={event.startsAt}>{showEventDate(event.startsAt, event.allDay)}</time> · {event.venue}</p>
          <p className="mt-1 text-muted">{event.summary}</p>
        </li>
      ))}
    </ul>
  );
}
