import type { Article, ArticleRevision } from "@/generated/prisma/client";
import { assertCan } from "@/lib/authorise";
import { CommandContext, runCommand, Tx, writeAudit } from "@/lib/command";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { ARTICLE_TRANSITIONS } from "@/lib/machines/story";
import { assertTransition } from "@/lib/machines/transition";
import { enqueue } from "@/jobs/queue";
import { assertVersion } from "@/modules/issues/model";
import { can, Permission, UserActor } from "@/policy";
import { uniqueSlug } from "@/utils/slugify";
import {
  assertNoBlockers,
  cancelSchedule,
  Content,
  contentHash,
  contentOf,
  Locked,
  lockArticle,
  mirror,
  moveRevision,
  publish,
  sanitiseBody,
  scheduleKey,
  storyResource,
} from "./model";
import * as schemas from "./schemas";

const audit = (action: string, id: number, extra: { reason?: string; diff?: object } = {}) => ({
  action,
  resourceType: "Article",
  resourceId: id,
  ...extra,
});

async function summary(tx: Tx, id: number) {
  const a = await tx.article.findUniqueOrThrow({ where: { id }, include: { workingRevision: true } });
  return {
    id,
    slug: a.slug,
    version: a.version,
    publication: a.publication,
    revisionId: a.workingRevisionId,
    state: a.workingRevision?.state ?? null,
    contentHash: a.workingRevision?.contentHash ?? null,
  };
}

/**
 * One command on one story: row lock, version check, the work, version bump,
 * audit row, all in one transaction.
 */
function storyCommand(
  name: string,
  actor: UserActor,
  id: number,
  input: { expectedVersion?: number },
  ctx: CommandContext,
  work: (tx: Tx, article: Locked) => Promise<{ reason?: string; diff?: object } | void>,
) {
  return runCommand({ name, actorId: actor.id, input: { id, ...input }, ctx }, async (tx) => {
    const article = await lockArticle(tx, id);
    // Permission is checked in `work`, before anything is written.
    assertVersion(article.version, input.expectedVersion);
    const extra = await work(tx, article);
    await tx.article.update({ where: { id }, data: { version: { increment: 1 } } });
    return { result: await summary(tx, id), audit: audit(name, id, extra ?? {}) };
  });
}

function need(actor: UserActor, article: Locked, ...permissions: Permission[]) {
  for (const permission of permissions) {
    assertCan(actor, permission, storyResource(article, article.workingRevision?.state));
  }
}

function working(article: Locked): ArticleRevision {
  if (!article.workingRevision) throw new ApiError("ILLEGAL_TRANSITION", "This story has no draft", "इस खबर का मसौदा नहीं है");
  return article.workingRevision;
}

/** Publishing a live story again is a correction. */
const releasePermissions = (article: Locked): Permission[] =>
  article.publication === "LIVE" ? ["publication.publish", "publication.correct"] : ["publication.publish"];

async function assertTags(tx: Tx, content: Content) {
  const counts = await Promise.all([
    tx.region.count({ where: { id: { in: content.regionIds } } }),
    tx.community.count({ where: { id: { in: content.communityIds } } }),
    tx.category.count({ where: { id: { in: content.categoryIds } } }),
  ]);
  const wanted = [content.regionIds, content.communityIds, content.categoryIds];
  if (counts.some((n, i) => n !== wanted[i].length)) {
    throw new ApiError("VALIDATION", "Unknown region, community or category", "क्षेत्र, समुदाय या श्रेणी मौजूद नहीं है");
  }
}

/**
 * Saves text as the working draft. A draft is edited in place; anything already
 * sent for review is left as it was and a new draft takes its place.
 */
async function writeDraft(tx: Tx, actor: UserActor, article: Locked, content: Content, forceNew = false) {
  const current = article.workingRevision;
  const data = { ...content, contentHash: contentHash(content) };
  const editable = current?.state === "DRAFT" || current?.state === "CHANGES_REQUESTED";

  if (current && editable && !forceNew) {
    if (current.state === "CHANGES_REQUESTED") await moveRevision(tx, current, "DRAFT");
    await tx.articleRevision.update({ where: { id: current.id }, data });
  } else {
    // An unreleased older draft is finished; the public copy stays as it is.
    if (current && current.id !== article.liveRevisionId && current.state !== "REJECTED") {
      await cancelSchedule(tx, current);
      await moveRevision(tx, current, "SUPERSEDED");
    }
    const last = await tx.articleRevision.aggregate({ where: { articleId: article.id }, _max: { number: true } });
    const next = await tx.articleRevision.create({
      data: { ...data, articleId: article.id, number: (last._max.number ?? 0) + 1, createdById: actor.id },
    });
    await tx.article.update({ where: { id: article.id }, data: { workingRevisionId: next.id } });
  }
  if (article.publication === "UNRELEASED") await mirror(tx, article.id, content);
}

