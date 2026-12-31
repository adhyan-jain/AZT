import type { z } from "zod";
import { assertCan } from "@/lib/authorise";
import type { Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import type { UserActor } from "@/policy";
import { storyAccessWhere } from "@/modules/stories/access";
import { assertNoBlockers, contentHash, lockArticle, storyNotFound, storyResource } from "@/modules/stories/model";
import { assertVersion } from "./model";
import type { storySelection } from "./schemas";

export type Selection = z.infer<typeof storySelection>;

export async function lockSelection(tx: Tx, actor: UserActor, editionId: number, selection: Selection, phase: "approve" | "publish", replay: boolean) {
  const checked = [];
  for (const item of selection) {
    const article = await lockArticle(tx, item.id);
    const visible = await tx.article.count({ where: { id: item.id, editionId, deletedAt: null, AND: [storyAccessWhere(actor)] } });
    if (!visible) throw storyNotFound();
    const resource = storyResource(article);
    assertCan(actor, phase === "approve" ? "approval.grant" : "publication.publish", resource);
    if (replay) continue;
    assertVersion(article.version, item.expectedVersion);
    const revision = article.workingRevision;
    if (!revision || revision.id !== item.revisionId || contentHash(revision) !== revision.contentHash) {
      throw new ApiError("CONFLICT", undefined, "चुनी गई खबर की प्रति बदल गई है।");
    }
    if (revision.state !== "APPROVED" || !revision.approvedAt || article.publication === "LIVE") {
      throw new ApiError("BLOCKED", undefined, "हर चुनी खबर की मंज़ूर प्रति तैयार रखें। वेबसाइट पर लगी खबर अलग से सुधारें।");
    }
    await assertNoBlockers(tx, article.id, revision);
    checked.push({ article, revision });
  }
  return checked;
}

export function approvalSelection(checked: Awaited<ReturnType<typeof lockSelection>>) {
  return checked.map(({ article, revision }) => [article.id, revision.id, revision.contentHash]);
}
