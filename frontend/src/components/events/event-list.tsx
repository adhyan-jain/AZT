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

const eventCalendar = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

export function CalendarEventList({ events }: { events: EventListItem[] }) {
  return <ul className="public-events">
    {events.map((event) => {
      const date = eventCalendar.formatToParts(new Date(event.startsAt));
      return <li key={event.slug}>
        <Link href={eventHref(event.slug)}>
          <time dateTime={event.startsAt} aria-label={showEventDate(event.startsAt, event.allDay)}>
            <strong>{date.find(({ type }) => type === "day")?.value}</strong>
            <span>{date.find(({ type }) => type === "month")?.value}</span>
          </time>
          <div>
            <h3>{event.title}</h3>
            <p className="text-muted">{event.venue}{event.state !== "PUBLISHED" && ` · ${eventStates[event.state]}`}</p>
            {event.summary && <p className="mt-1 line-clamp-2 text-muted">{event.summary}</p>}
          </div>
        </Link>
      </li>;
    })}
  </ul>;
}
