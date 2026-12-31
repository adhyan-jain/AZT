import type { Prisma, SubjectKind } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { publicStoryWhere } from "@/modules/stories/model";
import { storyAccessWhere } from "@/modules/stories/access";
import { filterMedia } from "@/modules/media/queries";
import { can, type UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { subjectList } from "./subjects.schemas";

export const currentSubject = { hidden: false, mergedIntoId: null } satisfies Prisma.SubjectWhereInput;
export const subjectLinks = {
  PERSON: "people", ORGANISATION: "organisations", PLACE: "places", TOPIC: "topics", COMMUNITY: "communities",
} satisfies Record<SubjectKind, string>;
export const subjectPath = (kind: SubjectKind, slug: string) => `/subjects/${subjectLinks[kind]}/${encodeURIComponent(slug)}`;

const hasPublicStories = { articles: { some: publicStoryWhere } } satisfies Prisma.SubjectWhereInput;
export const publicSubject = {
  ...currentSubject,
  OR: [hasPublicStories, { mergedFrom: { some: hasPublicStories } }],
} satisfies Prisma.SubjectWhereInput;

export const storySubject = (filter: Prisma.SubjectWhereInput): Prisma.ArticleWhereInput => ({
  subjects: { some: { OR: [
    { AND: [currentSubject, filter] },
    { mergedInto: { AND: [currentSubject, filter] } },
  ] } },
});

const identity = { id: true, kind: true, name: true, slug: true } satisfies Prisma.SubjectSelect;
const includes = { mergedInto: { select: identity }, merges: {
  where: { undoneAt: null }, select: { id: true }, orderBy: { id: "desc" as const }, take: 1,
}, affiliations: { orderBy: { startsOn: "desc" as const }, include: { organisation: { select: identity } } } } satisfies Prisma.SubjectInclude;
const orderBy = [{ order: "asc" }, { name: "asc" }, { id: "asc" }] satisfies Prisma.SubjectOrderByWithRelationInput[];
const spelling = (q: string): Prisma.SubjectWhereInput => ({
  OR: [{ name: { contains: q, mode: "insensitive" } }, { slug: { contains: q } }, { aliasTerms: { has: q.toLowerCase() } }],
});

export async function publicSubjects(input: unknown) {
  const { kind, q, page } = subjectList.parse(input);
  const data = await prisma.subject.findMany({
    where: { kind, AND: [publicSubject, ...(q ? [spelling(q)] : [])] },
    select: identity, orderBy, skip: (page - 1) * 40, take: 41,
  });
  return { data: data.slice(0, 40), hasMore: data.length > 40 };
}

export async function publicSubjectPage(kind: SubjectKind, slug: string, input: unknown) {
  const { page } = subjectList.parse(input);
  const subject = await prisma.subject.findUnique({ where: { kind_slug: { kind, slug } } })
    ?? (await prisma.subjectSlug.findUnique({ where: { kind_slug: { kind, slug } }, include: { subject: true } }))?.subject;
  if (!subject) throw new ApiError("NOT_FOUND");
  const canonical = await prisma.subject.findFirst({
    where: { id: subject.mergedIntoId ?? subject.id, ...publicSubject },
    select: { ...identity, description: true, nameEn: true, descriptionEn: true },
  });
  if (!canonical) throw new ApiError("NOT_FOUND");
  if (canonical.slug !== slug) return { redirect: subjectPath(kind, canonical.slug) };

  const articles = await prisma.article.findMany({
    where: { AND: [publicStoryWhere, storySubject({ id: canonical.id })] },
    select: { id: true, title: true, slug: true, excerpt: true, featuredImage: true, imageAlt: true, createdAt: true, releasedAt: true },
    orderBy: [{ releasedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * 24, take: 25,
  });
  return { data: { ...canonical, stories: await filterMedia(articles.slice(0, 24)), hasMore: articles.length > 24 } };
}

export async function staffSubjects(actor: UserActor, input: unknown) {
  const { kind, q, page } = subjectList.parse(input);
  const data = await prisma.subject.findMany({
    where: { kind, ...(q ? spelling(q) : {}) }, include: {
      ...includes, _count: { select: { articles: { where: { OR: [publicStoryWhere, storyAccessWhere(actor)] } } } },
    }, orderBy, skip: (page - 1) * 30, take: 31,
  });
  return { data: data.slice(0, 30), hasMore: data.length > 30 };
}

export function subjectPicker(input: unknown) {
  const { kind, q, page } = subjectList.parse(input);
  return prisma.subject.findMany({
    where: { kind, ...currentSubject, ...(q ? spelling(q) : {}) },
    select: identity, orderBy, skip: (page - 1) * 100, take: 100,
  });
}

export async function mergeImpact(db: Tx, actor: UserActor, id: number, targetId: number) {
  const [source, target] = await Promise.all([
    db.subject.findUnique({ where: { id } }), db.subject.findUnique({ where: { id: targetId } }),
  ]);
  if (!source || !target) throw new ApiError("NOT_FOUND");
  if (source.id === target.id || source.kind !== target.kind || source.hidden || target.hidden || source.mergedIntoId || target.mergedIntoId) {
    throw new ApiError("BLOCKED", undefined, "एक ही तरह के दो खुले नाम चुनें");
  }
  const sourceStory = { subjects: { some: { id } } } satisfies Prisma.ArticleWhereInput;
  const view = { OR: [publicStoryWhere, storyAccessWhere(actor)] };
  const [stories, shared, children, previousMerges, drafts, affiliations] = await Promise.all([
    db.article.count({ where: { AND: [sourceStory, view] } }),
    db.article.count({ where: { AND: [sourceStory, { subjects: { some: { id: targetId } } }, view] } }),
    db.subject.count({ where: { parentId: id } }),
    db.subject.count({ where: { mergedIntoId: id } }),
    db.article.count({ where: { AND: [storyAccessWhere(actor), {
      workingRevision: { subjectIds: { has: id }, state: { notIn: ["RELEASED", "SUPERSEDED", "REJECTED"] } },
    }] } }),
    db.subjectAffiliation.count({ where: { OR: [{ personId: id }, { organisationId: id }] } }),
  ]);
  return { source, target, stories, shared, children, previousMerges, drafts, affiliations };
}

export async function exportSubjects(actor: UserActor, input: unknown) {
  const { kind, q, page } = subjectList.parse(input);
  const settings = can(actor, "settings.manage").allowed;
  const access = settings
    ? { OR: [publicStoryWhere, storyAccessWhere(actor)] }
    : { AND: [publicStoryWhere, storyAccessWhere(actor, ["analytics.aggregate.read"])] };
  const scope = { articles: { some: access } };
  const rows = await prisma.subject.findMany({
    where: { kind, AND: [
      ...(q ? [spelling(q)] : []),
      ...(settings ? [] : [{ ...currentSubject, OR: [scope, { mergedFrom: { some: scope } }] }]),
    ] },
    select: { ...identity, aliases: true, placeKind: true, _count: { select: { articles: { where: access } } } },
    orderBy, skip: (page - 1) * 1000, take: 1000,
  });
  const cell = (value: string | number | null) => {
    const text = String(value ?? "");
    return `"${(/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) ? "'" : "") + text.replace(/"/g, '""')}"`;
  };
  return [
    ["नाम", "लिंक", "प्रकार", "जगह", "दूसरे नाम", "सीधे जुड़ी खबरें"],
    ...rows.map((item) => [item.name, item.slug, item.kind, item.placeKind, item.aliases.join(" / "), item._count.articles]),
  ].map((row) => row.map(cell).join(",")).join("\r\n");
}
