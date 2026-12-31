import { assertCan } from "@/lib/authorise";
import { ApiError } from "@/lib/errors";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import { dayAfter, editorialDate, settings } from "@/modules/operations/settings";
import { publicStoryWhere } from "@/modules/stories/model";
import { eventInput, normalizeTerm } from "./schemas";

export async function countMetric(tx: Tx, metric: string, subjectType = "", subjectId = "") {
  const date = new Date(editorialDate(clock.now()));
  await tx.$executeRaw`
    INSERT INTO "AnalyticsDaily" ("date", "metric", "subjectType", "subjectId", "count")
    VALUES (${date.toISOString().slice(0, 10)}::date, ${metric}, ${subjectType}, ${subjectId}, 1)
    ON CONFLICT ("date", "metric", "subjectType", "subjectId")
    DO UPDATE SET "count" = "AnalyticsDaily"."count" + 1`;
}

export async function recordEvent(raw: unknown, privateSignal: boolean, ctx: CommandContext) {
  const parsed = eventInput.safeParse(raw);
  if (!parsed.success) throw new ApiError("VALIDATION", undefined, "आँकड़े की जानकारी सही नहीं है");
  if (privateSignal) return;
  const input = parsed.data;
  const searchTerm = input.metric === "empty_search" ? normalizeTerm(input.term) : null;
  if (input.metric === "empty_search" && !searchTerm) return;
  await runCommand({
    name: "analytics.record", actorId: null, input: {}, ctx,
    authorize: async () => assertCan({ type: "anonymous" }, "content.read"),
  }, async (tx) => {
    const { metric } = input;
    const enabled = (await settings(tx)).publicAnalytics;
    if (enabled) {
      const storyId = "storyId" in input ? input.storyId : "target" in input && input.target === "story" ? input.id : null;
      const issueId = "issueId" in input ? input.issueId : "target" in input && input.target === "issue" ? input.id : null;
      if (storyId !== null) {
        if (await tx.article.count({ where: { ...publicStoryWhere, id: storyId } })) {
          await countMetric(tx, metric, "channel" in input ? `story:${input.channel}` : "story", String(storyId));
        }
      } else if (issueId !== null) {
        const issue = await tx.edition.findFirst({ where: { id: issueId, publication: "LIVE", OR: [{ pdfUrl: { not: null } }, { liveFileId: { not: null } }] },
          select: { liveFileId: true } });
        const page = "page" in input ? input.page : null;
        if (issue && (page === null || issue.liveFileId === null || await tx.editionPage.count({ where: { fileId: issue.liveFileId, pageNumber: page, state: "READY" } }))) {
          await countMetric(tx, metric, page !== null ? "issue_page" : "channel" in input ? `issue:${input.channel}` : "issue",
            page !== null ? `${issueId}/${page}` : String(issueId));
        }
      } else {
        await countMetric(tx, metric, searchTerm ? "term" : "device", searchTerm ?? ("returning" in input && input.returning ? "yes" : "no"));
      }
    }
    return { result: null, audit: null };
  });
}

export async function pruneAnalytics(tx: Tx) {
  assertCan({ type: "job", permissions: ["cache.update"] }, "cache.update");
  const { analyticsDays } = await settings(tx);
  const cutoff = dayAfter(new Date(editorialDate(clock.now())), -analyticsDays);
  return (await tx.analyticsDaily.deleteMany({ where: { date: { lt: cutoff } } })).count;
}
