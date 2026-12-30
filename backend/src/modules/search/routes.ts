import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { asyncHandler } from "@/lib/http";
import { plainText } from "@/modules/stories/model";

const PAGE = 20;
const day = z.iso.date();
const slug = z.string().max(200).optional();
const query = z.object({
  q: z.string().max(200).default(""),
  type: z.enum(["story", "issue", "page"]).optional(),
  from: day.optional(),
  to: day.optional(),
  category: slug,
  community: slug,
  region: slug,
  sort: z.enum(["relevance", "latest"]).default("relevance"),
  cursor: z.string().max(100).optional(),
});

type Row = {
  type: "story" | "issue" | "page";
  title: string;
  slug: string;
  pageNumber: number | null;
  date: Date;
  body: string;
};

/** Each word of the query with every spelling we know for it. */
async function terms(q: string) {
  const words = [...new Set(q.normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8);
  const found = await prisma.searchAlias.findMany({ where: { term: { in: words } } });
  const groups = await prisma.searchAlias.findMany({ where: { groupKey: { in: found.map((a) => a.groupKey) } } });
  return words.map((word) => {
    const group = found.find((a) => a.term === word)?.groupKey;
    return [...new Set([word, ...groups.filter((a) => a.groupKey === group).map((a) => a.term)])];
  });
}

/** Every word must appear, in any spelling, in at least one of the columns. */
function matching(words: string[][], columns: Prisma.Sql[]) {
  const all = words.map((spellings) => {
    const patterns = spellings.map((s) => `%${s.replace(/[\\%_]/g, "\\$&")}%`);
    return Prisma.sql`(${Prisma.join(columns.map((c) => Prisma.sql`${c} ILIKE ANY(${patterns})`), " OR ")})`;
  });
  return all.length ? Prisma.join(all, " AND ") : Prisma.sql`TRUE`;
}

/** A short plain-text window around the first hit, with the ranges to mark. */
export function snippet(body: string, words: string[][]) {
  const text = body.replace(/\s+/g, " ").trim().normalize("NFC");
  const lower = text.toLowerCase();
  const spellings = words.flat();
  const hits = spellings.map((s) => lower.indexOf(s)).filter((i) => i >= 0);
  const first = hits.length ? Math.min(...hits) : 0;
  // Cut at spaces so no Hindi syllable is split.
  const start = first > 60 ? text.indexOf(" ", first - 60) + 1 : 0;
  let end = text.length;
  if (end > start + 160) end = text.lastIndexOf(" ", start + 160) > first ? text.lastIndexOf(" ", start + 160) : start + 160;
  const cut = `${start ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;

  const matches: [number, number][] = [];
  const low = cut.toLowerCase();
  for (const s of spellings) {
    for (let i = low.indexOf(s); i >= 0; i = low.indexOf(s, i + s.length)) matches.push([i, i + s.length]);
  }
  return { snippet: cut, matches: matches.sort((a, b) => a[0] - b[0]) };
}

export async function search(input: unknown) {
  const { q, type, from, to, category, community, region, sort, cursor } = query.parse(input);
  const words = await terms(q);
  const offset = Math.min(10_000, Math.max(0, Number(Buffer.from(cursor ?? "", "base64url").toString()) || 0));
  const tagged = !!(category || community || region);

  const between = (column: Prisma.Sql) =>
    Prisma.join(
      [
        Prisma.sql`TRUE`,
        ...(from ? [Prisma.sql`${column} >= ${new Date(`${from}T00:00:00+05:30`)}`] : []),
        ...(to ? [Prisma.sql`${column} < ${new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86_400_000)}`] : []),
      ],
      " AND ",
    );
  // Relevance: 3 all words in the title, 2 in the summary lines, 1 anywhere.
  const rank = (title: Prisma.Sql, near: Prisma.Sql[]) =>
    Prisma.sql`CASE WHEN ${matching(words, [title])} THEN 3 WHEN ${matching(words, near)} THEN 2 ELSE 1 END`;

  const sources: Prisma.Sql[] = [];
  const wanted = (kind: Row["type"]) => !type || type === kind;

  // Publication is read from the live tables on every query, never a copied flag.
  if (wanted("story")) {
    const [title, excerpt, author, body] = [`a.title`, `a.excerpt`, `a.author`, `a."searchText"`].map((c) => Prisma.raw(c));
    const storyDate = Prisma.raw(`COALESCE(a."releasedAt", a."createdAt")`);
    const has = (join: string, table: string, key: string, value: string) =>
      Prisma.sql`EXISTS (SELECT 1 FROM ${Prisma.raw(`"${join}" j JOIN "${table}" t ON t.id = j."${key}"`)} WHERE j."articleId" = a.id AND t.slug = ${value})`;
    const filters = [
      Prisma.sql`a."isPublished"`,
      between(storyDate),
      matching(words, [title, excerpt, author, body]),
      ...(category ? [has("ArticleCategory", "Category", "categoryId", category)] : []),
      ...(community ? [has("ArticleCommunity", "Community", "communityId", community)] : []),
      ...(region ? [has("ArticleRegion", "Region", "regionId", region)] : []),
    ];
    sources.push(Prisma.sql`
      SELECT 'story' AS type, a.title, a.slug, NULL::int AS "pageNumber", ${storyDate} AS date,
        concat_ws(' ', a.excerpt, a."searchText") AS body, ${rank(title, [title, excerpt, author])} AS rank
      FROM "Article" a WHERE ${Prisma.join(filters, " AND ")}`);
  }
  // Issues and printed pages carry no categories, communities or regions.
  if (!tagged && wanted("issue")) {
    const [title, description, number] = [`e.title`, `e.description`, `e."issueNo"::text`].map((c) => Prisma.raw(c));
    const issueDate = Prisma.raw(`COALESCE(e."startDate", e."createdAt")`);
    sources.push(Prisma.sql`
      SELECT 'issue', e.title, e.slug, NULL::int, ${issueDate},
        COALESCE(e.description, ''), ${rank(title, [title, description])}
      FROM "Edition" e
      WHERE e.publication = 'LIVE' AND ${between(issueDate)} AND ${matching(words, [title, description, number])}`);
  }
  // Page text is only worth listing when there is something to look for.
  if (!tagged && wanted("page") && words.length) {
    const issueDate = Prisma.raw(`COALESCE(e."startDate", e."createdAt")`);
    sources.push(Prisma.sql`
      SELECT 'page', e.title, e.slug, p."pageNumber", ${issueDate}, p."textContent", 1
      FROM "EditionPage" p
      JOIN "Edition" e ON e."liveFileId" = p."fileId" AND e.publication = 'LIVE'
      WHERE ${between(issueDate)} AND ${matching(words, [Prisma.raw(`p."textContent"`)])}`);
  }
  if (!sources.length) return { data: [], nextCursor: null };

  const order = sort === "latest" ? Prisma.sql`date DESC, rank DESC` : Prisma.sql`rank DESC, date DESC`;
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT * FROM (${Prisma.join(sources, " UNION ALL ")}) found
    ORDER BY ${order}, type, slug, "pageNumber"
    LIMIT ${PAGE + 1} OFFSET ${offset}`;

  return {
    data: rows.slice(0, PAGE).map((row) => {
      const path = row.type === "story" ? "articles" : "digital-paper";
      return {
        type: row.type,
        title: row.title,
        // Old issue descriptions may hold markup.
        ...snippet(row.type === "issue" ? plainText(row.body) : row.body, words),
        url: `/${path}/${row.slug}${row.pageNumber ? `?page=${row.pageNumber}` : ""}`,
        date: row.date,
        ...(row.type === "story" ? {} : { editionLabel: row.title }),
        ...(row.pageNumber ? { pageNumber: row.pageNumber } : {}),
      };
    }),
    nextCursor: rows.length > PAGE ? Buffer.from(String(offset + PAGE)).toString("base64url") : null,
  };
}

const router = Router();
router.get("/", asyncHandler(async (req, res) => res.json(await search(req.query))));
export default router;
