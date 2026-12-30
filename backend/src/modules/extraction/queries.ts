import { assertCan } from "@/lib/authorise";
import { ApiError } from "@/lib/errors";
import { issueResource } from "@/modules/issues/model";
import { can, UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { byOrder, countCandidates, presentCandidate, runNotFound, withBlocks } from "./model";

const runInclude = {
  editionFile: { include: { edition: true } },
  pages: { orderBy: { pageNumber: "asc" as const } },
  candidates: { orderBy: byOrder, include: withBlocks },
};

async function findRun(actor: UserActor, id: number) {
  const run = await prisma.importRun.findUnique({ where: { id }, include: runInclude });
  if (!run) throw runNotFound();
  assertCan(actor, "proof.work", issueResource(run.editionFile.edition));
  return run;
}

type Run = Awaited<ReturnType<typeof findRun>>;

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
  return {
    ...head(run),
    counts: countCandidates(run.candidates),
    pages: run.pages.map(({ pageNumber, state, error }) => ({
      pageNumber,
      state,
      error,
      counts: countCandidates(onPage(run, pageNumber)),
    })),
    candidates: run.candidates.map((c) => {
      const { blocks, ...summary } = presentCandidate(c);
      return summary;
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
  const image = `/edition-files/${run.editionFileId}/pages/${pageNumber}`;
  return {
    runId: id,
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
    candidates: candidates.map(presentCandidate),
  };
}

export async function listRuns(actor: UserActor, fileId: number) {
  const file = await prisma.editionFile.findUnique({ where: { id: fileId }, include: { edition: true } });
  if (!file) throw new ApiError("NOT_FOUND", "File not found", "फ़ाइल नहीं मिली");
  const resource = issueResource(file.edition);
  if (!can(actor, "extraction.run", resource).allowed) assertCan(actor, "proof.work", resource);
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
