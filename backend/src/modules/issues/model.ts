import { Prisma, type Edition, type EditionFile, type EditionPage } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { can, type Permission, type Resource, type UserActor } from "@/policy";
import { assertCan, authorizeStaff } from "@/lib/authorise";
import { editionViewPermissions } from "@/modules/stories/access";
import type { SessionInfo } from "@/modules/auth/session";

export const publicIssueWhere = {
  publication: "LIVE", OR: [{ liveFileId: { not: null } }, { pdfUrl: { not: null } }],
} satisfies Prisma.EditionWhereInput;

export const issueNotFound = () => new ApiError("NOT_FOUND", "Issue not found", "अंक नहीं मिला");
export const fileNotFound = () => new ApiError("NOT_FOUND", "File not found", "फ़ाइल नहीं मिली");

export const issueAssignments = {
  include: { user: { select: { id: true, name: true, status: true } } },
} satisfies Prisma.EditionAssignmentFindManyArgs;

export type IssueScope = Edition & { assignments: {
  userId: number; endedAt: Date | null; user: { status: string };
}[] };

export const issueResource = (edition: IssueScope): Resource => ({
  editionId: edition.id,
  channelId: "web",
  assigneeIds: edition.assignments.length
    ? edition.assignments.filter((a) => !a.endedAt && a.user.status === "ACTIVE").map((a) => a.userId)
    : edition.createdById ? [edition.createdById] : [],
});

export function issueDecision(actor: UserActor, permission: Permission, resource: Resource) {
  // Assigned revision.view grants are for stories. Issue assignment grants production access.
  return can(actor, permission, permission === "revision.view" ? { ...resource, assigneeIds: undefined } : resource);
}

export function canViewIssue(actor: UserActor, edition: IssueScope) {
  const resource = issueResource(edition);
  return editionViewPermissions.some((p) => issueDecision(actor, p, resource).allowed);
}

export function needIssue(actor: UserActor, edition: IssueScope, permission: Permission, notFound = issueNotFound) {
  if (!canViewIssue(actor, edition)) throw notFound();
  assertCan(actor, permission, issueResource(edition));
}

const prefix = (editionId: number, fileId: number) => `editions/${editionId}/files/${fileId}`;
export const keys = {
  source: (editionId: number, fileId: number) => `${prefix(editionId, fileId)}/source.pdf`,
  intake: (editionId: number, fileId: number, kind: EditionFile["kind"]) =>
    `${prefix(editionId, fileId)}/source.${{ PDF: "pdf", QUARK: "quark", BUNDLE: "zip", TEXT: "txt" }[kind]}`,
  publicPdf: (editionId: number, fileId: number) => `${prefix(editionId, fileId)}/public.pdf`,
  page: (editionId: number, fileId: number, n: number, kind: "preview" | "thumb") =>
    `${prefix(editionId, fileId)}/pages/${n}/${kind}.jpg`,
};