async function assertIssue(tx: Tx, editionId: number | null | undefined) {
  if (editionId && !(await tx.edition.count({ where: { id: editionId } }))) {
    throw new ApiError("VALIDATION", "That issue does not exist", "वह अंक मौजूद नहीं है");
  }
}

/** A new unreleased story with its first draft. Callers check permission. */
export async function newArticle(
  tx: Tx,
  actor: UserActor,
  content: Content,
  placement: Partial<Pick<Article, "editionId" | "pdfPageNumber" | "standalone" | "isHighlighted" | "score">>,
) {
  // The slug is fixed here: later headline changes must not break links.
  const slug = await uniqueSlug(content.title, "story", async (s) => !!(await tx.article.findUnique({ where: { slug: s } })));
  const article = await tx.article.create({
    data: { ...placement, title: content.title, slug, createdById: actor.id },
    include: { workingRevision: true },
  });
  await writeDraft(tx, actor, article, content);
  return article;
}

export function createStory(actor: UserActor, body: unknown, ctx: CommandContext) {
  const input = schemas.createStoryInput.parse(body);
  return runCommand({ name: "article.create", actorId: actor.id, input, ctx }, async (tx) => {
    const own = { ownerId: actor.id, assigneeIds: [actor.id] };
    assertCan(actor, "draft.create", own);
    if (input.isHighlighted || input.score) assertCan(actor, "publication.publish", own);

    const { editionId, pdfPageNumber, standalone, isHighlighted, score, ...rest } = input;
    const content = contentOf({ ...rest, content: sanitiseBody(rest.content ?? null) });
    await assertTags(tx, content);
    await assertIssue(tx, editionId);
    const article = await newArticle(tx, actor, content, {
      editionId: standalone ? null : editionId,
      pdfPageNumber: standalone ? null : pdfPageNumber,
      standalone,
      isHighlighted,
      score,
    });
    return { result: await summary(tx, article.id), audit: audit("article.create", article.id) };
  });
}

export function saveDraft(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const { expectedVersion, ...changes } = schemas.draftInput.parse(body);
  return storyCommand("article.draft.save", actor, id, { expectedVersion, ...changes }, ctx, async (tx, article) => {
    need(actor, article, "draft.edit");
    if (changes.content !== undefined) changes.content = sanitiseBody(changes.content);
    const base = article.workingRevision ?? article;
    const content = contentOf({ ...contentOf(base as Content), ...changes });
    await assertTags(tx, content);
    await writeDraft(tx, actor, article, content);
    // Field names only: the audit log is permanent, so no article text.
    return { diff: { fields: Object.keys(changes) } };
  });
}

export function restoreRevision(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.restoreInput.parse(body);
  return storyCommand("article.draft.restore", actor, id, input, ctx, async (tx, article) => {
    need(actor, article, "draft.edit");
    const source = await tx.articleRevision.findFirst({ where: { id: input.revisionId, articleId: id } });
    if (!source) throw new ApiError("NOT_FOUND", "Revision not found", "प्रति नहीं मिली");
    await writeDraft(tx, actor, article, contentOf(source), true);
    return { diff: { fromRevision: source.id } };
  });
}

export function submit(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionInput.parse(body ?? {});
  return storyCommand("article.submit", actor, id, input, ctx, async (tx, article) => {
    const resource = storyResource(article, article.workingRevision?.state);
    if (!can(actor, "approval.request", resource).allowed) assertCan(actor, "draft.submit", resource);
    let revision = working(article);
    if (revision.state === "CHANGES_REQUESTED") revision = await moveRevision(tx, revision, "DRAFT");
    await moveRevision(tx, revision, "IN_REVIEW", { contentHash: contentHash(revision), reviewReason: null });
  });
}

