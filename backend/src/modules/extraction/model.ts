import type { Candidate, CandidateBlock, ImportRunState } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { issueAssignments } from "@/modules/issues/model";
import { ApiError } from "@/lib/errors";
import { currentItem, proofFlags } from "./proof";

/** A file has at most one run in these states. */
export const ACTIVE_RUN: ImportRunState[] = ["QUEUED", "RUNNING", "PARTIAL", "PAUSED", "BLOCKED", "PREFLIGHT", "NEEDS_EXPORT"];

export const pageJob = (runId: number, pageNumber: number) => ({
  type: "import.page",
  dedupeKey: `import.page:${runId}:${pageNumber}`,
  payload: { runId, pageNumber },
});
export const assembleJob = (runId: number) => ({
  type: "import.assemble",
  dedupeKey: `import.assemble:${runId}`,
  payload: { runId },
});
export const runJobs = (runId: number) => [
  { dedupeKey: { startsWith: `import.page:${runId}:` } },
  { dedupeKey: assembleJob(runId).dedupeKey },
];

export const runNotFound = () => new ApiError("NOT_FOUND", "Import run not found", "पेज पढ़ने का काम नहीं मिला");
export const candidateNotFound = () => new ApiError("NOT_FOUND", "Item not found", "यह हिस्सा नहीं मिला");

/**
 * The lock that serialises everything that changes a run or its candidates,
 * here and in the worker.
 */
export async function lockRun(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT id FROM "ImportRun" WHERE id = ${id} FOR UPDATE`;
  const run = await tx.importRun.findUnique({
    where: { id },
    include: { editionFile: { include: { edition: { include: { assignments: issueAssignments } } } } },
  });
  if (!run) throw runNotFound();
  return run;
}

export const byOrder = [{ order: "asc" as const }, { id: "asc" as const }];
export const withBlocks = { blocks: { orderBy: byOrder } };

export type FullCandidate = Candidate & { blocks: CandidateBlock[] };

export function presentCandidate({ createdAt, updatedAt, blocks, sourceIds, ...candidate }: FullCandidate) {
  return {
    ...candidate,
    flags: proofFlags({ ...candidate, blocks }),
    sourceIds: sourceIds ?? [],
    pages: [...new Set(blocks.map((b) => b.pageNumber))].sort((a, b) => a - b),
    blocks: blocks.map(({ id, pageNumber, bbox, role, text, transcript, detached, source, confidence, order, provenance }) => ({
      id,
      pageNumber,
      bbox,
      role,
      text,
      transcript,
      detached,
      source,
      confidence,
      order,
      provenance,
    })),
  };
}

/** SPLIT and MERGED rows are history: their text lives on in other candidates. */
export function countCandidates(candidates: Pick<Candidate, "state" | "kind">[]) {
  const current = candidates.filter(currentItem);
  const count = (match: (c: Pick<Candidate, "state" | "kind">) => boolean) => current.filter(match).length;
  return {
    total: current.length,
    needsReview: count((c) => c.state === "NEEDS_REVIEW"),
    // Nobody has said yet what this region is.
    unresolved: count((c) => c.state === "NEEDS_REVIEW" && c.kind === "UNCERTAIN"),
    ads: count((c) => c.kind === "AD"),
    verified: count((c) => c.state === "VERIFIED"),
    excluded: count((c) => c.state === "EXCLUDED"),
    drafted: count((c) => c.state === "DRAFT_CREATED" || c.state === "LINKED"),
  };
}
