import type { Edition } from "@/types";

const TZ = "Asia/Kolkata";

export const formatDate = (value: string | Date, opts: Intl.DateTimeFormatOptions = { dateStyle: "long" }) =>
  new Intl.DateTimeFormat("hi-IN", { timeZone: TZ, ...opts }).format(new Date(value));

/** endDate is exclusive (13th 00:00), so the last day covered is just before it. */
export const lastDay = (e: Edition) => new Date(+new Date(e.endDate) - 1);

export function issueRange(e: Edition): string {
  if (!e.startDate || !e.endDate) return e.title;
  const year = (v: string) => formatDate(v, { year: "numeric" });
  const day: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" };
  const from = formatDate(e.startDate, year(e.startDate) === year(lastDay(e).toISOString()) ? day : { dateStyle: "long" });
  return `${from} – ${formatDate(lastDay(e))}`;
}

/** Calendar day in the editorial zone, as YYYY-MM-DD. */
const day = (v: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(v));

/**
 * The issue to offer as "current": the newest one that has started.
 * `late` means its window is over, so the UI must name it as the last available.
 */
export function currentIssue(editions: Edition[], now: Date = new Date()) {
  const started = editions
    .filter((e) => e.startDate && day(e.startDate) <= day(now))
    .sort((a, b) => +new Date(b.startDate) - +new Date(a.startDate));
  const edition = started[0];
  if (!edition) return null;
  return { edition, late: !!edition.endDate && day(lastDay(edition)) < day(now) };
}
