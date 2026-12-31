import type { Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { clock } from "@/lib/clock";
import { csv } from "@/modules/operations/csv";
import { dayAfter, editorialDate } from "@/modules/operations/settings";
import type { z } from "zod";
import { rangeInput } from "./schemas";

export async function analytics(db: Tx, filter: z.infer<typeof rangeInput>, all = false) {
  const end = new Date(filter.to ?? editorialDate(clock.now()));
  const start = filter.from ? new Date(filter.from) : dayAfter(end, -29);
  const page = filter.page ?? 1;
  const where = { date: { gte: start, lte: end }, OR: [{ metric: { not: "empty_search" } }, { count: { gte: 5 } }] };
  const [rows, totals] = await Promise.all([
    db.analyticsDaily.findMany({ where, orderBy: [{ date: "desc" }, { metric: "asc" }, { subjectType: "asc" }, { subjectId: "asc" }],
      take: all ? 10001 : 51, skip: all ? undefined : (page - 1) * 50 }),
    all ? [] : db.analyticsDaily.groupBy({ by: ["metric"], where, _sum: { count: true }, orderBy: { metric: "asc" } }),
  ]);
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10), page,
    data: all ? rows : rows.slice(0, 50), next: !all && rows.length > 50,
    totals: totals.map(({ metric, _sum }) => ({ metric, count: _sum.count ?? 0 })) };
}

export async function analyticsCsv(db: Tx, filter: z.infer<typeof rangeInput>) {
  const { data } = await analytics(db, filter, true);
  if (data.length > 10000) throw new ApiError("VALIDATION", undefined, "कृपया कम तारीखें चुनें। एक बार में १०,००० रिकॉर्ड डाउनलोड कर सकते हैं।");
  return csv([["तारीख", "माप", "विषय का प्रकार", "विषय", "कुल"],
    ...data.map((row) => [row.date.toISOString().slice(0, 10), row.metric, row.subjectType, row.subjectId, row.count])]);
}
