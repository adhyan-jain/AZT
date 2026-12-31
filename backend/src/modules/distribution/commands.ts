import { authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import { randomToken, sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import type { SessionInfo } from "@/modules/auth/session";
import { publicIssueWhere } from "@/modules/issues/model";
import { storyPictureNames } from "@/modules/media/queries";
import { imageUrl } from "@/modules/media/store";
import { publicStoryWhere } from "@/modules/stories/model";
import { appendChanges, lockJournal } from "./journal";
import { createTokenInput } from "./schemas";

export const tokenSelect = { id: true, label: true, scope: true, createdAt: true, revokedAt: true } as const;

export function createToken(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = createTokenInput.parse(body);
  return runCommand({
    name: "feedToken.create", actorId: session.actor.id, input, ctx, once: true,
    authorize: (tx) => authorizeStaff(tx, session, "feed.manage", { recent: true }),
  }, async (tx) => {
    const token = `azt_feed_${randomToken()}`;
    const row = await tx.feedToken.create({
      data: { ...input, tokenHash: sha256(token), createdAt: clock.now() }, select: tokenSelect,
    });
    return { result: { ...row, token }, audit: { action: "feedToken.create", resourceType: "FeedToken", resourceId: row.id, diff: { scope: row.scope } } };
  });
}

export function revokeToken(session: SessionInfo, id: number, ctx: CommandContext) {
  return runCommand({
    name: "feedToken.revoke", actorId: session.actor.id, input: { id }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "feed.manage", { recent: true }),
  }, async (tx) => {
    const updated = await tx.feedToken.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: clock.now() } });
    const row = await tx.feedToken.findUnique({ where: { id }, select: tokenSelect });
    if (!row) throw new ApiError("NOT_FOUND");
    if (!updated.count) throw new ApiError("ILLEGAL_TRANSITION", "Feed token already revoked", "यह टोकन पहले ही बंद है");
    return { result: row, audit: { action: "feedToken.revoke", resourceType: "FeedToken", resourceId: id } };
  });
}

export async function recordMediaChange(tx: Tx, name: string, action: "UPDATE" | "RIGHTS_REVOKED") {
  // Order the affected-item lookup with concurrent releases, including a revocation before first use.
  await lockJournal(tx);
  const url = imageUrl(name);
  const [stories, issues] = await Promise.all([
    tx.article.findMany({ where: { ...publicStoryWhere, OR: [{ featuredImage: { contains: url } }, { content: { contains: url } }] },
      select: { id: true, content: true, featuredImage: true }, orderBy: { id: "asc" } }),
    tx.edition.findMany({ where: { ...publicIssueWhere, liveFileId: null, legacyPdfBlockedAt: null, coverImage: url },
      select: { id: true, coverImage: true }, orderBy: { id: "asc" } }),
  ]);
  await appendChanges(tx,
    ...stories.filter((row) => storyPictureNames(row).includes(name)).map(({ id }) => ({ kind: "STORY" as const, objectId: id, action })),
    ...issues.map(({ id }) => ({ kind: "ISSUE" as const, objectId: id, action })),
  );
}
