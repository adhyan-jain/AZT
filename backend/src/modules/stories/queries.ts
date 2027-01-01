import { takedownImpact } from "./takedown";
import { currentSubject, subjectPath } from "@/modules/taxonomy/subjects.queries";
import { filterMedia, publicPicture } from "@/modules/media/queries";
import { z } from "zod";
import type { Request } from "express";
import type { ArticleRevision, Prisma } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { clock } from "@/lib/clock";
import { publicIssue } from "@/modules/issues/queries";
import { can, Permission, UserActor } from "@/policy";
import { blockers, publicStoryWhere, purgeAfter, removalReferences, storyKey, storyNotFound, storyResource, storyScopeInclude } from "./model";
import { editionAccessWhere, storyAccessWhere, storyAssignmentWhere } from "./access";
import { queueQuery } from "./schemas";

const DEFAULT_LIMIT = 12;

const include = {
  edition: { include: { files: { where: { publicBlockedAt: { not: null } }, select: { id: true } } } },
  revisions: { where: { releasedAt: { not: null } }, select: { releasedAt: true }, orderBy: { releasedAt: "asc" }, take: 1 },
  tags: true,
  regions: { include: { region: true } },
  communities: { include: { community: true } },
  categories: { include: { category: true } },
  pageLinks: {
    orderBy: { pageNumber: "asc" },
    include: { editionFile: { include: { edition: true } } },
  },
} satisfies Prisma.ArticleInclude;

/** Drops the editorial columns, which never leave through a public route. */
export function withoutInternals<T extends Record<string, any>>(article: T) {
  const {
    searchText,
    liveRevisionId,
    workingRevisionId,
    createdById,
    withdrawnAt,
    withdrawReason,
    version,
    deletedAt,
    ...rest
  } = article;
  return rest;
}

function serialize(article: Prisma.ArticleGetPayload<{ include: typeof include }>, staff: boolean) {
  const { edition, regions, communities, categories, pageLinks, revisions, ...rest } = article;
  const issue = edition?.publication === "LIVE" ? edition : null;
  return {
    ...withoutInternals(rest),
    firstPublishedAt: revisions[0]?.releasedAt ?? article.releasedAt,
    // Readers learn nothing about an issue that is not live.
    edition: issue ? publicIssue(issue, 0, issue.files.some(({ id }) => id === issue.liveFileId)) : null,
    ...(issue || staff ? {} : { editionId: null, pdfPageNumber: null }),
    regions: regions.map((r) => r.region),
    communities: communities.map((c) => c.community),
    categories: categories.map((c) => c.category),
    pages: pageLinks
      .filter(({ verified, editionFile: f }) => verified && !f.publicBlockedAt && f.edition.publication === "LIVE" && f.edition.liveFileId === f.id)
      .map(({ pageNumber, regions, editionFile }) => ({
        editionSlug: editionFile.edition.slug,
        editionTitle: editionFile.edition.title,
        pageNumber,
        regions,
      })),
  };
}

const MAX_LIMIT = 100;
const count = z.coerce.number().int().min(0).optional();
const pagingQuery = z.object({ order: z.literal("published").optional(), recent: z.literal("true").optional(), page: count, limit: count, skip: count, take: count, ids: z.string().max(3000).regex(/^\d+(,\d+)*$/).optional(), collection: z.string().max(180).optional() });

