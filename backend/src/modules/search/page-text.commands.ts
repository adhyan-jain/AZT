import { appendChanges } from "@/modules/distribution/journal";
import { runCommand, type CommandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import type { SessionInfo } from "@/modules/auth/session";
import { assertVersion, authorizeIssue, issueNotFound } from "@/modules/issues/model";
import { pageClearance } from "./schemas";

export function clearPageText(session: SessionInfo, id: number, fileId: number, pageNumber: number, body: unknown, ctx: CommandContext) {
  const input = pageClearance.parse(body);
  const action = input.publicText === null ? "issue.page-text.remove" : "issue.page-text.clear";
  return runCommand({
    name: action, actorId: session.actor.id, input: { id, fileId, pageNumber, ...input }, ctx,
    authorize: (tx) => authorizeIssue(tx, session, id, "approval.grant"),
  }, async (tx, { edition }) => {
    assertVersion(edition.version, input.expectedVersion);
    const page = await tx.editionPage.findFirst({ where: { fileId, pageNumber, file: { editionId: id } }, select: { id: true, state: true, file: { select: { state: true } } } });
    if (!page) throw issueNotFound();
    if (input.publicText && (page.state !== "READY" || page.file.state !== "READY")) {
      throw new ApiError("BLOCKED", undefined, "पहले पन्ने की जाँच पूरी करें");
    }
    await tx.editionPage.update({ where: { id: page.id }, data: { publicText: input.publicText, printLabel: input.printLabel } });
    const result = await tx.edition.update({ where: { id }, data: { version: { increment: 1 } }, select: { id: true, version: true } });
    if (edition.publication === "LIVE" && edition.liveFileId === fileId) {
      await appendChanges(tx, { kind: "ISSUE", objectId: id, action: "UPDATE", issueRevision: true });
    }
    return { result, audit: { action, resourceType: "Edition", resourceId: id, diff: { fileId, pageNumber } } };
  });
}