/** Row lock, so commands on one issue run one after another. */
export async function lockIssue(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT id FROM "Edition" WHERE id = ${id} FOR UPDATE`;
  const edition = await tx.edition.findUnique({ where: { id }, include: { assignments: issueAssignments } });
  if (!edition) throw issueNotFound();
  return edition;
}

export async function authorizeIssue(tx: Tx, session: SessionInfo, id: number, permission: Permission, notFound = issueNotFound) {
  const actor = await authorizeStaff(tx, session);
  const edition = await lockIssue(tx, id);
  needIssue(actor, edition, permission, notFound);
  return { actor, edition };
}

export function assertVersion(current: number, expected: number | undefined) {
  if (expected !== undefined && expected !== current) {
    throw new ApiError("CONFLICT", "Someone else changed this. Reload and try again.", "किसी और ने इसे बदला है। दोबारा लोड करें।", {
      currentVersion: current,
    });
  }
}

export const NO_APPROVAL = { approvedFileId: null, approvedStorySelection: Prisma.DbNull, approvalHash: null, approvedById: null, approvedAt: null };

export type ApprovalSubject = { fileId: number; sha256: string; publicPdfSha256?: string | null; startDate: Date; endDate: Date; coverPage: number; stories?: Prisma.JsonValue };

export const approvalHash = (s: ApprovalSubject) =>
  sha256(JSON.stringify([s.fileId, s.sha256, s.startDate.toISOString(), s.endDate.toISOString(), s.coverPage,
    ...(s.publicPdfSha256 ? [s.publicPdfSha256] : []), ...(s.stories ? [s.stories] : [])]));

const hasClearancePdf = (file: EditionFile) =>
  file.validation === null || (file.validation === "VALIDATED" && file.publicPdf && !!file.publicPdfSha256);

export function approvalIsValid(edition: Edition, files: EditionFile[]) {
  const file = files.find((f) => f.id === edition.approvedFileId);
  if (!file?.sha256 || file.publicBlockedAt || file.state !== "READY" || !hasClearancePdf(file) || !edition.startDate || !edition.endDate) return false;
  const { startDate, endDate, coverPage } = edition;
  return edition.approvalHash === approvalHash({ fileId: file.id, sha256: file.sha256, publicPdfSha256: file.publicPdfSha256, startDate, endDate, coverPage, stories: edition.approvedStorySelection });
}

/**
 * The file awaiting approval: the newest usable one uploaded after the public
 * file, otherwise the public file itself.
 */
export function candidateFile<F extends EditionFile>(edition: Edition, files: F[]): F | undefined {
  const live = edition.publication === "LIVE" ? edition.liveFileId : null;
  const newest = files
    .filter((f) => (f.kind === "PDF" || f.kind === "BUNDLE") && f.state !== "CANCELLED" && f.state !== "REPLACED" && (!live || f.id > live))
    // A rejected upload is shown only when there is nothing better.
    .sort((a, b) => Number(a.state === "REJECTED") - Number(b.state === "REJECTED") || b.id - a.id)[0];
  return newest ?? files.find((f) => f.id === live);
}

/** What the slug routes serve: while live, only the released file. */
export function currentFile<F extends EditionFile>(edition: Edition, files: F[]): F | undefined {
  if (edition.publication === "LIVE") return files.find((f) => f.id === edition.liveFileId);
  return candidateFile(edition, files);
}

const blocker = (code: string, message: string, messageHi: string) => ({ code, message, messageHi });

/** What stops an issue from being approved. */
export function approvalBlockers(edition: Edition, file: (EditionFile & { pages: Pick<EditionPage, "pageNumber" | "state">[] }) | undefined) {
  const found = [];
  if (!edition.startDate || !edition.endDate) {
    found.push(blocker("NO_DATES", "Set the issue dates", "अंक की तारीखें भरें"));
  }
  if (!file) found.push(blocker("NO_FILE", "Upload the PDF", "PDF अपलोड करें"));
  else if (file.publicBlockedAt) found.push(blocker("PRINT_BLOCKED", "Upload a corrected PDF", "सुधारी हुई PDF अपलोड करें"));
  else if (file.state === "UPLOADING" || file.state === "INTERRUPTED") {
    found.push(blocker("FILE_UPLOADING", "The upload is not finished", "अपलोड पूरा नहीं हुआ है"));
  } else if (file.state === "CHECKING") {
    found.push(blocker("FILE_CHECKING", "The file is still being checked", "फ़ाइल की जाँच जारी है"));
  } else if (file.state !== "READY" || !hasClearancePdf(file)) {
    found.push(blocker("FILE_REJECTED", "The file did not pass the checks", "फ़ाइल जाँच में पास नहीं हुई"));
  } else if (!file.pages.some((p) => p.pageNumber === edition.coverPage && p.state === "READY")) {
    found.push(blocker("COVER_NOT_READY", "The cover page has no image", "मुखपृष्ठ की तस्वीर नहीं बनी है"));
  }
  return found;
}
