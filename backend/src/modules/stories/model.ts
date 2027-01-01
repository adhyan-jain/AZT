import { appendChanges } from "@/modules/distribution/journal";
import sanitizeHtml from "sanitize-html";
import type { Article, ArticleRevision, Prisma, StoryAssignmentRole } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { clock } from "@/lib/clock";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { REVISION_TRANSITIONS } from "@/lib/machines/story";
import { assertTransition } from "@/lib/machines/transition";
import { cancel } from "@/jobs/queue";
import { countMetric } from "@/modules/analytics/commands";
import { storyProofBlockers } from "@/modules/extraction/proof";
import { settings } from "@/modules/operations/settings";
import { blockedMedia, mediaNames } from "@/modules/media/queries";
import { can, Resource, UserActor } from "@/policy";

export const storyNotFound = () => new ApiError("NOT_FOUND", "Article not found", "लेख नहीं मिला");

// The reader columns also carry legacy releases with no revision pointer.
/** A public story address is its number; the older headline slug still works. */
export const storyKey = (key: string) => /^\d{1,9}$/.test(key) ? { id: Number(key) } : { slug: key };

export const publicStoryWhere = {
  isPublished: true, publication: { not: "WITHDRAWN" }, deletedAt: null,
} satisfies Prisma.ArticleWhereInput;

export const activeStoryAssignments = {
  where: { endedAt: null },
  include: { user: { select: { id: true, name: true, status: true } } },
} satisfies Prisma.StoryAssignmentFindManyArgs;

export const storyScopeInclude = { workingRevision: true, assignments: activeStoryAssignments } satisfies Prisma.ArticleInclude;

export type StoryScope = Pick<Article, "createdById" | "editionId"> & {
  workingRevision: Pick<ArticleRevision, "state" | "regionIds" | "communityIds" | "categoryIds"> | null;
  assignments: { userId: number; role: StoryAssignmentRole; user: { status: string } }[];
};

export function storyResource(article: StoryScope): Resource {
  const revision = article.workingRevision;
  const ownDraft = revision?.state === "DRAFT" || revision?.state === "CHANGES_REQUESTED";
  const assignments = article.assignments.filter((a) => a.user.status === "ACTIVE");
  return {
    ownerId: article.createdById ?? undefined,
    assigneeIds: [...assignments.map((a) => a.userId), ...(ownDraft && article.createdById ? [article.createdById] : [])],
    authorIds: assignments.filter((a) => a.role === "AUTHOR").map((a) => a.userId),
    editionId: article.editionId ?? undefined,
    channelId: "web",
    state: revision?.state,
    regionIds: revision?.regionIds,
    communityIds: revision?.communityIds,
    categoryIds: revision?.categoryIds,
  };
}

export const storyViewDecision = (actor: UserActor, article: StoryScope) =>
  can(actor, "revision.view", storyResource(article));

export const CONTENT_KEYS = [
  "title",
  "excerpt",
  "content",
  "author",
  "featuredImage",
  "imageAlt",
  "imageCredit",
  "imageCaption",
  "regionIds",
  "communityIds",
  "categoryIds",
  "tagIds",
  "subjectIds",
] as const;

export type Content = Pick<ArticleRevision, (typeof CONTENT_KEYS)[number]>;

export function contentOf(source: Partial<Content>): Content {
  return {
    title: source.title ?? "",
    excerpt: source.excerpt ?? null,
    content: source.content ?? null,
    author: source.author ?? null,
    featuredImage: source.featuredImage ?? null,
    imageAlt: source.imageAlt ?? null,
    imageCredit: source.imageCredit ?? null,
    imageCaption: source.imageCaption ?? null,
    regionIds: [...new Set(source.regionIds ?? [])].sort((a, b) => a - b),
    communityIds: [...new Set(source.communityIds ?? [])].sort((a, b) => a - b),
    categoryIds: [...new Set(source.categoryIds ?? [])].sort((a, b) => a - b),
    tagIds: [...new Set(source.tagIds ?? [])].sort((a, b) => a - b),
    subjectIds: [...new Set(source.subjectIds ?? [])].sort((a, b) => a - b),
  };
}