export async function listArticles(req: Request) {
  const staff = req.query.includeUnpublished === "true" ? req.auth?.actor : undefined;
  const access = staff
    ? { deletedAt: null, OR: [publicStoryWhere, storyAccessWhere(staff)] }
    : publicStoryWhere;
  const asked = pagingQuery.parse(req.query);
  const ids = asked.ids?.split(",").slice(0, 200).map((value) => z.coerce.number().int().min(1).max(2147483647).parse(value));
  const collection: Prisma.CollectionWhereInput | undefined = asked.collection
    ? { slug: asked.collection, hidden: false, type: { not: "GALLERY" } }
    : undefined;
  const now = clock.now();
  const since = new Date(now.getTime() - 48 * 60 * 60 * 1000);
  const firstReleased: Prisma.ArticleWhereInput = { OR: [
    { revisions: { some: { releasedAt: { gte: since, lte: now } }, none: { releasedAt: { lt: since } } } },
    { releasedAt: { gte: since, lte: now }, revisions: { none: { releasedAt: { not: null } } } },
  ] };
  const where: Prisma.ArticleWhereInput = {
    AND: asked.recent ? [access, firstReleased] : [access],
    ...(asked.order ? { releasedAt: { not: null } } : {}),
    ...(ids ? { id: { in: ids } } : {}),
    ...(collection ? { OR: [
      { categories: { some: { category: { collections: { some: collection } } } } },
      { communities: { some: { community: { collections: { some: collection } } } } },
      { regions: { some: { region: { collections: { some: collection } } } } },
      { tags: { some: { collections: { some: collection } } } },
    ] } : {}),
  };
  const page = asked.page || 1;
  const limit = Math.min(asked.limit || DEFAULT_LIMIT, MAX_LIMIT);
  const skip = asked.skip ?? (page - 1) * limit;
  const take = Math.min(asked.take ?? limit, MAX_LIMIT);

  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      include,
      orderBy: asked.order ? [{ releasedAt: "desc" }, { id: "desc" }]
        : [{ isHighlighted: "desc" }, { score: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      skip,
      take,
    }),
    prisma.article.count({ where }),
  ]);
  const articles = await filterMedia(rows.map((row) => serialize(row, false)), (row) => row.isPublished);
  return { data: articles, articles, total, page, limit: take };
}

/** Says a story was taken down, without its title or text. */
class Gone extends ApiError {
  override readonly status = 410;
  constructor() {
    super("NOT_FOUND", "This story has been withdrawn", "यह खबर हटा ली गई है");
  }
}

export async function getArticle(req: Request) {
  const slug = req.params.slug as string;
  const article = await prisma.article.findUnique({ where: storyKey(slug), include });
  if (!article) {
    const alias = await prisma.storySlug.findUnique({
      where: { slug },
      select: { article: { select: { slug: true, isPublished: true, publication: true, deletedAt: true } } },
    });
    if (alias && !alias.article.deletedAt && (alias.article.isPublished || alias.article.publication === "WITHDRAWN")) {
      return { redirect: alias.article.slug };
    }
    throw storyNotFound();
  }
  if (article.deletedAt) throw storyNotFound();
  if (article.publication === "WITHDRAWN") throw new Gone();
  const actor = req.auth?.actor;
  const staff = !article.isPublished && !!actor && !!await prisma.article.count({
    where: { id: article.id, AND: [storyAccessWhere(actor)] },
  });
  if (!article.isPublished && !staff) throw storyNotFound();
  const subjects = staff ? [] : await prisma.subject.findMany({
    where: { ...currentSubject, OR: [
      { articles: { some: { id: article.id, ...publicStoryWhere } } },
      { mergedFrom: { some: { articles: { some: { id: article.id, ...publicStoryWhere } } } } },
    ] },
    select: { name: true, kind: true, slug: true }, orderBy: [{ order: "asc" }, { name: "asc" }],
  });
  const view = { ...serialize(article, staff), subjects: subjects.map(({ name, kind, slug }) => ({ name, path: subjectPath(kind, slug) })) };
  if (staff) return { data: view };
  const [filtered] = await filterMedia([view]);
  const shareImage = await publicPicture(filtered.featuredImage);
  return { data: { ...filtered, shareImage } };
}

const STAFF_ACTIONS: Permission[] = [
  "draft.edit", "draft.submit", "approval.request", "approval.grant", "article.classify", "article.assign",
  "revision.annotate", "suggestion.resolve", "article.purge",
  "publication.schedule", "publication.publish", "publication.correct", "publication.withdraw",
];

