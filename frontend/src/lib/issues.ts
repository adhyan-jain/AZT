import type { Edition } from "@/types";

const TZ = "Asia/Kolkata";

export const formatDate = (value: string | Date, opts: Intl.DateTimeFormatOptions = { dateStyle: "long" }) =>
  new Intl.DateTimeFormat("hi-IN", { timeZone: TZ, ...opts }).format(new Date(value));

/** "31 दिसंबर 2026, सुबह 7:26 बजे": the built-in time styles print English am/pm. */
export const formatDateTime = (value: string | Date, dateStyle: "long" | "medium" | "short" = "medium") =>
  `${formatDate(value, { dateStyle })}, ${formatDate(value, { hour: "numeric", minute: "2-digit", hour12: true, dayPeriod: "short" })} बजे`;

/** endDate is exclusive (13th 00:00), so the last day covered is just before it. */
export const lastDay = (e: Pick<Edition, "endDate">) => new Date(+new Date(e.endDate) - 1);

export function issueRange(e: Pick<Edition, "title" | "startDate" | "endDate">): string {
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

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Default last day of an issue that starts on `start` (YYYY-MM-DD): one month later, minus a day. */
export function defaultLastDay(start: string) {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return iso(new Date(d.getTime() - DAY));
}

/** Form dates (both inclusive) to the stored window: IST midnight, end exclusive. */
export function issueWindow(start: string, last: string) {
  const after = iso(new Date(new Date(`${last}T00:00:00Z`).getTime() + DAY));
  return { startDate: `${start}T00:00:00+05:30`, endDate: `${after}T00:00:00+05:30` };
}

/** Start of the issue window that contains `now`: the latest 13th, editorial zone. */
export function defaultStart(now: Date = new Date()) {
  const [y, m, d] = day(now).split("-").map(Number);
  return iso(new Date(Date.UTC(y, d >= 13 ? m - 1 : m - 2, 13)));
}

export const pageCount = (e: Edition) => e.pageCount ?? e.pages?.length ?? 0;

export const hasDigitalCopy = (e: Edition) => e.printAvailable ?? !!(e.pdfUrl || pageCount(e) || e.publication === "LIVE");

export const coverUrl = (e: Edition) => e.printAvailable === false ? ""
  : e.coverImage || (!e.pdfUrl && hasDigitalCopy(e) ? `/editions/${e.slug}/cover` : "");