function review(state: "CHANGES_REQUESTED" | "REJECTED", name: string) {
  return (actor: UserActor, id: number, body: unknown, ctx: CommandContext) => {
    const input = schemas.reasonInput.parse(body);
    return storyCommand(name, actor, id, input, ctx, async (tx, article) => {
      need(actor, article, "approval.grant");
      await moveRevision(tx, working(article), state, { reviewReason: input.reason });
      return { reason: input.reason };
    });
  };
}

export const requestChanges = review("CHANGES_REQUESTED", "article.requestChanges");
export const reject = review("REJECTED", "article.reject");

async function approveRevision(tx: Tx, actor: UserActor, article: Locked, revision: ArticleRevision) {
  // SCHEDULED -> APPROVED is unschedule's edge, not a second approval.
  if (revision.state !== "IN_REVIEW") {
    throw new ApiError("ILLEGAL_TRANSITION", undefined, undefined, { from: revision.state, to: "APPROVED" });
  }
  await assertNoBlockers(tx, article.id, revision);
  return moveRevision(tx, revision, "APPROVED", {
    contentHash: contentHash(revision),
    approvedById: actor.id,
    approvedAt: clock.now(),
  });
}

export function approve(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionInput.parse(body ?? {});
  return storyCommand("article.approve", actor, id, input, ctx, async (tx, article) => {
    need(actor, article, "approval.grant");
    await approveRevision(tx, actor, article, working(article));
  });
}

export function schedule(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.scheduleInput.parse(body);
  return storyCommand("article.schedule", actor, id, input, ctx, async (tx, article) => {
    need(actor, article, "publication.schedule", ...(article.publication === "LIVE" ? (["publication.correct"] as const) : []));
    const revision = working(article);
    if (input.publishAt <= clock.now()) {
      throw new ApiError("VALIDATION", "Choose a time in the future", "आगे का समय चुनें");
    }
    if (article.publication === "LIVE" && !input.correctionNote) {
      throw new ApiError("VALIDATION", "Say what was corrected", "बताएँ कि क्या सुधारा गया");
    }
    await assertNoBlockers(tx, id, revision);
    await moveRevision(tx, revision, "SCHEDULED", {
      scheduledFor: input.publishAt,
      scheduledById: actor.id,
      correctionNote: input.correctionNote ?? null,
      reviewReason: null,
    });
    await enqueue(tx, {
      type: "article.release",
      dedupeKey: scheduleKey(revision.id, input.publishAt),
      payload: { articleId: id, revisionId: revision.id, publishAt: input.publishAt.toISOString() },
      runAfter: input.publishAt,
      createdById: actor.id,
    });
    return { diff: { publishAt: input.publishAt.toISOString() } };
  });
}

export function unschedule(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionInput.parse(body ?? {});
  return storyCommand("article.unschedule", actor, id, input, ctx, async (tx, article) => {
    need(actor, article, "publication.schedule");
    const revision = working(article);
    if (revision.state !== "SCHEDULED") {
      throw new ApiError("ILLEGAL_TRANSITION", undefined, undefined, { from: revision.state });
    }
    await cancelSchedule(tx, revision);
    await moveRevision(tx, revision, "APPROVED", { scheduledFor: null, scheduledById: null });
  });
}

export function release(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.releaseInput.parse(body);
  return storyCommand("article.release", actor, id, input, ctx, async (tx, article) => {
    need(actor, article, ...releasePermissions(article));
    const revision = working(article);
    assertTransition(ARTICLE_TRANSITIONS, article.publication, "LIVE");
    if (
      revision.id !== input.revisionId ||
      revision.contentHash !== input.contentHash ||
      contentHash(revision) !== input.contentHash
    ) {
      throw new ApiError("CONFLICT", "The story changed after you looked at it", "आपके देखने के बाद खबर बदल गई है");
    }
    await assertNoBlockers(tx, id, revision);
    await cancelSchedule(tx, revision);
    await publish(tx, article, revision, actor.id, input.correctionNote);
    return { diff: { revisionId: revision.id } };
  });
}

