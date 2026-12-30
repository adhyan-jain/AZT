import type { Edition, EditionFile, EditionPage } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import type { Resource } from "@/policy";

export const issueNotFound = () => new ApiError("NOT_FOUND", "Issue not found", "अंक नहीं मिला");

// There is no assignment model yet: whoever created an issue is its assignee.
export const issueResource = (edition: Pick<Edition, "id" | "createdById">): Resource => ({
  editionId: edition.id,
  ownerId: edition.createdById ?? undefined,
  assigneeIds: edition.createdById ? [edition.createdById] : [],
});

const prefix = (editionId: number, fileId: number) => `editions/${editionId}/files/${fileId}`;
export const keys = {
  source: (editionId: number, fileId: number) => `${prefix(editionId, fileId)}/source.pdf`,
  page: (editionId: number, fileId: number, n: number, kind: "preview" | "thumb") =>
    `${prefix(editionId, fileId)}/pages/${n}/${kind}.jpg`,
};

/** Row lock, so commands on one issue run one after another. */
export async function lockIssue(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT id FROM "Edition" WHERE id = ${id} FOR UPDATE`;
  const edition = await tx.edition.findUnique({ where: { id } });
  if (!edition) throw issueNotFound();
  return edition;
}

export function assertVersion(current: number, expected: number | undefined) {
  if (expected !== undefined && expected !== current) {
    throw new ApiError("CONFLICT", "Someone else changed this. Reload and try again.", "किसी और ने इसे बदला है। दोबारा लोड करें।", {
      currentVersion: current,
    });
  }
}

export const NO_APPROVAL = { approvedFileId: null, approvalHash: null, approvedById: null, approvedAt: null };

export type ApprovalSubject = { fileId: number; sha256: string; startDate: Date; endDate: Date; coverPage: number };

export const approvalHash = (s: ApprovalSubject) =>
  sha256(JSON.stringify([s.fileId, s.sha256, s.startDate.toISOString(), s.endDate.toISOString(), s.coverPage]));

export function approvalIsValid(edition: Edition, files: EditionFile[]) {
  const file = files.find((f) => f.id === edition.approvedFileId);
  if (!file?.sha256 || file.state !== "READY" || !edition.startDate || !edition.endDate) return false;
  const { startDate, endDate, coverPage } = edition;
  return edition.approvalHash === approvalHash({ fileId: file.id, sha256: file.sha256, startDate, endDate, coverPage });
}

/**
 * The file awaiting approval: the newest usable one uploaded after the public
 * file, otherwise the public file itself.
 */
export function candidateFile<F extends EditionFile>(edition: Edition, files: F[]): F | undefined {
  const live = edition.publication === "LIVE" ? edition.liveFileId : null;
  const newest = files
    .filter((f) => f.state !== "CANCELLED" && f.state !== "REPLACED" && (!live || f.id > live))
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
  else if (file.state === "UPLOADING") {
    found.push(blocker("FILE_UPLOADING", "The upload is not finished", "अपलोड पूरा नहीं हुआ है"));
  } else if (file.state === "CHECKING") {
    found.push(blocker("FILE_CHECKING", "The file is still being checked", "फ़ाइल की जाँच जारी है"));
  } else if (file.state !== "READY") {
    found.push(blocker("FILE_REJECTED", "The file did not pass the checks", "फ़ाइल जाँच में पास नहीं हुई"));
  } else if (!file.pages.some((p) => p.pageNumber === edition.coverPage && p.state === "READY")) {
    found.push(blocker("COVER_NOT_READY", "The cover page has no image", "मुखपृष्ठ की तस्वीर नहीं बनी है"));
  }
  return found;
}
