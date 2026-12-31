import { Prisma, type SubjectKind } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { likeText, sameText } from "@/lib/sameText";
import { listingWhere } from "@/modules/directory/queries";
import { publicEvent } from "@/modules/events/model";
import { plainText, publicStoryWhere } from "@/modules/stories/model";
import { publicSubject, storySubject, subjectPath } from "@/modules/taxonomy/subjects.queries";
import prisma from "@/utils/prisma";
import { clearedPages } from "./page-text.queries";
import { searchQuery, type SearchQuery } from "./schemas";
import { snippet, terms } from "./terms";

const PAGE = 20;
type Row = {
  type: NonNullable<SearchQuery["type"]>;
  id: number;
  title: string;
  url: string;
  date: Date | null;
  body: string;
  pageNumber?: number;
  rank: number;
};
type DateFilter = { gte?: Date; lt?: Date };
const contains = (value: string) => ({ contains: likeText(value), mode: "insensitive" as const });
const anyWord = <W>(words: string[][], match: (spelling: string, index: number) => W[]) =>
  words.map((group, index) => ({ OR: group.flatMap((word) => match(word, index)) }));

function dates({ from, to, year, month }: SearchQuery): DateFilter {
  const at = (day: string) => new Date(`${day}T00:00:00+05:30`);
  const next = (date: Date, days: number) => new Date(date.getTime() + days * 86400000);
  const first = month && at(`${month}-01`);
  const last = month && new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const lower = [from && at(from), year && at(`${year}-01-01`), first].filter((value): value is Date => !!value);
  const upper = [to && next(at(to), 1), year && next(at(`${year}-12-31`), 1), first && last && next(first, last)].filter((value): value is Date => !!value);
  return {
    ...(lower.length ? { gte: new Date(Math.max(...lower.map(Number))) } : {}),
    ...(upper.length ? { lt: new Date(Math.min(...upper.map(Number))) } : {}),
  };
}

// Each tier contributes at most the requested window. Overlapping rows keep their highest rank.
function ranked<W>(
  base: W, q: string, tiers: W[][],
  read: (where: W, rank: number) => Promise<Row[]>,
) {
  return (q ? tiers : [[]]).map((add, i) => read({ AND: [base, ...add] } as W, q ? 4 - i : 1));
}

const subjectTypes = {
  PERSON: "person", ORGANISATION: "organisation", PLACE: "place", TOPIC: "topic", COMMUNITY: "community",
} as const;
const paths = {
  story: "articles", issue: "digital-paper", event: "events", directory: "directory/listings",
} as const;
const path = (type: keyof typeof paths, slug: string) => `/${paths[type]}/${encodeURIComponent(slug)}`;

async function aliases(q: string, words: string[][]) {
  const queryWords = words.map(([word]) => word);
  const phrases = queryWords.flatMap((_, i) => queryWords.slice(i).map((_, j) => queryWords.slice(i, i + j + 1).join(" ")));
  if (!q) return [];
  const matches = await prisma.subject.findMany({
    where: { ...publicSubject, AND: [{ OR: [
      { aliasTerms: { hasSome: phrases } }, { name: sameText(q) },
      { mergedFrom: { some: { OR: [{ aliasTerms: { hasSome: phrases } }, { name: sameText(q) }] } } },
    ] }] },
    select: { id: true, name: true, aliasTerms: true, mergedFrom: { select: { name: true, aliasTerms: true } } },
  });
  return matches.map(({ id, name, aliasTerms, mergedFrom }) => ({
    id, forms: [name, ...aliasTerms, ...mergedFrom.flatMap((item) => [item.name, ...item.aliasTerms])].map((value) => value.toLowerCase()),
  }));
}

