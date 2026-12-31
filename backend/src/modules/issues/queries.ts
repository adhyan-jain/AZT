import type { Edition } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { editionAccessWhere } from "@/modules/stories/access";
import { clock } from "@/lib/clock";
import { Permission, UserActor } from "@/policy";
import { approvalBlockers, approvalIsValid, candidateFile, canViewIssue, issueAssignments, issueDecision, issueNotFound, issueResource, type IssueScope } from "./model";
import { countCandidates } from "@/modules/extraction/model";
import { issueProofBlockers } from "@/modules/extraction/proof";
import { fileView } from "./files";

/**
 * The only shape of an issue that leaves the server for readers. An issue with a
 * released file has page images and a streamed PDF; older ones keep `pdfUrl`.
 */
export function publicIssue(e: Edition, pageCount = 0) {
  const { id, title, slug, startDate, endDate, description, createdAt, year, issueNo, price, special } = e;
  const uploaded = e.liveFileId !== null;
  return {
    id,
    title,
    slug,
    startDate,
    endDate,
    description,
    createdAt,
    year,
    issueNo,
    price,
    special,
    publication: e.publication,
    releasedAt: e.releasedAt,
    pageCount: uploaded ? pageCount : 0,
    pdfUrl: uploaded ? null : e.pdfUrl,
    coverImage: uploaded ? `/api/editions/${encodeURIComponent(slug)}/cover` : e.coverImage,
  };
}

async function withPageCounts(editions: Edition[]) {
  const files = await prisma.editionFile.findMany({
    where: { id: { in: editions.flatMap((e) => e.liveFileId ?? []) } },
    select: { id: true, _count: { select: { pages: true } } },
  });
  const counts = new Map(files.map((f) => [f.id, f._count.pages]));
  return editions.map((e) => publicIssue(e, counts.get(e.liveFileId ?? 0)));
}

export async function listIssues() {
  return withPageCounts(
    await prisma.edition.findMany({ where: { publication: "LIVE" }, orderBy: { startDate: "desc" } }),
  );
}

export async function issuePages(fileId: number | null) {
  if (!fileId) return [];
  return prisma.editionPage.findMany({
    where: { fileId },
    orderBy: { pageNumber: "asc" },
    select: { pageNumber: true, widthPt: true, heightPt: true, rotation: true, state: true, printLabel: true },
  });
}

/** `current` covers today; `latest` is the newest that has started. */
export async function currentIssue() {
  const now = clock.now();
  const where = { publication: "LIVE" as const, special: false, startDate: { lte: now } };
  const orderBy = [{ startDate: "desc" as const }, { id: "desc" as const }];
  const [current, latest] = await Promise.all([
    prisma.edition.findFirst({ where: { ...where, endDate: { gt: now } }, orderBy }),
    prisma.edition.findFirst({ where, orderBy }),
  ]);
  const view = async (e: Edition | null) => (e ? (await withPageCounts([e]))[0] : null);
  return { current: await view(current), latest: await view(latest), isLate: !current && !!latest };
}

const STAFF_ACTIONS: Permission[] = [
  "revision.view",
  "edition.manage",
  "file.manage",
  "edition.assign",
  "extraction.run",
  "proof.work",
  "draft.prepare",
  "approval.grant",
  "publication.publish",
  "publication.correct",
  "publication.withdraw",
];

function adminSummary(actor: UserActor, e: IssueScope) {
  const resource = issueResource(e);
  const { liveFileId, liveCoverPage, approvalHash, approvedFileId, approvedById, approvedAt, assignments, ...rest } = e;
  const active = assignments.filter((a) => !a.endedAt);
  const decisions = STAFF_ACTIONS.map((action) => ({ action, ...issueDecision(actor, action, resource) }));
  return { ...rest, assignments: active, needsOwner: active.some((a) => a.user.status !== "ACTIVE"),
    allowedActions: decisions.filter((a) => a.allowed).map((a) => a.action),
    deniedActions: Object.fromEntries(decisions.filter((a) => !a.allowed).map((a) => [a.action, a.reasonHi])),
  };
}

export async function adminListIssues(actor: UserActor) {
  if (actor.role !== "ADMIN" && actor.grants.length === 0) throw new ApiError("FORBIDDEN");
  const editions = await prisma.edition.findMany({ relationLoadStrategy: "join", where: editionAccessWhere(actor),
    include: {
      assignments: issueAssignments,
      files: { where: { state: "READY" }, orderBy: { id: "desc" }, take: 1,
        select: { id: true, pageCount: true, importRuns: {
          where: { state: { not: "CANCELLED" } }, orderBy: { id: "desc" }, take: 1,
          select: { candidates: { where: { kind: "STORY" }, select: { state: true, kind: true } } },
        } } },
    }, orderBy: [{ startDate: "desc" }, { id: "desc" }] });
  return editions.map(({ files: [file], ...edition }) => {
    const stories = file?.importRuns[0]?.candidates ?? [];
    const { drafted, needsReview } = countCandidates(stories);
    return { ...adminSummary(actor, edition), fileId: file?.id ?? null, pageCount: file?.pageCount ?? 0, drafted, needsReview };
  });
}

export async function adminGetIssue(actor: UserActor, id: number) {
  const edition = await prisma.edition.findUnique({ where: { id }, include: { assignments: issueAssignments } });
  if (!edition || !canViewIssue(actor, edition)) throw issueNotFound();
  const files = await prisma.editionFile.findMany({
    where: { editionId: id },
    orderBy: { id: "asc" },
    include: {
      // Polled while a file is checked, so textContent (large) stays in the database.
      pages: {
        orderBy: { pageNumber: "asc" },
        select: { pageNumber: true, state: true, widthPt: true, heightPt: true, textQuality: true, printLabel: true },
      },
      importRuns: { select: { id: true }, orderBy: { id: "desc" }, take: 1 },
    },
  });
  const file = candidateFile(edition, files);
  return {
    ...adminSummary(actor, edition),
    files: files.map((f) => ({ ...fileView(f), importId: f.importRuns[0]?.id ?? null })),
    // `pages` and `blockers` describe `fileId`; readers still get `liveFileId`.
    fileId: file?.id ?? null,
    liveFileId: edition.publication === "LIVE" ? edition.liveFileId : null,
    pages: (file?.pages ?? []).map(({ pageNumber, state, widthPt, heightPt, printLabel }) => ({ pageNumber, state, widthPt, heightPt, printLabel })),
    blockers: [...approvalBlockers(edition, file), ...(file?.state === "READY" ? await issueProofBlockers(prisma, file.id) : [])],
    approval: edition.approvedFileId
      ? {
          fileId: edition.approvedFileId,
          approvedById: edition.approvedById,
          approvedAt: edition.approvedAt,
          valid: approvalIsValid(edition, files),
        }
      : null,
  };
}