const dateRange = (from?: string, to?: string) => ({ gte: from ? new Date(from) : undefined, lt: to ? new Date(to) : undefined });

export async function queue(actor: UserActor, query: unknown) {
  const filters = queueQuery.parse(query);
  const { state, editionId, q, mine, cursor, page = 1, sort = "updated", bin, assignee, regionId, communityId, categoryId } = filters;
  const search = q?.normalize("NFC");
  const contains = { contains: search, mode: "insensitive" as const };
  const scope: Prisma.ArticleWhereInput = {
    AND: [
      storyAccessWhere(actor),
      ...(bin === "true" ? [storyAccessWhere(actor, ["draft.edit", "article.purge"])] : []),
      ...(mine === "true" ? [{ OR: [storyAssignmentWhere(actor.id), { createdById: actor.id }] }] : []),
      ...(assignee ? [{ OR: [{ assignments: { some: { userId: assignee, endedAt: null } } },
        { createdById: assignee, workingRevision: { is: { state: { in: ["DRAFT", "CHANGES_REQUESTED"] as ("DRAFT" | "CHANGES_REQUESTED")[] } } } }] }] : []),
    ],
    deletedAt: bin === "true" ? { not: null } : null,
    editionId,
    createdAt: dateRange(filters.createdFrom, filters.createdTo),
    updatedAt: dateRange(filters.updatedFrom, filters.updatedTo),
    workingRevision: { is: {
      ...(search ? { OR: [{ title: contains }, { author: contains }, { content: contains }, { excerpt: contains }] } : {}),
      regionIds: regionId ? { has: regionId } : undefined,
      communityIds: communityId ? { has: communityId } : undefined,
      categoryIds: categoryId ? { has: categoryId } : undefined,
    } },
  };
  const where: Prisma.ArticleWhereInput = {
    AND: [scope, { workingRevision: { is: { state, id: { gt: 0 } } } }],
  };
  const order: Record<typeof sort, Prisma.ArticleOrderByWithRelationInput> = {
    updated: { updatedAt: "desc" }, created: { createdAt: "desc" }, oldest: { createdAt: "asc" },
    title: { workingRevision: { title: "asc" } },
  };
  const size = 30;
  const [rows, counts, total, staff] = await Promise.all([
    prisma.article.findMany({
      where, include: storyScopeInclude,
      orderBy: [order[sort], { id: "desc" }],
      take: size + 1,
      ...(cursor ? { cursor: { id: cursor, ...where }, skip: 1 } : { skip: (page - 1) * size }),
    }),
    prisma.articleRevision.groupBy({ by: ["state"], where: { workingFor: { is: scope } }, _count: true }),
    prisma.article.count({ where }),
    prisma.user.findMany({
      where: { storyWork: { some: { endedAt: null, article: { deletedAt: scope.deletedAt, AND: [storyAccessWhere(actor)] } } } },
      select: { id: true, name: true }, orderBy: { id: "asc" },
    }),
  ]);
  return {
    staff,
    data: rows.slice(0, size).map((a) => ({
      id: a.id, slug: a.slug, title: a.workingRevision!.title, state: a.workingRevision!.state,
      publication: a.publication, author: a.workingRevision!.author, updatedAt: a.updatedAt,
      version: a.version, revisionId: a.workingRevision!.id, deletedAt: a.deletedAt,
      assignments: a.assignments,
      needsOwner: a.assignments.some((x) => x.user.status !== "ACTIVE"),
      allowedActions: STAFF_ACTIONS.filter((permission) => can(actor, permission, storyResource(a)).allowed),
    })),
    total, page, limit: size,
    counts: Object.fromEntries(counts.map((c) => [c.state, c._count])),
    nextCursor: rows.length > size ? String(rows[size - 1].id) : null,
  };
}

export function storyEditionOptions(actor: UserActor) {
  return prisma.edition.findMany({
    where: { OR: [editionAccessWhere(actor), { articles: { some: { deletedAt: null, AND: [storyAccessWhere(actor)] } } }] },
    select: { id: true, title: true }, orderBy: [{ startDate: "desc" }, { id: "desc" }],
  });
}

