import { ApiError } from "@/lib/errors";
import { issueAssignments, issueResource, needIssue } from "@/modules/issues/model";
import { storyAccessWhere } from "@/modules/stories/access";
import { can, UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { byOrder, countCandidates, presentCandidate, runNotFound, withBlocks } from "./model";

const runInclude = {
  editionFile: { include: { edition: { include: { assignments: issueAssignments } } } },
  pages: { orderBy: { pageNumber: "asc" as const } },
  candidates: { orderBy: byOrder, include: withBlocks },
};

async function findRun(actor: UserActor, id: number) {
  const run = await prisma.importRun.findUnique({ where: { id }, include: runInclude });
  if (!run) throw runNotFound();
  needIssue(actor, run.editionFile.edition, "proof.work");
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
    (c) => c.state !== "SPLIT" && c.state !== "MERGED" && c.blocks.some((b) => b.pageNumber === pageNumber),
  );

export async function getRun(actor: UserActor, id: number) {
  const run = await findRun(actor, id);
  const links = await visibleLinks(actor, run.candidates);
  return {
    ...head(run),
    ...permissions(actor, run),
    counts: countCandidates(run.candidates),
    pages: run.pages.map(({ pageNumber, state, error }) => ({
      pageNumber,
      state,
      error,
      counts: countCandidates(onPage(run, pageNumber)),
    })),
    candidates: run.candidates.map((c) => {
      const { blocks, ...summary } = presentCandidate(c);
      return { ...summary, articleId: c.articleId && links.has(c.articleId) ? c.articleId : null };
    }),
  };
}

export async function getRunPage(actor: UserActor, id: number, pageNumber: number) {
  const run = await findRun(actor, id);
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
  if (!file) throw new ApiError("NOT_FOUND", "File not found", "फ़ाइल नहीं मिली");
  const resource = issueResource(file.edition);
  if (!can(actor, "extraction.run", resource).allowed) needIssue(actor, file.edition, "proof.work");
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
  }));
}
