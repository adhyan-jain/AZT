import { appendChanges } from "@/modules/distribution/journal";
import type { Article, ArticleRevision } from "@/generated/prisma/client";
import { blockStoryPrint, takedownImpact } from "./takedown";
import { assertCan, authorizeStaff } from "@/lib/authorise";
import { CommandContext, runCommand, Tx, writeAudit } from "@/lib/command";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { ARTICLE_TRANSITIONS } from "@/lib/machines/story";
import { assertTransition } from "@/lib/machines/transition";
import { enqueue } from "@/jobs/queue";
import { assertRecentAuth, reloadSession, type SessionInfo } from "@/modules/auth/session";
import { assertVersion, fileNotFound, issueNotFound } from "@/modules/issues/model";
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
  purgeAfter,
  removalReferences,
  sanitiseBody,
  scheduleKey,
  storyResource,
  StoryScope,
  storyNotFound,
  storyScopeInclude,
  storyViewDecision,
} from "./model";
import * as schemas from "./schemas";
import { editionAccessWhere } from "./access";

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
export function storyCommand<I extends { expectedVersion?: number }>(
  name: string,
  session: SessionInfo,
  id: number,
  input: I,
  ctx: CommandContext,
  permission: Permission | ((actor: UserActor, article: Locked, replay: boolean, tx: Tx) => void | Promise<void>),
  work: (tx: Tx, article: Locked, actor: UserActor) => Promise<{ reason?: string; diff?: object } | void>,
  inBin = false,
) {
  return runCommand({
    name, actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: async (tx, replay) => {
      const actor = await authorizeStaff(tx, session);
      if (name === "article.assign" || name === "article.unassign") {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('assignment.work'))`;
      }
      const article = await lockArticle(tx, id);
      if (!storyViewDecision(actor, article).allowed || (!replay && !!article.deletedAt !== inBin)) throw storyNotFound();
      if (typeof permission === "string") need(actor, article, permission);
      else await permission(actor, article, !!replay, tx);
      return { actor, article };
    },
  }, async (tx, { actor, article }) => {
    assertVersion(article.version, input.expectedVersion);
    const extra = await work(tx, article, actor);
    await tx.article.update({ where: { id }, data: { version: { increment: 1 } } });
    return { result: await summary(tx, id), audit: audit(name, id, extra ?? {}) };
  });
}

export function need(actor: UserActor, article: StoryScope, ...permissions: Permission[]) {
  for (const permission of permissions) {
    assertCan(actor, permission, storyResource(article));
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
    tx.tag.count({ where: { id: { in: content.tagIds } } }),
    tx.subject.count({ where: { id: { in: content.subjectIds } } }),
  ]);
  const wanted = [content.regionIds, content.communityIds, content.categoryIds, content.tagIds, content.subjectIds];
  if (counts.some((n, i) => n !== wanted[i].length)) {
    throw new ApiError("VALIDATION", "Unknown region, community, category or tag", "चुना हुआ नाम, इलाका, समाज, विषय या टैग नहीं मिला");
  }
}

/**
 * Saves text as the working draft. A draft is edited in place; anything already
 * sent for review is left as it was and a new draft takes its place.
 */
export async function writeDraft(tx: Tx, actor: UserActor, article: Locked, content: Content, forceNew = false) {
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

async function assertIssue(tx: Tx, actor: UserActor, editionId: number | null | undefined) {
  if (editionId && !(await tx.edition.count({ where: { id: editionId,
    OR: [{ publication: "LIVE" }, editionAccessWhere(actor)] } }))) {
    throw issueNotFound();
  }
}

export async function lockArticleSlugCreation(tx: Tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('article.slug'))`;
}

/** A new unreleased story with its first draft. Callers check permission. */
export async function newArticle(
  tx: Tx,
  actor: UserActor,
  content: Content,
  placement: Partial<Pick<Article, "editionId" | "pdfPageNumber" | "standalone" | "isHighlighted" | "score">>,
) {
  // The slug is fixed here: later headline changes must not break links.
  await lockArticleSlugCreation(tx);
  const slug = await uniqueSlug(content.title, "story", async (s) =>
    !!(await tx.article.count({ where: { slug: s } }) || await tx.storySlug.count({ where: { slug: s } })),
  );
  const article = await tx.article.create({
    data: { ...placement, title: content.title, slug, createdById: actor.id },
    include: storyScopeInclude,
  });
  await writeDraft(tx, actor, article, content);
  const resource = storyResource({ ...article, workingRevision: { ...content, state: "DRAFT" } });
  const role = can(actor, "article.assign", resource).allowed ? "EDITOR" : "AUTHOR";
  await tx.storyAssignment.create({ data: { articleId: article.id, userId: actor.id, assignedById: actor.id, role } });
  return article;
}

export function createStory(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = schemas.createStoryInput.parse(body);
  return runCommand({ name: "article.create", actorId: session.actor.id, input, ctx,
    authorize: async (tx) => {
      const actor = await authorizeStaff(tx, session);
      const own = { ownerId: actor.id, assigneeIds: [actor.id], channelId: "web",
        editionId: input.standalone ? undefined : input.editionId ?? undefined,
        regionIds: input.regionIds, communityIds: input.communityIds, categoryIds: input.categoryIds,
      };
      assertCan(actor, "draft.create", own);
      if (input.isHighlighted || input.score) assertCan(actor, "publication.publish", own);
      if (!input.standalone) await assertIssue(tx, actor, input.editionId);
      return actor;
    },
  }, async (tx, actor) => {
    const { editionId, pdfPageNumber, standalone, isHighlighted, score, ...rest } = input;
    const content = contentOf({ ...rest, content: sanitiseBody(rest.content ?? null) });
    await assertTags(tx, content);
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

export async function applyDraft(tx: Tx, actor: UserActor, article: Locked, changes: Partial<Content>) {
  const base = article.workingRevision ?? article;
  const content = contentOf({ ...contentOf(base as Content), ...changes });
  if (changes.content !== undefined) content.content = sanitiseBody(content.content);
  need(actor, { ...article, workingRevision: {
    ...content,
    state: article.workingRevision?.state ?? "DRAFT",
  } }, "draft.edit");
  await assertTags(tx, content);
  await writeDraft(tx, actor, article, content);
}

export function saveDraft(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const { expectedVersion, ...changes } = schemas.draftInput.parse(body);
  return storyCommand("article.draft.save", session, id, { expectedVersion, ...changes }, ctx, "draft.edit", async (tx, article, actor) => {
    await applyDraft(tx, actor, article, changes);
    // Field names only: the audit log is permanent, so no article text.
    return { diff: { fields: Object.keys(changes) } };
  });
}

export function restoreRevision(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.restoreInput.parse(body);
  return storyCommand("article.draft.restore", session, id, input, ctx, "draft.edit", async (tx, article, actor) => {
    const source = await tx.articleRevision.findFirst({ where: { id: input.revisionId, articleId: id } });
    if (!source) throw new ApiError("NOT_FOUND", "Revision not found", "प्रति नहीं मिली");
    need(actor, { ...article, workingRevision: { ...source, state: "DRAFT" } }, "draft.edit");
    await writeDraft(tx, actor, article, contentOf(source), true);
    return { diff: { fromRevision: source.id } };
  });
}

export function submit(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionInput.parse(body ?? {});
  return storyCommand("article.submit", session, id, input, ctx, (actor, article, replay) => {
    const resource = storyResource(article);
    if (!can(actor, "approval.request", resource).allowed) {
      assertCan(actor, "draft.submit", replay ? { ...resource, state: "DRAFT" } : resource);
    }
  }, async (tx, article) => {
    let revision = working(article);
    if (revision.state === "CHANGES_REQUESTED") revision = await moveRevision(tx, revision, "DRAFT");
    await moveRevision(tx, revision, "IN_REVIEW", { contentHash: contentHash(revision), reviewReason: null });
  });
}

function review(state: "CHANGES_REQUESTED" | "REJECTED", name: string) {
  return (session: SessionInfo, id: number, body: unknown, ctx: CommandContext) => {
    const input = schemas.reasonInput.parse(body);
    return storyCommand(name, session, id, input, ctx, "approval.grant", async (tx, article) => {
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

export function approve(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionInput.parse(body ?? {});
  return storyCommand("article.approve", session, id, input, ctx, "approval.grant", async (tx, article, actor) => {
    await approveRevision(tx, actor, article, working(article));
  });
}

export function schedule(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.scheduleInput.parse(body);
  return storyCommand("article.schedule", session, id, input, ctx, (actor, article) => {
    need(actor, article, "publication.schedule", ...(article.publication === "LIVE" ? (["publication.correct"] as const) : []));
  }, async (tx, article, actor) => {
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

export function unschedule(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionInput.parse(body ?? {});
  return storyCommand("article.unschedule", session, id, input, ctx, "publication.schedule", async (tx, article) => {
    const revision = working(article);
    if (revision.state !== "SCHEDULED") {
      throw new ApiError("ILLEGAL_TRANSITION", undefined, undefined, { from: revision.state });
    }
    await cancelSchedule(tx, revision);
    await moveRevision(tx, revision, "APPROVED", { scheduledFor: null, scheduledById: null });
  });
}

export function release(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  if (body && typeof body === "object" && "restore" in body) {
    const input = schemas.republishInput.parse(body);
    return storyCommand("article.republish", session, id, input, ctx, "publication.publish", async (tx, article) => {
      if (article.publication !== "WITHDRAWN") throw new ApiError("ILLEGAL_TRANSITION");
      assertTransition(ARTICLE_TRANSITIONS, article.publication, "LIVE");
      const revision = article.liveRevisionId && await tx.articleRevision.findFirst({
        where: { id: article.liveRevisionId, articleId: id, state: "RELEASED" },
      });
      if (!revision || !revision.approvedAt || contentHash(revision) !== revision.contentHash) {
        throw new ApiError("BLOCKED", undefined, "इस खबर को फिर से मंज़ूर करें");
      }
      await assertNoBlockers(tx, id, revision);
      await mirror(tx, id, revision);
      await tx.article.update({ where: { id }, data: { publication: "LIVE", isPublished: true, releasedAt: clock.now(),
        withdrawnAt: null, withdrawReason: null } });
      await appendChanges(tx, { kind: "STORY", objectId: id, action: "PUBLISH" });
      return { diff: { publication: { from: "WITHDRAWN", to: "LIVE" }, revisionId: revision.id } };
    });
  }
  const input = schemas.releaseInput.parse(body);
  return storyCommand("article.release", session, id, input, ctx, (actor, article, replay) => {
    need(actor, article, ...(replay && !input.correctionNote ? ["publication.publish" as const] : releasePermissions(article)));
  }, async (tx, article, actor) => {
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
export function publishNow(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.publishNowInput.parse(body ?? {});
  return storyCommand("article.release", session, id, input, ctx, (actor, article, replay) => {
    need(actor, article, "approval.grant", ...(replay && !input.correctionNote ? ["publication.publish" as const] : releasePermissions(article)));
  }, async (tx, article, actor) => {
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

export function withdraw(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.reasonInput.parse(body);
  return storyCommand("article.withdraw", session, id, input, ctx, "publication.withdraw", async (tx, article) => {
    assertTransition(ARTICLE_TRANSITIONS, article.publication, "WITHDRAWN");
    const revision = article.workingRevision;
    // A correction waiting on the clock must not bring the story back.
    if (revision?.state === "SCHEDULED") {
      await cancelSchedule(tx, revision);
      await moveRevision(tx, revision, "APPROVED", { scheduledFor: null, scheduledById: null });
    }
    const now = clock.now();
    const impact = await takedownImpact(tx, article);
    const blockedIssues = await blockStoryPrint(tx, article, now);
    await tx.article.update({
      where: { id },
      data: { publication: "WITHDRAWN", isPublished: false, withdrawnAt: now, withdrawReason: input.reason },
    });
    await appendChanges(tx, { kind: "STORY", objectId: id, action: "WITHDRAW" },
      ...blockedIssues.sort((a, b) => a.id - b.id).map(({ id }) =>
        ({ kind: "ISSUE", objectId: id, action: "RIGHTS_REVOKED" } as const)));
    return { reason: input.reason, diff: { from: "LIVE", to: "WITHDRAWN", ...impact } };
  });
}

export function setPlacement(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const { expectedVersion, ...changes } = schemas.placementInput.parse(body);
  return storyCommand("article.update", session, id, { expectedVersion, ...changes }, ctx, async (actor, article, _replay, tx) => {
    const fields = Object.keys(changes);
    const needed: Permission[] = [];
    if (fields.some((f) => f === "isHighlighted" || f === "score")) needed.push("publication.publish");
    if (fields.some((f) => f !== "isHighlighted" && f !== "score") || !fields.length) needed.push("draft.edit");
    if (article.publication === "LIVE" && needed.includes("draft.edit")) needed.push("publication.correct");
    need(actor, article, ...needed);
    if (changes.standalone || changes.editionId !== undefined) {
      if (!changes.standalone && changes.editionId !== article.editionId) await assertIssue(tx, actor, changes.editionId);
      need(actor, { ...article, editionId: changes.standalone ? null : changes.editionId ?? null }, ...needed);
    }
  }, async (tx, article) => {
    const fields = Object.keys(changes);
    await tx.article.update({
      where: { id },
      data: changes.standalone ? { ...changes, editionId: null, pdfPageNumber: null } : changes,
    });
    if (fields.length && article.isPublished) await appendChanges(tx, { kind: "STORY", objectId: id, action: "UPDATE" });
    return { diff: { fields } };
  });
}

export function setPages(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.pagesInput.parse(body);
  return storyCommand("article.pages", session, id, input, ctx, async (actor, article, _replay, tx) => {
    need(actor, article, "article.classify", ...(article.publication === "LIVE" ? (["publication.correct"] as const) : []));
    const ids = [...new Set(input.links.map(({ editionFileId }) => editionFileId))];
    const files = await tx.editionFile.count({ where: { id: { in: ids },
      OR: [{ edition: editionAccessWhere(actor) }, ...ids.map((fileId) => ({
        id: fileId, publicBlockedAt: null, edition: { publication: "LIVE" as const, liveFileId: fileId },
      }))],
    } });
    if (files !== ids.length) throw fileNotFound();
  }, async (tx, article) => {
    const archived = await tx.articlePageLink.findMany({ where: { articleId: id, editionFile: { state: "REPLACED" } },
      select: { editionFileId: true, pageNumber: true } });
    const links = input.links.filter((link) => !archived.some((old) => old.editionFileId === link.editionFileId && old.pageNumber === link.pageNumber));
    for (const link of links) {
      const found = await tx.editionPage.count({
        where: { fileId: link.editionFileId, pageNumber: link.pageNumber, file: { state: "READY" } },
      });
      if (!found) {
        throw new ApiError("VALIDATION", `Page ${link.pageNumber} is not available in that file`, "उस फ़ाइल में यह पन्ना नहीं है");
      }
    }
    await tx.articlePageLink.deleteMany({ where: { articleId: id, editionFile: { state: { not: "REPLACED" } } } });
    await tx.articlePageLink.createMany({
      data: links.map((l) => ({ ...l, articleId: id, regions: l.regions ?? [] })),
      skipDuplicates: true,
    });
    if (article.isPublished) await appendChanges(tx, { kind: "STORY", objectId: id, action: "UPDATE" });
    return { diff: { links: links.length } };
  });
}

function neverReleased(article: Locked) {
  if (article.publication !== "UNRELEASED" || article.liveRevisionId || article.releasedAt || article.isPublished) {
    throw new ApiError("BLOCKED", "Released stories cannot go in the bin", "प्रकाशित खबर कूड़ेदान में नहीं जा सकती");
  }
}

export function deleteStory(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionInput.parse(body ?? {});
  return storyCommand("article.delete", session, id, input, ctx, "draft.edit", async (tx, article) => {
    neverReleased(article);
    const rev = article.workingRevision;
    if (rev?.state === "SCHEDULED") {
      await cancelSchedule(tx, rev);
      await moveRevision(tx, rev, "APPROVED", { scheduledFor: null, scheduledById: null });
    }
    await tx.article.update({ where: { id }, data: { deletedAt: clock.now() } });
  });
}

export function restoreStory(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionRequired.parse(body);
  return storyCommand("article.restore", session, id, input, ctx, "draft.edit", async (tx, article) => {
    await tx.article.update({ where: { id }, data: { deletedAt: null } });
  }, true);
}

export function purgeStory(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.purgeInput.parse(body);
  return runCommand({
    name: "article.purge", actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: async (tx) => {
      const actor = await authorizeStaff(tx, session);
      const article = await lockArticle(tx, id);
      if (!storyViewDecision(actor, article).allowed) throw storyNotFound();
      need(actor, article, "article.purge");
      assertRecentAuth(await reloadSession(tx, session));
      return article;
    },
  }, async (tx, article) => {
    neverReleased(article);
    assertVersion(article.version, input.expectedVersion);
    if (input.confirmation !== article.slug) throw new ApiError("VALIDATION", "Type the story slug", "खबर का लिंक नाम ठीक वैसे ही लिखें");
    if (!article.deletedAt) throw new ApiError("BLOCKED", "Move the story to the bin first", "पहले खबर कूड़ेदान में भेजें");
    const references = await removalReferences(tx, id);
    if (Object.values(references).some(Boolean)) {
      throw new ApiError("BLOCKED", "Other records still refer to this story", "छपे हिस्से, पाठक संदेश या कार्यक्रम इस खबर से जुड़े हैं", references);
    }
    if (purgeAfter(article.deletedAt)! > clock.now()) {
      throw new ApiError("BLOCKED", "The bin retention period has not passed", "खबर कूड़ेदान में 30 दिन रहने के बाद मिटाई जा सकती है");
    }
    if (await tx.articleRevision.count({ where: { articleId: id, releasedAt: { not: null } } })) {
      throw new ApiError("BLOCKED", "The story has a released revision", "इस खबर की एक प्रति प्रकाशित हो चुकी है");
    }
    await tx.article.delete({ where: { id } });
    return { result: { ok: true }, audit: audit("article.purge", id) };
  });
}

export function duplicateStory(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.versionRequired.parse(body);
  return runCommand({
    name: "article.duplicate", actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: async (tx) => {
      const actor = await authorizeStaff(tx, session);
      const article = await lockArticle(tx, id);
      if (article.deletedAt || !storyViewDecision(actor, article).allowed) throw storyNotFound();
      need(actor, article, "draft.edit");
      return { actor, article };
    },
  }, async (tx, { actor, article }) => {
    assertVersion(article.version, input.expectedVersion);
    const copy = await newArticle(tx, actor, contentOf(working(article)), {
      editionId: article.editionId, pdfPageNumber: article.pdfPageNumber, standalone: article.standalone,
    });
    const pages = await tx.articlePageLink.findMany({ where: { articleId: id } });
    await tx.articlePageLink.createMany({ data: pages.map(({ editionFileId, pageNumber, regions, verified }) => ({
      articleId: copy.id, editionFileId, pageNumber, regions: regions ?? [], verified,
    })) });
    return { result: await summary(tx, copy.id), audit: audit("article.duplicate", copy.id, { diff: { sourceId: id } }) };
  });
}

export function changeSlug(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.slugInput.parse(body);
  return storyCommand("article.slug", session, id, input, ctx, "publication.correct", async (tx, article) => {
    if (article.slug === input.slug) return;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('article.slug'))`;
    if (await tx.article.count({ where: { slug: input.slug } }) || await tx.storySlug.count({ where: { slug: input.slug } })) {
      throw new ApiError("CONFLICT", "That slug is already in use", "यह लिंक नाम पहले से इस्तेमाल हो रहा है");
    }
    await tx.storySlug.create({ data: { slug: article.slug, articleId: id } });
    await tx.article.update({ where: { id }, data: { slug: input.slug } });
    if (article.isPublished) await appendChanges(tx, { kind: "STORY", objectId: id, action: "UPDATE" });
  });
}

export function addTags(session: SessionInfo, id: number, body: {
  expectedVersion: number; regionIds?: number[]; communityIds?: number[]; categoryIds?: number[];
}, ctx: CommandContext) {
  return storyCommand("article.tags", session, id, body, ctx, (actor, article) => {
    need(actor, article, "article.classify", "draft.edit");
  }, async (tx, article, actor) => {
    const revision = working(article);
    await applyDraft(tx, actor, article, {
      regionIds: [...revision.regionIds, ...(body.regionIds ?? [])],
      communityIds: [...revision.communityIds, ...(body.communityIds ?? [])],
      categoryIds: [...revision.categoryIds, ...(body.categoryIds ?? [])],
    });
    return { diff: { fields: ["regionIds", "communityIds", "categoryIds"] } };
  });
}
