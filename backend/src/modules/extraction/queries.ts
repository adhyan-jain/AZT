import { originalText, extractedText, sourceKey, comparisonPool, visibleStory } from "./reconciliation";
import { cleanReasons, currentItem, hasMissing, isSensitive, proofFlags } from "./proof";
import { ApiError } from "@/lib/errors";
import { fileNotFound, issueAssignments, issueResource, needIssue } from "@/modules/issues/model";
import { plainText } from "@/modules/stories/model";
import { storyAccessWhere } from "@/modules/stories/access";
import { can, UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { byOrder, candidateNotFound, countCandidates, presentCandidate, runNotFound, withBlocks } from "./model";

const runInclude = {
  editionFile: { include: { edition: { include: { assignments: issueAssignments } } } },
  pages: { orderBy: { pageNumber: "asc" as const } },
  candidates: { orderBy: byOrder, include: withBlocks },
};

async function findRun(actor: UserActor, id: number, page?: number) {
  const run = await prisma.importRun.findUnique({ where: { id }, include: {
    ...runInclude,
    candidates: { ...runInclude.candidates, where: page === undefined ? undefined : {
      blocks: { some: { pageNumber: page } },
    } },
  } });
  if (!run) throw runNotFound();
  needIssue(actor, run.editionFile.edition, "proof.work", runNotFound);
  return run;
}

type Run = Awaited<ReturnType<typeof findRun>>;

function permissions(actor: UserActor, run: Run) {
  const resource = issueResource(run.editionFile.edition);
  const decisions = (["extraction.run", "proof.work", "draft.prepare"] as const)
    .map((action) => ({ action, ...can(actor, action, resource) }));
  return {
    allowedActions: decisions.filter((d) => d.allowed).map((d) => d.action),
    deniedActions: Object.fromEntries(decisions.filter((d) => !d.allowed).map((d) => [d.action, d.reasonHi])),
  };
}

async function visibleLinks(actor: UserActor, candidates: Run["candidates"]) {
  const ids = candidates.flatMap((c) => c.articleId ? [c.articleId] : []);
  const rows = ids.length ? await prisma.article.findMany({
    where: { id: { in: ids }, deletedAt: null, AND: [storyAccessWhere(actor)] }, select: { id: true },
  }) : [];
  return new Set(rows.map((r) => r.id));
}

const head = ({ id, editionFileId, state, engineVersion, createdAt, updatedAt, editionFile }: Run) => ({
  id,
  editionFileId,
  editionId: editionFile.editionId,
  state,
  engineVersion,
  createdAt,
  updatedAt,
});

const onPage = (run: Run, pageNumber: number) =>
  run.candidates.filter(
    (c) => currentItem(c) && c.blocks.some((b) => b.pageNumber === pageNumber),
  );

export async function getRun(actor: UserActor, id: number) {
  const run = await findRun(actor, id);
  const links = await visibleLinks(actor, run.candidates);
  const items = run.candidates.filter(currentItem);
  const stories = items.filter((c) => c.kind === "STORY" && ["NEEDS_REVIEW", "VERIFIED"].includes(c.state));
  const matches = await comparisonPool(prisma, head(run), stories);
  return {
    ...head(run),
    ...permissions(actor, run),
    counts: countCandidates(items),
    proofCounts: {
      missing: items.filter(hasMissing).length,
      sensitive: items.reduce((n, c) => n + proofFlags(c).filter((f) => isSensitive(f) && !f.resolution).length, 0),
    },
    pages: run.pages.map(({ pageNumber, state, error }) => ({
      pageNumber,
      state,
      error,
      counts: countCandidates(onPage(run, pageNumber)),
    })),
    candidates: run.candidates.map((c) => {
      const { blocks, ...summary } = presentCandidate(c);
      const body = blocks.filter((b) => b.role === "BODY" && !b.detached).map((b) => b.text.trim()).filter(Boolean);
      const first = body[0] || blocks.find((b) => b.text.trim())?.text.trim() || "";
      const crop = blocks.find((b) => b.role === "HEADLINE" && !b.detached) ?? blocks.find((b) => !b.detached);
      const pending = currentItem(c) && c.kind === "STORY" && ["NEEDS_REVIEW", "VERIFIED"].includes(c.state);
      const reasons = pending ? cleanReasons(c) : [];
      const comparisons = pending && !c.reconciliation ? matches(c) : [];
      if (comparisons.length && !reasons.includes("मिलती खबर देखें।")) {
        const key = sourceKey(run.editionFile.editionId, c);
        const exact = comparisons.some((m) => {
          if (!m.articleId || !m.candidate) return false;
          const prior = sourceKey(key.editionId, m.candidate);
          return prior.pageNumber === key.pageNumber && prior.fingerprint === key.fingerprint;
        });
        if (!exact) reasons.push("मिलती खबर देखें।");
      }
      return { ...summary, articleId: c.articleId && links.has(c.articleId) ? c.articleId : null, reasons,
        firstLine: first.split(/\n/u, 1)[0].slice(0, 220), wordCount: body.join(" ").match(/\S+/gu)?.length ?? 0,
        crop: crop ? { bbox: crop.bbox, pageNumber: crop.pageNumber } : null };
    }),
  };
}

export async function getRunPage(actor: UserActor, id: number, pageNumber: number) {
  const run = await findRun(actor, id, pageNumber);
  const page = run.pages.find((p) => p.pageNumber === pageNumber);
  if (!page) throw new ApiError("NOT_FOUND", "Page not found", "पन्ना नहीं मिला");
  const printed = await prisma.editionPage.findUnique({
    where: { fileId_pageNumber: { fileId: run.editionFileId, pageNumber } },
    select: { widthPt: true, heightPt: true },
  });
  const candidates = onPage(run, pageNumber);
  const links = await visibleLinks(actor, candidates);
  const image = `/edition-files/${run.editionFileId}/pages/${pageNumber}`;
  return {
    runId: id,
    ...permissions(actor, run),
    runState: run.state,
    editionFileId: run.editionFileId,
    pageNumber,
    pageCount: run.pages.length,
    state: page.state,
    error: page.error,
    stats: page.stats,
    widthPt: printed?.widthPt ?? null,
    heightPt: printed?.heightPt ?? null,
    image: { preview: `${image}/preview`, thumb: `${image}/thumb` },
    counts: countCandidates(candidates),
    candidates: candidates.map((c) => presentCandidate({ ...c, articleId: c.articleId && links.has(c.articleId) ? c.articleId : null })),
  };
}

export async function listRuns(actor: UserActor, fileId: number) {
  const file = await prisma.editionFile.findUnique({ where: { id: fileId }, include: { edition: { include: { assignments: issueAssignments } } } });
  if (!file) throw fileNotFound();
  const resource = issueResource(file.edition);
  if (!can(actor, "extraction.run", resource).allowed) needIssue(actor, file.edition, "proof.work", fileNotFound);
  const runs = await prisma.importRun.findMany({
    where: { editionFileId: fileId },
    include: {
      pages: { select: { pageNumber: true, state: true }, orderBy: { pageNumber: "asc" } },
      candidates: { select: { state: true, kind: true } },
    },
    orderBy: { id: "desc" },
  });
  return runs.map(({ pages, candidates, createdById, ...run }) => ({
    ...run,
    pageCount: pages.length,
    pagesDone: pages.filter((p) => p.state === "DONE").length,
    failedPages: pages.filter((p) => p.state === "FAILED").map((p) => p.pageNumber),
    counts: countCandidates(candidates),
    stories: candidates.filter((c) => c.kind === "STORY" && ["NEEDS_REVIEW", "VERIFIED"].includes(c.state)).length,
  }));
}

export async function getProof(actor: UserActor, id: number) {
  const candidate = await prisma.candidate.findUnique({
    where: { id }, include: { ...withBlocks, run: { include: { editionFile: runInclude.editionFile } } },
  });
  if (!candidate) throw candidateNotFound();
  const { run } = candidate;
  needIssue(actor, run.editionFile.edition, "proof.work", candidateNotFound);
  const [change, match] = await Promise.all([
    prisma.proofChange.findFirst({
      where: { runId: run.id, candidateIds: { has: id }, undoneAt: null }, orderBy: { id: "desc" }, select: { effect: true },
    }),
    candidate.kind === "STORY" && ["NEEDS_REVIEW", "VERIFIED"].includes(candidate.state)
      ? comparisonPool(prisma, { id: run.id, editionFileId: run.editionFileId, editionId: run.editionFile.editionId }, [candidate])
      : null,
  ]);
  const pairs = match?.(candidate) ?? [];
  const ids = [...new Set(pairs.flatMap((m) => m.articleId ?? []))];
  const visible = ids.length ? await prisma.article.findMany({
    where: visibleStory(actor, ids),
    select: { id: true, title: true, version: true, content: true,
      workingRevision: { select: { title: true, content: true } } },
  }) : [];
  const jobId = (change?.effect as { jobId?: number } | null)?.jobId;
  const job = jobId && can(actor, "extraction.run", issueResource(run.editionFile.edition)).allowed
    ? await prisma.job.findUnique({ where: { id: jobId }, select: { id: true, status: true, result: true, payload: true } })
    : null;
  return {
    undo: !!change,
    current: originalText(candidate),
    matches: pairs.flatMap(({ candidate: prior, articleId }) => {
      const article = visible.find((a) => a.id === articleId);
      if (articleId && !article) return [];
      const edit = article?.workingRevision ?? article;
      return [{ priorId: prior?.id, earlierDecision: prior?.reconciliation, original: prior ? originalText(prior) : null, articleId,
        articleVersion: article?.version, editor: edit ? { title: edit.title, text: plainText(edit.content) } : prior ? extractedText(prior) : null }];
    }),
    ocr: job && { id: job.id, status: job.status, result: job.result,
      blockId: (job.payload as { blockId: number }).blockId,
      usable: (job.payload as { version: number }).version === candidate.version },
  };
}
