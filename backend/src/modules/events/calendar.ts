import { addDay, eventDate } from "./dates";

export const escapeIcs = (value: string) => value
  .replace(/\\/g, "\\\\")
  .replace(/\r\n|\r|\n/g, "\\n")
  .replace(/;/g, "\\;")
  .replace(/,/g, "\\,");

export function foldIcs(line: string) {
  let result = "";
  let octets = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (octets + size > 75) {
      result += "\r\n ";
      octets = 1;
    }
    result += char;
    octets += size;
  }
  return result;
}

const compact = (date: string) => date.replace(/-/g, "");
const utc = (time: Date) => time.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function calendar(event: {
  id: number; slug: string; title: string; summary: string; venue: string; address: string;
  startsAt: Date; endsAt: Date | null; allDay: boolean; state: string; publicNote: string | null;
  version: number; updatedAt: Date;
}) {
  const times = event.allDay
    ? [`DTSTART;VALUE=DATE:${compact(eventDate(event.startsAt))}`,
      `DTEND;VALUE=DATE:${compact(addDay(eventDate(event.endsAt ?? event.startsAt)))}`]
    : [`DTSTART:${utc(event.startsAt)}`, ...(event.endsAt ? [`DTEND:${utc(event.endsAt)}`] : [])];
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//All Zone Times//Events//HI", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:azt-event-${event.id}@allzonetimes.com`, `DTSTAMP:${utc(event.updatedAt)}`, `SEQUENCE:${event.version}`,
    ...times, `SUMMARY:${escapeIcs(event.title)}`, `LOCATION:${escapeIcs(`${event.venue}, ${event.address}`)}`,
    `DESCRIPTION:${escapeIcs([event.summary, event.publicNote].filter(Boolean).join("\n"))}`,
    `URL:https://allzonetimes.com/events/${encodeURIComponent(event.slug)}`,
    `STATUS:${event.state === "CANCELLED" ? "CANCELLED" : event.state === "POSTPONED" ? "TENTATIVE" : "CONFIRMED"}`,
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(foldIcs).join("\r\n");
}