async function loadForStaff(actor: UserActor, id: number) {
  const article = await prisma.article.findFirst({
    where: { id, AND: [storyAccessWhere(actor)] },
    include: { ...storyScopeInclude, pageLinks: { orderBy: { pageNumber: "asc" }, include: { editionFile: { select: { state: true } } } } },
  });
  if (!article) throw storyNotFound();
  const resource = storyResource(article);
  if (article.deletedAt && !can(actor, "draft.edit", resource).allowed && !can(actor, "article.purge", resource).allowed) throw storyNotFound();
  return { article, resource };
}

export async function storyImpact(actor: UserActor, id: number) {
  const { article } = await loadForStaff(actor, id);
  const [revisions, annotations, references, takedown] = await Promise.all([
    prisma.articleRevision.count({ where: { articleId: id } }),
    prisma.revisionAnnotation.count({ where: { revision: { articleId: id } } }),
    removalReferences(prisma, id),
    takedownImpact(prisma, article),
  ]);
  const eligibleAt = purgeAfter(article.deletedAt);
  return { revisions, annotations, takedown, ...references, pages: article.pageLinks.length, purgeAfter: eligibleAt,
    retentionPending: !!eligibleAt && eligibleAt > clock.now(), assignments: article.assignments.length,
    released: article.publication !== "UNRELEASED" || !!article.liveRevisionId || !!article.releasedAt || article.isPublished };
}

async function revisionViews(revisions: ArticleRevision[]) {
  const users = await prisma.user.findMany({
    where: { id: { in: revisions.flatMap((r) => r.createdById ?? []) } },
    select: { id: true, name: true, email: true },
  });
  return revisions.map(({ scheduledFor, reviewReason, createdById, ...revision }) => {
    const user = users.find((u) => u.id === createdById);
    return {
      ...revision,
      publishAt: scheduledFor,
      reason: reviewReason,
      actor: user ? { name: user.name, email: user.email } : null,
    };
  });
}

export async function adminGetArticle(actor: UserActor, id: number) {
  const { article, resource } = await loadForStaff(actor, id);
  const revision = article.workingRevision;
  const live = article.liveRevisionId
    ? await prisma.articleRevision.findUnique({ where: { id: article.liveRevisionId } })
    : null;
  const [working, liveView, subjectOptions] = await Promise.all([
    revision ? revisionViews([revision]) : [],
    live ? revisionViews([live]) : [],
    prisma.subject.findMany({ where: { id: { in: revision?.subjectIds ?? [] } }, select: { id: true, kind: true, name: true, slug: true } }),
  ]);
  const { pageLinks, workingRevision, searchText, ...rest } = article;
  return {
    ...rest,
    needsOwner: article.assignments.some((a) => a.user.status !== "ACTIVE"),
    annotations: await prisma.revisionAnnotation.findMany({
      where: { revision: { articleId: id } }, orderBy: { id: "desc" },
      select: { id: true, revisionId: true, kind: true, state: true, field: true, quote: true, text: true,
        replacement: true, blocking: true, createdAt: true, author: { select: { name: true } } },
    }),
    subjectOptions,
    working: working[0] ?? null,
    live: liveView[0] ?? null,
    pages: pageLinks.map(({ editionFileId, editionFile, pageNumber, regions, verified }) => ({
      editionFileId,
      pageNumber,
      regions,
      verified,
      archived: editionFile.state === "REPLACED",
    })),
    blockers: revision ? await blockers(prisma, id, revision) : [],
    allowedActions: STAFF_ACTIONS.filter((a) => can(actor, a, resource).allowed),
  };
}

export async function adminRevisions(actor: UserActor, id: number) {
  await loadForStaff(actor, id);
  return revisionViews(
    await prisma.articleRevision.findMany({ where: { articleId: id }, orderBy: { number: "desc" } }),
  );
}