/** For an owner working alone: submit, approve and release, or nothing at all. */
export function publishNow(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.publishNowInput.parse(body ?? {});
  return storyCommand("article.release", actor, id, input, ctx, async (tx, article) => {
    need(actor, article, "approval.grant", ...releasePermissions(article));
    let revision = working(article);
    const step = (action: string) =>
      writeAudit(tx, actor.id, ctx.correlationId, audit(action, id, { diff: { revisionId: revision.id } }));

    if (revision.state === "CHANGES_REQUESTED") revision = await moveRevision(tx, revision, "DRAFT");
    if (revision.state === "DRAFT") {
      revision = await moveRevision(tx, revision, "IN_REVIEW", { reviewReason: null });
      await step("article.submit");
    }
    if (revision.state === "IN_REVIEW") {
      revision = await approveRevision(tx, actor, article, revision);
      await step("article.approve");
    } else {
      await assertNoBlockers(tx, id, revision);
    }
    await cancelSchedule(tx, revision);
    await publish(tx, article, revision, actor.id, input.correctionNote);
    return { diff: { revisionId: revision.id, publishNow: true } };
  });
}

export function withdraw(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.reasonInput.parse(body);
  return storyCommand("article.withdraw", actor, id, input, ctx, async (tx, article) => {
    need(actor, article, "publication.withdraw");
    assertTransition(ARTICLE_TRANSITIONS, article.publication, "WITHDRAWN");
    const revision = article.workingRevision;
    // A correction waiting on the clock must not bring the story back.
    if (revision?.state === "SCHEDULED") {
      await cancelSchedule(tx, revision);
      await moveRevision(tx, revision, "APPROVED", { scheduledFor: null, scheduledById: null });
    }
    await tx.article.update({
      where: { id },
      data: { publication: "WITHDRAWN", isPublished: false, withdrawnAt: clock.now(), withdrawReason: input.reason },
    });
    return { reason: input.reason };
  });
}

export function setPlacement(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const { expectedVersion, ...changes } = schemas.placementInput.parse(body);
  return storyCommand("article.update", actor, id, { expectedVersion, ...changes }, ctx, async (tx, article) => {
    const fields = Object.keys(changes);
    const needed: Permission[] = [];
    if (fields.some((f) => f === "isHighlighted" || f === "score")) needed.push("publication.publish");
    if (fields.some((f) => f !== "isHighlighted" && f !== "score") || !fields.length) needed.push("draft.edit");
    if (article.publication === "LIVE" && needed.includes("draft.edit")) needed.push("publication.correct");
    need(actor, article, ...needed);
    await assertIssue(tx, changes.editionId);
    await tx.article.update({
      where: { id },
      data: changes.standalone ? { ...changes, editionId: null, pdfPageNumber: null } : changes,
    });
    return { diff: { fields } };
  });
}

export function setPages(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.pagesInput.parse(body);
  return storyCommand("article.pages", actor, id, input, ctx, async (tx, article) => {
    need(actor, article, "article.classify", ...(article.publication === "LIVE" ? (["publication.correct"] as const) : []));
    for (const link of input.links) {
      const found = await tx.editionPage.count({
        where: { fileId: link.editionFileId, pageNumber: link.pageNumber, file: { state: "READY" } },
      });
      if (!found) {
        throw new ApiError("VALIDATION", `Page ${link.pageNumber} is not available in that file`, "उस फ़ाइल में यह पन्ना नहीं है");
      }
    }
    await tx.articlePageLink.deleteMany({ where: { articleId: id } });
    await tx.articlePageLink.createMany({
      data: input.links.map((l) => ({ ...l, articleId: id, regions: l.regions ?? [] })),
      skipDuplicates: true,
    });
    return { diff: { links: input.links.length } };
  });
}

/** Only a story nobody has ever read can be removed. */
export function deleteStory(actor: UserActor, id: number, ctx: CommandContext) {
  return runCommand({ name: "article.delete", actorId: actor.id, input: { id }, ctx }, async (tx) => {
    const article = await lockArticle(tx, id);
    need(actor, article, "draft.edit");
    if (article.publication !== "UNRELEASED") {
      throw new ApiError("BLOCKED", "A published story is withdrawn, not deleted", "प्रकाशित खबर हटाई जाती है, मिटाई नहीं जाती");
    }
    if (article.workingRevision) await cancelSchedule(tx, article.workingRevision);
    await tx.article.delete({ where: { id } });
    return { result: { ok: true }, audit: audit("article.delete", id) };
  });
}
