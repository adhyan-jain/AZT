import { z } from "zod";
import type { Request } from "express";
import type { ArticleRevision, Prisma } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { canSeeUnpublished } from "@/middleware/auth";
import { publicIssue } from "@/modules/issues/queries";
import { can, Permission, UserActor } from "@/policy";
import { blockers, storyNotFound, storyResource } from "./model";
import { queueQuery } from "./schemas";

const DEFAULT_LIMIT = 12;

const include = {
  edition: true,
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
    ...rest
  } = article;
  return rest;
}

function serialize(article: Prisma.ArticleGetPayload<{ include: typeof include }>, staff: boolean) {
  const { edition, regions, communities, categories, pageLinks, ...rest } = article;
  const issue = edition?.publication === "LIVE" ? edition : null;
  return {
    ...withoutInternals(rest),
    // Readers learn nothing about an issue that is not live.
    edition: issue ? publicIssue(issue) : null,
    ...(issue || staff ? {} : { editionId: null, pdfPageNumber: null }),
    regions: regions.map((r) => r.region),
    communities: communities.map((c) => c.community),
    categories: categories.map((c) => c.category),
    pages: pageLinks
      .filter(({ verified, editionFile: f }) => verified && f.edition.publication === "LIVE" && f.edition.liveFileId === f.id)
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
const pagingQuery = z.object({ page: count, limit: count, skip: count, take: count });

export async function listArticles(req: Request) {
  const includeUnpublished = canSeeUnpublished(req) && req.query.includeUnpublished === "true";
  const where = includeUnpublished ? {} : { isPublished: true };

  const asked = pagingQuery.parse(req.query);
  const page = asked.page || 1;
  const limit = Math.min(asked.limit || DEFAULT_LIMIT, MAX_LIMIT);
  const skip = asked.skip ?? (page - 1) * limit;
  const take = Math.min(asked.take ?? limit, MAX_LIMIT);

  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      include,
      orderBy: [{ isHighlighted: "desc" }, { score: "desc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
    prisma.article.count({ where }),
  ]);
  const articles = rows.map((row) => serialize(row, includeUnpublished));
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
  const staff = canSeeUnpublished(req);
  const article = await prisma.article.findUnique({ where: { slug: req.params.slug as string }, include });
  if (!article || (!article.isPublished && !staff)) {
    throw article?.publication === "WITHDRAWN" ? new Gone() : storyNotFound();
  }
  return serialize(article, staff);
}

const STAFF_ACTIONS: Permission[] = [
  "draft.edit",
  "draft.submit",
  "approval.grant",
  "article.classify",
  "publication.schedule",
  "publication.publish",
  "publication.correct",
  "publication.withdraw",
];

/** Those who may review see every story; other staff see their own. */
export async function queue(actor: UserActor, query: unknown) {
  const { state, editionId, q, mine, cursor } = queueQuery.parse(query);
  const all = can(actor, "revision.view").allowed;
  if (!all && !actor.grants.length) throw new ApiError("FORBIDDEN");

  const scope: Prisma.ArticleWhereInput = {
    createdById: mine === "true" || !all ? actor.id : undefined,
    editionId,
    workingRevision: { is: q ? { title: { contains: q.normalize("NFC"), mode: "insensitive" } } : {} },
  };
  const size = 30;
  const [rows, counts] = await Promise.all([
    prisma.article.findMany({
      where: state ? { AND: [scope, { workingRevision: { is: { state } } }] } : scope,
      include: { workingRevision: true },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: size + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
    prisma.articleRevision.groupBy({ by: ["state"], where: { workingFor: { is: scope } }, _count: true }),
  ]);
  const page = rows.slice(0, size);
  return {
    data: page.map((a) => ({
      id: a.id,
      title: a.workingRevision!.title,
      state: a.workingRevision!.state,
      publication: a.publication,
      author: a.workingRevision!.author,
      updatedAt: a.updatedAt,
    })),
    counts: Object.fromEntries(counts.map((c) => [c.state, c._count])),
    nextCursor: rows.length > size ? String(page[page.length - 1].id) : null,
  };
}

async function loadForStaff(actor: UserActor, id: number) {
  const article = await prisma.article.findUnique({
    where: { id },
    include: { workingRevision: true, pageLinks: { orderBy: { pageNumber: "asc" } } },
  });
  if (!article) throw storyNotFound();
  const resource = storyResource(article, article.workingRevision?.state);
  if (article.createdById !== actor.id) {
    const decision = can(actor, "revision.view", resource);
    if (!decision.allowed) throw new ApiError("FORBIDDEN", decision.reason, decision.reasonHi);
  }
  return { article, resource };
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
  const [working, liveView] = await Promise.all([
    revision ? revisionViews([revision]) : [],
    live ? revisionViews([live]) : [],
  ]);
  const { pageLinks, workingRevision, searchText, ...rest } = article;
  return {
    ...rest,
    working: working[0] ?? null,
    live: liveView[0] ?? null,
    pages: pageLinks.map(({ editionFileId, pageNumber, regions, verified }) => ({
      editionFileId,
      pageNumber,
      regions,
      verified,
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
