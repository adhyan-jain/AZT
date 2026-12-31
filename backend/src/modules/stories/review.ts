import { clock } from "@/lib/clock";
import type { CommandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { ANNOTATION_TRANSITIONS } from "@/lib/machines/story";
import { assertTransition } from "@/lib/machines/transition";
import type { SessionInfo } from "@/modules/auth/session";
import { applyDraft, need, storyCommand } from "./commands";
import { annotationInput, decisionInput, draftInput } from "./schemas";

const missing = () => new ApiError("NOT_FOUND", "Annotation or revision not found", "टिप्पणी या प्रति नहीं मिली");
const changed = () => new ApiError("CONFLICT", "The quoted text changed or is ambiguous", "चुना हुआ पाठ बदल गया है या एक से अधिक जगह है। नया सुझाव दें।");

function position(value: string, quote: string) {
  const start = value.indexOf(quote);
  if (start < 0 || value.indexOf(quote, start + 1) >= 0) throw changed();
  return start;
}

export function annotate(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = annotationInput.parse(body);
  return storyCommand("article.annotation.add", session, id, input, ctx, "revision.annotate", async (tx, article, actor) => {
    const revision = await tx.articleRevision.findFirst({ where: { id: input.revisionId, articleId: id } });
    if (!revision) throw missing();
    if (input.kind === "SUGGESTION" && (revision.id !== article.workingRevisionId ||
      !["DRAFT", "IN_REVIEW", "CHANGES_REQUESTED"].includes(revision.state))) {
      throw new ApiError("ILLEGAL_TRANSITION", "Suggest changes on the working draft under review", "सुझाव मौजूदा मसौदे या जाँच वाली प्रति पर दें");
    }
    const value = revision[input.field];
    if (input.quote) position(value ?? "", input.quote);
    const { expectedVersion, ...annotation } = input;
    const saved = await tx.revisionAnnotation.create({
      data: { ...annotation, baseValue: input.quote || input.kind === "COMMENT" ? null : value,
        authorId: actor.id, createdAt: clock.now() },
    });
    return { diff: { annotationId: saved.id, revisionId: revision.id, field: input.field, kind: input.kind } };
  });
}

export function decideAnnotation(session: SessionInfo, id: number, annotationId: number, body: unknown, ctx: CommandContext) {
  const input = decisionInput.parse(body);
  return storyCommand("article.annotation.decide", session, id, { annotationId, ...input }, ctx, (actor, article) => {
    need(actor, article, "suggestion.resolve", ...(input.state === "ACCEPTED" ? ["draft.edit" as const] : []));
  }, async (tx, article, actor) => {
    const annotation = await tx.revisionAnnotation.findFirst({ where: { id: annotationId, revision: { articleId: id } } });
    if (!annotation) throw missing();
    assertTransition(ANNOTATION_TRANSITIONS, annotation.state, input.state);
    if (annotation.kind === "COMMENT" && input.state !== "RESOLVED") {
      throw new ApiError("ILLEGAL_TRANSITION");
    }
    if (input.state === "ACCEPTED") {
      const revision = article.workingRevision;
      if (!revision) throw missing();
      const field = annotationInput.shape.field.parse(annotation.field);
      const current = revision[field];
      let value = annotation.replacement ?? "";
      if (annotation.quote) {
        const text = current ?? "";
        const start = position(text, annotation.quote);
        value = text.slice(0, start) + value + text.slice(start + annotation.quote.length);
      } else if (current !== annotation.baseValue) throw changed();
      if (revision.id !== annotation.revisionId) {
        throw new ApiError("CONFLICT", "The suggestion belongs to an earlier revision", "सुझाव पुरानी प्रति पर है। मौजूदा प्रति पर नया सुझाव दें।");
      }
      const { expectedVersion, ...changes } = draftInput.parse({ expectedVersion: input.expectedVersion, [field]: value });
      await applyDraft(tx, actor, article, changes);
    }
    await tx.revisionAnnotation.update({ where: { id: annotationId }, data: { state: input.state, decidedAt: clock.now() } });
    return { diff: { annotationId, state: input.state } };
  });
}
