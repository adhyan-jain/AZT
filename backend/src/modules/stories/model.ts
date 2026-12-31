import sanitizeHtml from "sanitize-html";
import type { Article, ArticleRevision } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { clock } from "@/lib/clock";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { REVISION_TRANSITIONS } from "@/lib/machines/story";
import { assertTransition } from "@/lib/machines/transition";
import { cancel } from "@/jobs/queue";
import { can, Resource, UserActor } from "@/policy";

export const storyNotFound = () => new ApiError("NOT_FOUND", "Article not found", "लेख नहीं मिला");

// There is no assignment model yet: whoever created a story is its assignee.
export const storyResource = (article: Pick<Article, "createdById" | "editionId">, state?: string): Resource => ({
  ownerId: article.createdById ?? undefined,
  assigneeIds: article.createdById ? [article.createdById] : [],
  editionId: article.editionId ?? undefined,
  state,
});

/** Who may open a story in the newsroom: its creator, or `revision.view` on it. Callers check MFA. */
export const storyViewDecision = (
  actor: UserActor,
  article: Pick<Article, "createdById" | "editionId"> & { workingRevision: { state: string } | null },
) =>
  article.createdById === actor.id
    ? { allowed: true, reason: "", reasonHi: "" }
    : can(actor, "revision.view", storyResource(article, article.workingRevision?.state));

export const CONTENT_KEYS = [
  "title",
  "excerpt",
  "content",
  "author",
  "featuredImage",
  "imageAlt",
  "imageCredit",
  "regionIds",
  "communityIds",
  "categoryIds",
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
    regionIds: [...new Set(source.regionIds ?? [])].sort((a, b) => a - b),
    communityIds: [...new Set(source.communityIds ?? [])].sort((a, b) => a - b),
    categoryIds: [...new Set(source.categoryIds ?? [])].sort((a, b) => a - b),
  };
}

export const contentHash = (source: Content) => sha256(JSON.stringify(CONTENT_KEYS.map((k) => contentOf(source)[k])));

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
  const article = await tx.article.findUnique({ where: { id }, include: { workingRevision: true } });
  if (!article) throw storyNotFound();
  return article;
}

export type Locked = Awaited<ReturnType<typeof lockArticle>>;

const blocker = (code: string, message: string, messageHi: string) => ({ code, message, messageHi });

/** What stops a revision from being approved or released. */
export async function blockers(db: Tx, articleId: number, revision: Content) {
  const found = [];
  if (!revision.title.trim()) found.push(blocker("NO_TITLE", "Add a headline", "शीर्षक लिखें"));
  const body = revision.content ?? "";
  if (!plainText(body) && !/<img\s/i.test(body)) {
    found.push(blocker("NO_BODY", "Write the story", "खबर का पाठ लिखें"));
  }
  const images = body.match(/<img\s[^>]*>/gi) ?? [];
  if (
    (revision.featuredImage && !revision.imageAlt?.trim()) ||
    images.some((tag) => !/\salt\s*=\s*("[^"]*\S[^"]*"|'[^']*\S[^']*')/i.test(tag))
  ) {
    found.push(blocker("MISSING_ALT", "Describe every picture (alt text)", "हर तस्वीर का विवरण लिखें"));
  }
  if (await db.articlePageLink.count({ where: { articleId, verified: false } })) {
    found.push(blocker("UNVERIFIED_PAGE_LINK", "Check the printed page links again", "छपे पन्नों के जोड़ दोबारा जाँचें"));
  }
  return found;
}

export async function assertNoBlockers(db: Tx, articleId: number, revision: Content) {
  const found = await blockers(db, articleId, revision);
  if (found.length) throw new ApiError("BLOCKED", undefined, undefined, found);
}

/** Copies a revision's text and tags into the columns readers and lists see. */
export async function mirror(tx: Tx, articleId: number, revision: Content) {
  const { regionIds, communityIds, categoryIds, ...fields } = contentOf(revision);
  await tx.article.update({ where: { id: articleId }, data: { ...fields, searchText: plainText(fields.content) } });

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
}
