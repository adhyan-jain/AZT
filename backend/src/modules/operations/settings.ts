import type { Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { clock } from "@/lib/clock";

const defaults = {
  id: 1, version: 1, issueDay: 13, ocrWorkers: 2, cacheDays: 30, analyticsDays: 365, cachePruneLimit: 500,
  dailyExtractionJobs: 500, publicAnalytics: true, cmsNotifications: true,
};

export async function settings(db: Tx) {
  return (await db.operationsSettings.findUnique({ where: { id: 1 } })) ?? defaults;
}

export const featureFlags = ["publicAnalytics", "cmsNotifications"] as const;

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
export const dayMs = 86_400_000;
export const editorialDate = (now: Date) => dayFormat.format(now);
export const editorialMidnight = (date: string) => new Date(`${date}T00:00:00+05:30`);
export const dayAfter = (date: Date, days = 1) => new Date(+date + days * dayMs);

export function issueWindow(now: Date, issueDay: number) {
  const month = new Date(editorialDate(now));
  const cycle = (offset: number) => editorialMidnight(
    new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, issueDay)).toISOString().slice(0, 10),
  );
  const offset = cycle(0) > now ? -1 : 0;
  return { start: cycle(offset), end: cycle(offset + 1) };
}

export async function reserveExtraction(db: Tx, pages: number) {
  const { dailyExtractionJobs } = await settings(db);
  const date = editorialDate(clock.now());
  const changed = await db.$executeRaw`
    INSERT INTO "ExtractionUsage" ("date", "pages")
    SELECT ${date}::date, ${pages}::integer WHERE ${pages}::integer <= ${dailyExtractionJobs}
    ON CONFLICT ("date") DO UPDATE SET "pages" = "ExtractionUsage"."pages" + EXCLUDED."pages"
    WHERE "ExtractionUsage"."pages" + EXCLUDED."pages" <= ${dailyExtractionJobs}`;
  if (!changed) throw new ApiError("BLOCKED", undefined, "आज पन्ने पढ़ने की सीमा पूरी हो गई है");
}
