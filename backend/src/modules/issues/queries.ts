import type { Edition } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { assertCan } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { can, Permission, UserActor } from "@/policy";
import { approvalBlockers, approvalIsValid, candidateFile, issueNotFound, issueResource } from "./model";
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
    select: { pageNumber: true, widthPt: true, heightPt: true, rotation: true, state: true },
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
  "approval.grant",
  "publication.publish",
  "publication.correct",
  "publication.withdraw",
];

/** Staff see an issue if they may review it, or if they work on it. */
export const canViewIssue = (actor: UserActor, edition: Edition) =>
  (["revision.view", "edition.manage", "file.manage"] as const).some(
    (p) => can(actor, p, issueResource(edition)).allowed,
  );

function adminSummary(actor: UserActor, e: Edition) {
  const resource = issueResource(e);
  const { liveFileId, liveCoverPage, approvalHash, approvedFileId, approvedById, approvedAt, ...rest } = e;
  return { ...rest, allowedActions: STAFF_ACTIONS.filter((a) => can(actor, a, resource).allowed) };
}

export async function adminListIssues(actor: UserActor) {
  if (actor.role !== "ADMIN" && actor.grants.length === 0) throw new ApiError("FORBIDDEN");
  const editions = await prisma.edition.findMany({ orderBy: [{ startDate: "desc" }, { id: "desc" }] });
  return editions.filter((e) => canViewIssue(actor, e)).map((e) => adminSummary(actor, e));
}

export async function adminGetIssue(actor: UserActor, id: number) {
  const edition = await prisma.edition.findUnique({ where: { id } });
  if (!edition) throw issueNotFound();
  if (!canViewIssue(actor, edition)) assertCan(actor, "revision.view", issueResource(edition));
  const files = await prisma.editionFile.findMany({
    where: { editionId: id },
    orderBy: { id: "asc" },
    include: {
      // Polled while a file is checked, so textContent (large) stays in the database.
      pages: {
        orderBy: { pageNumber: "asc" },
        select: { pageNumber: true, state: true, widthPt: true, heightPt: true, textQuality: true },
      },
    },
  });
  const file = candidateFile(edition, files);
  return {
    ...adminSummary(actor, edition),
    files: files.map(fileView),
    // `pages` and `blockers` describe `fileId`; readers still get `liveFileId`.
    fileId: file?.id ?? null,
    liveFileId: edition.publication === "LIVE" ? edition.liveFileId : null,
    pages: (file?.pages ?? []).map(({ pageNumber, state, widthPt, heightPt }) => ({ pageNumber, state, widthPt, heightPt })),
    blockers: approvalBlockers(edition, file),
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