export async function search(input: unknown) {
  const query = searchQuery.parse(input);
  const { q, type, cursor, sort, person, organisation, community, category, place, region, issue } = query;
  const normalized = q.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
  const words = await terms(normalized);
  const spelled = await aliases(normalized, words);
  const parsed = Number(Buffer.from(cursor ?? "", "base64url").toString());
  const offset = Number.isSafeInteger(parsed) && parsed >= 0 ? Math.min(10_000, parsed) : 0;
  const take = offset + PAGE + 1;
  const date = dates(query);
  const hasDate = Object.keys(date).length > 0;
  const wanted = (kind: Row["type"]) => !type || type === kind;
  const subjects: [SubjectKind, string | undefined][] = [
    ["PERSON", person], ["ORGANISATION", organisation], ["PLACE", place || region], ["COMMUNITY", community], ["TOPIC", category],
  ];
  const tags = subjects.filter((pair): pair is [SubjectKind, string] => !!pair[1]);
  const taggedSubjects = await Promise.all(tags.map(async ([kind, slug]) => {
    const stored = await prisma.subject.findUnique({ where: { kind_slug: { kind, slug } } })
      ?? (await prisma.subjectSlug.findUnique({ where: { kind_slug: { kind, slug } }, include: { subject: true } }))?.subject;
    if (stored) return [stored] as const;
    return prisma.subject.findMany({
      where: { kind, ...publicSubject, AND: [{ OR: [{ name: sameText(slug) }, { aliasTerms: { has: slug.toLowerCase() } }] }] },
      take: 2,
    });
  }));
  const storyTags = tags.map(([kind, slug], index): Prisma.ArticleWhereInput => {
    const matches = taggedSubjects[index];
    if (matches.length === 1) return storySubject({ id: matches[0].mergedIntoId ?? matches[0].id });
    if (kind === "PLACE") return { regions: { some: { region: { slug } } } };
    if (kind === "COMMUNITY") return { communities: { some: { community: { slug } } } };
    if (kind === "TOPIC") return { categories: { some: { category: { slug } } } };
    return storySubject({ kind, slug });
  });
  const reads: Promise<Row[]>[] = [];

  if (wanted("story") && (!issue || type === "story")) {
    const select = { id: true, slug: true, title: true, releasedAt: true, createdAt: true, excerpt: true, author: true, searchText: true };
    const byTitle = anyWord(words, (word) => [{ title: contains(word) }]);
    const byText = anyWord(words, (word, i) => {
      const ids = spelled.filter(({ forms }) => forms.some((form) =>
        form.split(" ").includes(words[i][0]) || form === normalized)).map(({ id }) => id);
      return [{ title: contains(word) }, { excerpt: contains(word) }, { author: contains(word) }, { searchText: contains(word) },
        ...(ids.length ? [storySubject({ id: { in: ids } })] : [])];
    });
    const edition = issue ? { edition: { slug: issue, publication: "LIVE" as const } } : {};
    reads.push(...ranked<Prisma.ArticleWhereInput>({ AND: [publicStoryWhere, edition, ...storyTags] }, normalized, [
      [{ title: sameText(normalized) }], byTitle, anyWord(words, (word) => [{ title: contains(word) }, { excerpt: contains(word) }, { author: contains(word) }]), byText,
    ], async (where, rank) => {
      const rows = await Promise.all([
        prisma.article.findMany({ where: { AND: [where, { releasedAt: { ...date, not: null } }] }, select, orderBy: [{ releasedAt: "desc" }, { id: "asc" }], take }),
        prisma.article.findMany({ where: { AND: [where, { releasedAt: null, createdAt: date }] }, select, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take }),
      ]);
      return rows.flat().map((r) => ({ id: r.id, type: "story", title: r.title, url: path("story", r.slug), date: r.releasedAt ?? r.createdAt,
        body: [r.title, r.excerpt, r.searchText, r.author].filter(Boolean).join(" "), rank }));
    }));
  }

  if (!tags.length && !issue && wanted("issue")) {
    reads.push(...ranked<Prisma.EditionWhereInput>({ publication: "LIVE", OR: [{ liveFileId: { not: null } }, { pdfUrl: { not: null } }] }, normalized, [
      [{ title: sameText(normalized) }], anyWord(words, (word) => [{ title: contains(word) }]),
      anyWord(words, (word) => [{ title: contains(word) }, { description: contains(word) }]),
      anyWord(words, (word) => [{ title: contains(word) }, { description: contains(word) }, ...(/^\d{1,9}$/.test(word) ? [{ issueNo: Number(word) }] : [])]),
    ], async (where, rank) => {
      const rows = await Promise.all([
        prisma.edition.findMany({ where: { AND: [where, { startDate: { ...date, not: null } }] }, orderBy: [{ startDate: "desc" }, { id: "asc" }], take }),
        prisma.edition.findMany({ where: { AND: [where, { startDate: null, createdAt: date }] }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take }),
      ]);
      return rows.flat().map((r) => ({ id: r.id, type: "issue", title: r.title, url: path("issue", r.slug), date: r.startDate ?? r.createdAt,
        body: [r.title, plainText(r.description)].filter(Boolean).join(" "), rank }));
    }));
  }

  if (!tags.length && wanted("page") && words.length) {
    const dateColumn = Prisma.sql`COALESCE(e."startDate", e."createdAt")`;
    const filters = [
      ...words.map((group) => Prisma.sql`p."publicText" ILIKE ANY(${group.map((word) => `%${likeText(word)}%`)})`),
      ...(issue ? [Prisma.sql`e.slug = ${issue}`] : []),
      ...(date.gte ? [Prisma.sql`${dateColumn} >= ${date.gte}`] : []),
      ...(date.lt ? [Prisma.sql`${dateColumn} < ${date.lt}`] : []),
    ];
    reads.push(prisma.$queryRaw<{ id: number; title: string; slug: string; date: Date; pageNumber: number; body: string }[]>`
      SELECT e.id, e.title, e.slug, ${dateColumn} AS date, p."pageNumber", p."publicText" AS body
      ${clearedPages} AND ${Prisma.join(filters, " AND ")}
      ORDER BY date DESC, e.id, p."pageNumber" LIMIT ${take}
    `.then((rows) => rows.map((r) => ({ ...r, type: "page", rank: 1, url: `${path("issue", r.slug)}?page=${r.pageNumber}` }))));
  }

  if (!issue && wanted("event")) {
    const where = { AND: [publicEvent, { startsAt: date }, ...storyTags.map((tag, i) => {
      const [kind, slug] = tags[i];
      const story = { story: { AND: [publicStoryWhere, tag] } };
      if (kind === "PLACE") return { OR: [story, { regions: { some: { slug } } }] };
      if (kind === "COMMUNITY") return { OR: [story, { communities: { some: { slug } } }] };
      return story;
    })] } satisfies Prisma.EventWhereInput;
    reads.push(...ranked<Prisma.EventWhereInput>(where, normalized, [
      [{ title: sameText(normalized) }], anyWord(words, (word) => [{ title: contains(word) }]),
      anyWord(words, (word) => [{ title: contains(word) }, { summary: contains(word) }]),
      anyWord(words, (word) => [{ title: contains(word) }, { summary: contains(word) }, { venue: contains(word) }]),
    ], async (where, rank) => (await prisma.event.findMany({
      where, select: { id: true, title: true, slug: true, startsAt: true, summary: true, venue: true }, orderBy: [{ startsAt: "desc" }, { id: "asc" }], take,
    })).map((r) => ({ id: r.id, type: "event", title: r.title, url: path("event", r.slug), date: r.startsAt, body: [r.title, plainText(r.summary), r.venue].join(" "), rank }))));
  }

  if (!issue && wanted("directory") && tags.every(([kind]) => kind === "PLACE" || kind === "COMMUNITY")) {
    const field = (where: Prisma.DirectoryFieldWhereInput): Prisma.DirectoryListingWhereInput => ({ fields: { some: { approved: true, ...where } } });
    const tagged = tags.map(([kind, slug], index) => {
      const matches = taggedSubjects[index];
      const values = matches.length === 1 ? [matches[0].name, slug, ...matches[0].aliasTerms] : [slug];
      return field({ field: kind === "PLACE" ? "LOCALITY" : "COMMUNITY", value: { in: values, mode: "insensitive" } });
    });
    reads.push(...ranked<Prisma.DirectoryListingWhereInput>({ ...listingWhere(clock.now()), publishedAt: date, AND: tagged }, normalized, [
      [field({ field: "NAME", value: sameText(normalized) })],
      anyWord(words, (word) => [field({ field: "NAME", value: contains(word) })]),
      anyWord(words, (word) => [field({ field: { in: ["NAME", "DESCRIPTION"] }, value: contains(word) })]),
      anyWord(words, (word) => [field({ field: { in: ["NAME", "DESCRIPTION", "COMMUNITY", "LOCALITY"] }, value: contains(word) })]),
    ], async (where, rank) => (await prisma.directoryListing.findMany({
      where, orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }], take,
      select: { id: true, publishedAt: true, slug: true, fields: {
        where: { approved: true, field: { in: ["NAME", "DESCRIPTION", "COMMUNITY", "LOCALITY"] } },
        select: { value: true, field: true }, orderBy: { field: "asc" },
      } },
    })).map((r) => ({ id: r.id, type: "directory", title: r.fields.find((f) => f.field === "NAME")!.value, url: path("directory", r.slug),
      date: r.publishedAt, body: r.fields.map(({ value }) => value).join(" "), rank }))));
  }

  if (!issue && !tags.length && wanted("directory")) {
    reads.push(...ranked<Prisma.DirectoryReleaseWhereInput>({}, normalized, [
      [{ title: sameText(normalized) }], anyWord(words, (word) => [{ title: contains(word) }]),
      anyWord(words, (word) => [{ title: contains(word) }, { description: contains(word) }]),
    ], async (where, rank) => {
      const rows = await Promise.all([
        prisma.directoryRelease.findMany({ where: { AND: [where, { releaseDate: { ...date, not: null } }] }, orderBy: [{ releaseDate: "desc" }, { id: "asc" }], take }),
        prisma.directoryRelease.findMany({ where: { AND: [where, { releaseDate: null, createdAt: date }] }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take }),
      ]);
      return rows.flat().map((row) => ({ id: row.id, type: "directory", title: row.title, url: `/directory#release-${row.id}`, date: row.releaseDate ?? row.createdAt,
        body: [row.title, plainText(row.description)].filter(Boolean).join(" "), rank }));
    }));
  }

  if (!issue && !hasDate && !tags.length) {
    const kinds = (Object.keys(subjectTypes) as SubjectKind[]).filter((kind) => wanted(subjectTypes[kind]));
    const exactAliases = spelled.filter(({ forms }) => forms.includes(normalized)).map(({ id }) => id);
    if (kinds.length) reads.push(...ranked<Prisma.SubjectWhereInput>({ ...publicSubject, kind: { in: kinds } }, normalized, [
      [{ name: sameText(normalized) }],
      [{ OR: [{ id: { in: exactAliases } }, { AND: anyWord(words, (word) => [{ name: contains(word) }]) }] }],
      anyWord(words, (word) => [
        { name: contains(word) }, { description: contains(word) }, { descriptionEn: contains(word) },
        { id: { in: spelled.filter(({ forms }) => forms.some((form) => form.split(" ").includes(word))).map(({ id }) => id) } },
      ]),
    ], async (where, rank) => (await prisma.subject.findMany({
      where, select: { id: true, kind: true, slug: true, name: true, description: true, descriptionEn: true }, orderBy: { id: "asc" }, take,
    })).map((r) => ({ id: r.id, type: subjectTypes[r.kind], title: r.name, url: subjectPath(r.kind, r.slug), date: null, body: [r.name, r.description, r.descriptionEn].filter(Boolean).join(" "), rank }))));
  }

  const found = new Map<string, Row>();
  for (const row of (await Promise.all(reads)).flat()) {
    if (row.rank > (found.get(row.url)?.rank ?? 0)) found.set(row.url, row);
  }
  const byUrl = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const rows = [...found.values()].sort((a, b) => {
    const byDate = (b.date?.getTime() ?? -Infinity) - (a.date?.getTime() ?? -Infinity);
    return (sort === "latest" ? byDate || b.rank - a.rank : b.rank - a.rank || byDate)
      || a.id - b.id || (a.pageNumber ?? 0) - (b.pageNumber ?? 0) || byUrl(a.type, b.type) || byUrl(a.url, b.url);
  });
  const highlights = [...new Set([...words.flat(), ...spelled.flatMap(({ forms }) => forms)])].slice(0, 32);
  return {
    data: rows.slice(offset, offset + PAGE).map(({ rank: _rank, id: _id, body, ...row }) => ({
      ...row, ...snippet(body, [highlights]), ...(row.type === "page" || row.type === "issue" ? { editionLabel: row.title } : {}),
    })),
    highlights,
    nextCursor: offset < 10_000 && rows.length > offset + PAGE ? Buffer.from(String(offset + PAGE)).toString("base64url") : null,
  };
}
