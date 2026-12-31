import type { Edition } from "../types/index.ts";

const local = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
export function issueDay(date: string | null | undefined) {
  if (!date) return "";
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? "" : local.format(value);
}

export type ArchiveFilters = { year?: string; month?: string; from?: string; to?: string; type?: string; view?: string };

export function filterArchive(editions: Edition[], filters: ArchiveFilters) {
  return editions.filter((issue) => {
    const day = issueDay(issue.startDate);
    return (!filters.year || day.slice(0, 4) === filters.year)
      && (!filters.month || day.slice(5, 7) === filters.month)
      && (!filters.from || (day && day >= filters.from))
      && (!filters.to || (day && day <= filters.to))
      && (filters.type === "special" ? !!issue.special : filters.type === "regular" ? !issue.special : true);
  }).sort((a, b) => issueDay(b.startDate).localeCompare(issueDay(a.startDate)));
}
