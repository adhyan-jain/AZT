import type { Edition } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { editionAccessWhere, storyAccessWhere } from "@/modules/stories/access";
import { clock } from "@/lib/clock";
import { Permission, UserActor } from "@/policy";
import { approvalBlockers, approvalIsValid, candidateFile, canViewIssue, issueAssignments, issueDecision, issueNotFound, issueResource, publicIssueWhere, type IssueScope } from "./model";
import { countCandidates } from "@/modules/extraction/model";
import { issueProofBlockers } from "@/modules/extraction/proof";
import { fileView } from "./files";
import { printImpact } from "./impact";
import { publicObjectUrl } from "@/modules/media/queries";

/**
 * The only shape of an issue that leaves the server for readers. An issue with a
 * released file has page images and a streamed PDF; older ones keep `pdfUrl`.
 */
export function publicIssue(e: Edition, pageCount = 0, blocked = false) {
  const { id, title, slug, startDate, endDate, description, createdAt, year, issueNo, price, special } = e;
  const uploaded = e.liveFileId !== null;
  const pdfUrl = uploaded || e.legacyPdfBlockedAt ? null : publicObjectUrl(e.pdfUrl);
  const base = `/api/editions/${encodeURIComponent(slug)}`;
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
    printAvailable: e.publication === "LIVE" && !blocked && (uploaded || !!pdfUrl),
    pageCount: uploaded && !blocked ? pageCount : 0,
    pdfUrl,
    coverImage: blocked || (!uploaded && e.legacyPdfBlockedAt) ? null
      : uploaded ? `${base}/cover` : publicObjectUrl(e.coverImage),
    coverThumb: e.publication === "LIVE" && uploaded && !blocked ? `${base}/pages/${e.liveCoverPage ?? 1}/thumb` : null,
  };
}

async function withPageCounts(editions: Edition[]) {
  const files = await prisma.editionFile.findMany({
    where: { id: { in: editions.flatMap((e) => e.liveFileId ?? []) } },
    select: { id: true, publicBlockedAt: true, _count: { select: { pages: true } } },
  });
  const byId = new Map(files.map((f) => [f.id, f]));
  return editions.map((e) => {
    const file = byId.get(e.liveFileId ?? 0);
    return publicIssue(e, file?.publicBlockedAt ? 0 : file?._count.pages, !!file?.publicBlockedAt);
  });
}

export async function listIssues() {
  return withPageCounts(
    await prisma.edition.findMany({ where: publicIssueWhere, orderBy: { startDate: "desc" } }),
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
  const where = { ...publicIssueWhere, special: false, startDate: { lte: now } };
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
  const { liveFileId, liveCoverPage, approvalHash, approvedFileId, approvedStorySelection: _selection, approvedById, approvedAt, assignments, ...rest } = e;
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

async function approvedStories(edition: Edition, actor: UserActor) {
  const selection = Array.isArray(edition.approvedStorySelection) ? edition.approvedStorySelection : [];
  const stories = selection.flatMap((value) => Array.isArray(value) &&
    typeof value[0] === "number" && typeof value[1] === "number" && typeof value[2] === "string"
    ? [{ id: value[0], revisionId: value[1], hash: value[2] }] : []);
  if (!selection.length) return { count: 0, current: true, stories: [] };
  const where = { id: { in: stories.map(({ id }) => id) }, editionId: edition.id, deletedAt: null };
  const [revisions, visible] = await Promise.all([
    prisma.article.findMany({ where, select: { id: true, version: true, workingRevision: { select: { id: true, state: true, contentHash: true } } } }),
    prisma.article.findMany({ where: { ...where, AND: [storyAccessWhere(actor)] }, select: { id: true } }),
  ]);
  const byId = new Map(revisions.map((row) => [row.id, row]));
  return {
    count: selection.length,
    current: stories.length === selection.length && stories.every(({ id, revisionId, hash }) => {
      const revision = byId.get(id)?.workingRevision;
      return revision?.id === revisionId && revision.state === "APPROVED" && revision.contentHash === hash;
    }),
    stories: visible.length === stories.length
      ? stories.map(({ id, revisionId }) => ({ id, revisionId, expectedVersion: byId.get(id)!.version }))
      : null,
  };
}

export async function adminGetIssue(actor: UserActor, id: number) {
  const edition = await prisma.edition.findUnique({ where: { id }, include: { assignments: issueAssignments } });
  if (!edition || !canViewIssue(actor, edition)) throw issueNotFound();
  const selection = await approvedStories(edition, actor);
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
  const current = files.find((f) => f.id === edition.liveFileId && !f.publicBlockedAt);
  const canReviewImpact = (["publication.withdraw", "publication.correct"] as const)
    .some((permission) => issueDecision(actor, permission, issueResource(edition)).allowed);
  const takedown = edition.publication === "LIVE" && canReviewImpact
    ? { ...await printImpact(prisma, current ? [current.id] : []),
      legacyCopies: Number(!!edition.pdfUrl && !edition.liveFileId && !edition.legacyPdfBlockedAt) }
    : null;
  return {
    ...adminSummary(actor, edition),
    files: files.map((f) => ({ ...fileView(f), importId: f.importRuns[0]?.id ?? null })),
    // `pages` and `blockers` describe `fileId`; readers still get `liveFileId`.
    fileId: file?.id ?? null,
    liveFileId: edition.publication === "LIVE" ? edition.liveFileId : null,
    liveCoverPage: edition.publication === "LIVE" ? edition.liveCoverPage : null,
    pages: (file?.pages ?? []).map(({ pageNumber, state, widthPt, heightPt, printLabel }) => ({ pageNumber, state, widthPt, heightPt, printLabel })),
    blockers: [...approvalBlockers(edition, file), ...(file?.state === "READY" ? await issueProofBlockers(prisma, file.id) : [])],
    takedown,
    approval: edition.approvedFileId
      ? {
          fileId: edition.approvedFileId,
          approvedById: edition.approvedById,
          approvedAt: edition.approvedAt,
          valid: approvalIsValid(edition, files) && selection.current,
          stories: selection.stories,
          storyCount: selection.count,
        }
      : null,
  };
}