export function contentHash(source: Content) {
  const content = contentOf(source);
  // Preserve approvals made before captions and tags were added.
  const keys = CONTENT_KEYS.filter((key) =>
    (key !== "imageCaption" || content.imageCaption !== null) &&
    (key !== "tagIds" || content.tagIds.length > 0) &&
    (key !== "subjectIds" || content.subjectIds.length > 0),
  );
  return sha256(JSON.stringify(keys.map((key) => content[key])));
}

// Same allowlist as frontend/src/lib/sanitize.ts.
export function sanitiseBody(body: string | null) {
  // Text typed without tags is stored as typed; the reader escapes it.
  if (!body || !/<\/?[a-z!][^>]*>/i.test(body)) return body;
  return sanitizeHtml(body, {
    allowedTags: ["p", "br", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "a", "img", "figure", "figcaption", "strong", "b", "em", "i"],
    allowedAttributes: { a: ["href", "title", "rel"], img: ["src", "alt", "width", "height", "loading"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    transformTags: { h1: "h2", a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer nofollow" }) },
  });
}

export const plainText = (body: string | null) =>
  sanitizeHtml((body ?? "").replace(/<\/(p|h\d|li|blockquote|figcaption)>|<br\s*\/?>/gi, "$& "), {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFC");

export async function lockArticle(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT id FROM "Article" WHERE id = ${id} FOR UPDATE`;
  const article = await tx.article.findUnique({ where: { id }, include: storyScopeInclude });
  if (!article) throw storyNotFound();
  return article;
}

export type Locked = Awaited<ReturnType<typeof lockArticle>>;

const BIN_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export const purgeAfter = (deletedAt: Date | null) =>
  deletedAt ? new Date(deletedAt.getTime() + BIN_RETENTION_MS) : null;

export async function removalReferences(db: Tx, articleId: number) {
  const [candidates, submissions, events] = await Promise.all([
    db.candidate.count({ where: { articleId } }),
    db.submission.count({ where: { OR: [{ articleId }, { convertedArticleId: articleId }] } }),
    db.event.count({ where: { storyId: articleId } }),
  ]);
  return { candidates, submissions, events };
}

const blocker = (code: string, message: string, messageHi: string) => ({ code, message, messageHi });

export function missingAlt(revision: Pick<Content, "featuredImage" | "imageAlt" | "content">) {
  const images = (revision.content ?? "").match(/<img\s[^>]*>/gi) ?? [];
  return Boolean(revision.featuredImage && !revision.imageAlt?.trim())
    || images.some((tag) => !/\salt\s*=\s*("[^"]*\S[^"]*"|'[^']*\S[^']*')/i.test(tag));
}

/** What stops a revision from being approved or released. */
export async function blockers(db: Tx, articleId: number, revision: Content & { id?: number }) {
  const found: (ReturnType<typeof blocker> & { count?: number })[] = [];
  if (!revision.title.trim()) found.push(blocker("NO_TITLE", "Add a headline", "शीर्षक लिखें"));
  const body = revision.content ?? "";
  if (!plainText(body) && !/<img\s/i.test(body)) {
    found.push(blocker("NO_BODY", "Write the story", "खबर का पाठ लिखें"));
  }
  if (missingAlt(revision)) {
    found.push(blocker("MISSING_ALT", "Describe every picture (alt text)", "हर तस्वीर का विवरण लिखें"));
  }
  const names = [...new Set(mediaNames(`${revision.featuredImage ?? ""} ${body}`))];
  if (names.length && (await blockedMedia(db, names)).size) {
    found.push(blocker("MEDIA_RIGHTS", "A linked file cannot be published", "जुड़ी फ़ाइल के इस्तेमाल की अनुमति जाँचें"));
  }
  const citations = await db.articlePageLink.findMany({ where: { articleId }, select: {
    verified: true, editionFile: { select: { state: true, editionId: true } },
  } });
  const covered = new Set(citations.filter((link) => link.verified && link.editionFile.state === "READY").map((link) => link.editionFile.editionId));
  if (citations.some(({ verified, editionFile }) => !verified && (editionFile.state !== "REPLACED" || !covered.has(editionFile.editionId)))) {
    found.push(blocker("UNVERIFIED_PAGE_LINK", "Check the printed page links again", "छपे पन्नों के जोड़ दोबारा जाँचें"));
  }
  found.push(...await storyProofBlockers(db, articleId));
  const suggestions = await db.revisionAnnotation.count({
    where: { revision: { articleId }, kind: "SUGGESTION", state: "OPEN", blocking: true },
  });
  if (suggestions) found.push({
    ...blocker("OPEN_SUGGESTIONS", `${suggestions} blocking suggestions are open`, `${suggestions} सुझावों पर फैसला बाकी है`),
    count: suggestions,
  });
  return found;
}

export async function assertNoBlockers(db: Tx, articleId: number, revision: Content & { id?: number }) {
  const found = await blockers(db, articleId, revision);
  if (found.length) throw new ApiError("BLOCKED", undefined, undefined, found);
}

/** Copies a revision's text and tags into the columns readers and lists see. */
export async function mirror(tx: Tx, articleId: number, revision: Content) {
  const { regionIds, communityIds, categoryIds, tagIds, subjectIds, ...fields } = contentOf(revision);
  const subjects = await tx.subject.findMany({ where: { OR: [
    { id: { in: subjectIds } },
    { kind: "PLACE", legacyId: { in: regionIds } },
    { kind: "TOPIC", legacyId: { in: categoryIds } },
    { kind: "COMMUNITY", legacyId: { in: communityIds } },
  ] }, select: { id: true } });
  await tx.article.update({ where: { id: articleId }, data: {
    ...fields, searchText: plainText(fields.content), tags: { set: tagIds.map((id) => ({ id })) }, subjects: { set: subjects },
  } });

  // A tag may have been deleted since the revision was written.
  const [regions, communities, categories] = await Promise.all([
    tx.region.findMany({ where: { id: { in: regionIds } }, select: { id: true } }),
    tx.community.findMany({ where: { id: { in: communityIds } }, select: { id: true } }),
    tx.category.findMany({ where: { id: { in: categoryIds } }, select: { id: true } }),
  ]);
  await tx.articleRegion.deleteMany({ where: { articleId } });
  await tx.articleCommunity.deleteMany({ where: { articleId } });
  await tx.articleCategory.deleteMany({ where: { articleId } });
  await tx.articleRegion.createMany({ data: regions.map((r) => ({ articleId, regionId: r.id })) });
  await tx.articleCommunity.createMany({ data: communities.map((c) => ({ articleId, communityId: c.id })) });
  await tx.articleCategory.createMany({ data: categories.map((c) => ({ articleId, categoryId: c.id })) });
}

export const scheduleKey = (revisionId: number, publishAt: Date) =>
  `article.release:${revisionId}:${publishAt.toISOString()}`;

export async function cancelSchedule(tx: Tx, revision: ArticleRevision) {
  if (revision.scheduledFor) await cancel(tx, scheduleKey(revision.id, revision.scheduledFor));
}

export async function moveRevision(
  tx: Tx,
  revision: ArticleRevision,
  state: ArticleRevision["state"],
  data: Partial<ArticleRevision> = {},
) {
  assertTransition(REVISION_TRANSITIONS, revision.state, state);
  return tx.articleRevision.update({
    where: { id: revision.id },
    data: { ...(data as object), state },
  });
}

/** Makes an approved or scheduled revision the public copy. Callers check permission. */
export async function publish(
  tx: Tx,
  article: Article,
  revision: ArticleRevision,
  releasedById: number | null,
  correctionNote: string | undefined | null,
) {
  const now = clock.now();
  await moveRevision(tx, revision, "RELEASED", {
    releasedAt: now,
    releasedById,
    correctionNote: correctionNote ?? null,
  });
  if (article.publication === "LIVE" && !correctionNote) {
    throw new ApiError("VALIDATION", "Say what was corrected", "बताएँ कि क्या सुधारा गया");
  }
  if (article.liveRevisionId && article.liveRevisionId !== revision.id) {
    await tx.articleRevision.updateMany({
      where: { id: article.liveRevisionId, state: "RELEASED" },
      data: { state: "SUPERSEDED" },
    });
  }
  if (article.publication === "LIVE" && (await settings(tx)).publicAnalytics) {
    await countMetric(tx, "correction", "story", String(article.id));
  }
  await mirror(tx, article.id, revision);
  await tx.article.update({
    where: { id: article.id },
    data: {
      publication: "LIVE",
      isPublished: true,
      liveRevisionId: revision.id,
      releasedAt: now,
      correctionNote: correctionNote ?? null,
      withdrawnAt: null,
      withdrawReason: null,
    },
  });
  await appendChanges(tx, { kind: "STORY", objectId: article.id, action: article.publication === "LIVE" ? "UPDATE" : "PUBLISH" });
}
