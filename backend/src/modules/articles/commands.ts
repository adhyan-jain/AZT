import { CommandContext, runCommand } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { can, Permission, UserActor } from "@/policy";
import { updateArticleInput } from "./schemas";

const PUBLICATION_FIELDS = ["isPublished", "isHighlighted"];

export function updateArticle(actor: UserActor, articleId: number, body: unknown, ctx: CommandContext) {
  const input = updateArticleInput.parse(body);
  return runCommand(
    { name: "article.update", actorId: actor.id, input: { articleId, ...input }, ctx },
    async (tx) => {
      const before = await tx.article.findUnique({ where: { id: articleId } });
      if (!before) throw new ApiError("NOT_FOUND", "Article not found", "लेख नहीं मिला");

      const fields = Object.keys(input);
      const needed: Permission[] = [];
      if (fields.some((f) => PUBLICATION_FIELDS.includes(f))) needed.push("publication.publish");
      if (fields.some((f) => !PUBLICATION_FIELDS.includes(f))) {
        needed.push("draft.edit");
        if (before.isPublished) needed.push("publication.correct");
      }
      // An empty body still has to come from someone who may edit.
      for (const permission of needed.length ? needed : (["draft.edit"] as Permission[])) {
        const decision = can(actor, permission);
        if (!decision.allowed) throw new ApiError("FORBIDDEN", decision.reason, decision.reasonHi);
      }

      const { regionIds, communityIds, categoryIds, ...data } = input;
      if (data.standalone) {
        data.editionId = null;
        data.pdfPageNumber = null;
      }
      const result = await tx.article.update({ where: { id: articleId }, data });

      if (regionIds) {
        await tx.articleRegion.deleteMany({ where: { articleId } });
        await tx.articleRegion.createMany({
          data: regionIds.map((regionId) => ({ articleId, regionId })),
          skipDuplicates: true,
        });
      }
      if (communityIds) {
        await tx.articleCommunity.deleteMany({ where: { articleId } });
        await tx.articleCommunity.createMany({
          data: communityIds.map((communityId) => ({ articleId, communityId })),
          skipDuplicates: true,
        });
      }
      if (categoryIds) {
        await tx.articleCategory.deleteMany({ where: { articleId } });
        await tx.articleCategory.createMany({
          data: categoryIds.map((categoryId) => ({ articleId, categoryId })),
          skipDuplicates: true,
        });
      }

      return {
        result,
        audit: {
          action: "article.update",
          resourceType: "Article",
          resourceId: articleId,
          // Field names only: the audit log is permanent, so no article text.
          diff: { fields },
        },
      };
    },
  );
}
