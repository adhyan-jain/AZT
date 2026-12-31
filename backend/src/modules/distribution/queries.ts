import type { DistributionKind, Prisma } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import type { Tx } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { publicAsset, managedImageName, storyPictureNames } from "@/modules/media/queries";
import { publicIssueWhere } from "@/modules/issues/model";
import { publicStoryWhere } from "@/modules/stories/model";
import prisma from "@/utils/prisma";
import { tokenSelect } from "./commands";
import { changesQuery, feedQuery } from "./schemas";

const storySelect = {
  id: true, slug: true, title: true, excerpt: true, releasedAt: true, liveRevisionId: true, correctionNote: true,
  featuredImage: true, content: true, regions: { select: { regionId: true } },
  communities: { select: { communityId: true } }, categories: { select: { categoryId: true } }, tags: { select: { id: true } },
} satisfies Prisma.ArticleSelect;
const issueSelect = {
  id: true, slug: true, title: true, description: true, releasedAt: true, startDate: true, endDate: true,
  issueNo: true, special: true, coverImage: true, liveFileId: true, liveCoverPage: true, legacyPdfBlockedAt: true,
} satisfies Prisma.EditionSelect;
type Story = Prisma.ArticleGetPayload<{ select: typeof storySelect }>;
type Issue = Prisma.EditionGetPayload<{ select: typeof issueSelect }>;

const absolute = (path: string) => new URL(path, process.env.PUBLIC_SITE_URL || "https://allzonetimes.com").href;
const iso = (date: Date | null) => date?.toISOString() ?? null;
const ascending = (ids: number[]) => ids.sort((a, b) => a - b);
const issueMedia = (row: Issue) => {
  const name = !row.liveFileId && !row.legacyPdfBlockedAt && managedImageName(row.coverImage);
  return name ? [name] : [];
};

export function listTokens() {
  return prisma.feedToken.findMany({ select: tokenSelect, orderBy: { id: "desc" } });
}

async function tokenKinds(tx: Tx, authorization: string | undefined): Promise<DistributionKind[]> {
  const unauthorized = () => new ApiError("UNAUTHENTICATED", "A valid feed token is required", "फ़ीड पढ़ने के लिए सही टोकन दें");
  if (!authorization || !/^Bearer azt_feed_[A-Za-z0-9_-]{43}$/i.test(authorization)) throw unauthorized();
  const key = await tx.feedToken.findUnique({
    where: { tokenHash: sha256(authorization.slice(7)) }, select: { scope: true, revokedAt: true },
  });
  if (!key || key.revokedAt) throw unauthorized();
  return key.scope === "BOTH" ? ["STORY", "ISSUE"] : key.scope === "STORIES" ? ["STORY"] : ["ISSUE"];
}

async function project(tx: Tx, stories: Story[], issues: Issue[]) {
  const names = [...new Set([...stories.flatMap(storyPictureNames), ...issues.flatMap(issueMedia)])];
  const coverPages = issues.flatMap(({ liveFileId, liveCoverPage }) =>
    liveFileId === null ? [] : [{ fileId: liveFileId, pageNumber: liveCoverPage ?? 1 }]);
  const [assets, issueRevisions, covers] = await Promise.all([
    names.length ? tx.mediaAsset.findMany({ where: { name: { in: names }, kind: "IMAGE" } }) : [],
    issues.length ? tx.distributionChange.groupBy({ by: ["objectId", "action"], _max: { id: true }, where: {
      kind: "ISSUE", issueRevision: true, objectId: { in: issues.map(({ id }) => id) },
    } }) : [],
    coverPages.length ? tx.editionPage.findMany({
      where: { OR: coverPages, state: "READY", file: {
        kind: { in: ["PDF", "BUNDLE"] }, state: "READY", publicBlockedAt: null,
        OR: [{ validation: null }, { validation: "VALIDATED", publicPdf: true }],
      } },
      select: { fileId: true },
    }) : [],
  ]);
  const clearedCovers = new Set(covers.map(({ fileId }) => fileId));
  const corrections = new Set<number>();
  const revisions = new Map<number, bigint>();
  for (const { objectId, action, _max: { id } } of issueRevisions) {
    if (action === "UPDATE") corrections.add(objectId);
    if (id !== null && id > (revisions.get(objectId) ?? 0n)) revisions.set(objectId, id);
  }
  const now = clock.now();
  const cleared = (url: string, expiresAt: Date | null) => ({ url: absolute(url), rights: "CLEARED" as const, expiresAt: iso(expiresAt) });
  const pictures = new Map(assets.flatMap((asset) => {
    const picture = publicAsset(asset, now);
    return picture ? [[asset.name, cleared(picture.url, asset.rightsExpiresAt)] as const] : [];
  }));
  const media = (names: string[]) => names.flatMap((name) => pictures.get(name) ?? []);
  return [
    ...stories.map((row) => ({
      id: row.id, kind: "STORY" as const, status: "LIVE" as const, title: row.title, summary: row.excerpt,
      canonicalUrl: absolute(`/articles/${encodeURIComponent(row.slug)}`), publishedAt: iso(row.releasedAt),
      revision: row.liveRevisionId, corrected: !!row.correctionNote, media: media(storyPictureNames(row)),
      classification: {
        regions: ascending(row.regions.map(({ regionId }) => regionId)),
        communities: ascending(row.communities.map(({ communityId }) => communityId)),
        categories: ascending(row.categories.map(({ categoryId }) => categoryId)),
        tags: ascending(row.tags.map(({ id }) => id)),
      },
    })),
    ...issues.map((row) => ({
      id: row.id, kind: "ISSUE" as const, status: "LIVE" as const, title: row.title, summary: row.description,
      canonicalUrl: absolute(`/digital-paper/${encodeURIComponent(row.slug)}`), publishedAt: iso(row.releasedAt),
      startDate: iso(row.startDate), endDate: iso(row.endDate), issueNo: row.issueNo, corrected: corrections.has(row.id),
      revision: revisions.get(row.id)?.toString() ?? null,
      classification: { special: row.special },
      media: row.liveFileId !== null && clearedCovers.has(row.liveFileId)
        ? [cleared(`/api/editions/${encodeURIComponent(row.slug)}/cover`, null)]
        : media(issueMedia(row)),
    })),
  ];
}

export function feed(authorization: string | undefined, query: unknown) {
  return prisma.$transaction(async (tx) => {
    const kinds = await tokenKinds(tx, authorization);
    const { cursor, limit } = feedQuery.parse(query);
    const [kind, position] = cursor?.split(":") ?? [];
    const after = Number(position ?? 0);
    const [stories, issues, last] = await Promise.all([
      kinds.includes("STORY") && kind !== "ISSUE"
        ? tx.article.findMany({ where: { ...publicStoryWhere, id: { gt: after } }, select: storySelect, orderBy: { id: "asc" }, take: limit + 1 }) : [],
      kinds.includes("ISSUE")
        ? tx.edition.findMany({ where: { ...publicIssueWhere, id: { gt: kind === "ISSUE" ? after : 0 } },
          select: issueSelect, orderBy: { id: "asc" }, take: limit + 1 }) : [],
      tx.distributionChange.findFirst({ where: { kind: { in: kinds } }, orderBy: { id: "desc" }, select: { id: true } }),
    ]);
    const data = await project(tx, stories.slice(0, limit), issues.slice(0, Math.max(0, limit - stories.length)));
    const end = data[data.length - 1];
    return {
      data, nextCursor: stories.length + issues.length > limit && end ? `${end.kind}:${end.id}` : null,
      changeCursor: String(last?.id ?? 0n),
    };
  }, { isolationLevel: "RepeatableRead" });
}

export function changes(authorization: string | undefined, query: unknown) {
  return prisma.$transaction(async (tx) => {
    const kinds = await tokenKinds(tx, authorization);
    const { cursor, limit } = changesQuery.parse(query);
    const events = await tx.distributionChange.findMany({
      where: { kind: { in: kinds }, id: { gt: BigInt(cursor) } }, orderBy: { id: "asc" }, take: limit + 1,
    });
    const batch = events.slice(0, limit);
    const ids = (kind: DistributionKind) => batch.filter((e) => e.kind === kind && e.action !== "WITHDRAW").map((e) => e.objectId);
    const [stories, issues] = await Promise.all([
      tx.article.findMany({ where: { ...publicStoryWhere, id: { in: ids("STORY") } }, select: storySelect }),
      tx.edition.findMany({ where: { ...publicIssueWhere, id: { in: ids("ISSUE") } }, select: issueSelect }),
    ]);
    const items = new Map((await project(tx, stories, issues)).map((row) => [`${row.kind}:${row.id}`, row]));
    const data = batch.map(({ id, kind, objectId, action, occurredAt }) => {
      const live = action === "WITHDRAW" ? undefined : items.get(`${kind}:${objectId}`);
      return { cursor: String(id), kind, action, occurredAt: occurredAt.toISOString(),
        item: live ?? { id: objectId, status: "WITHDRAWN" as const } };
    });
    return { data, nextCursor: data[data.length - 1]?.cursor ?? cursor, hasMore: events.length > limit };
  }, { isolationLevel: "RepeatableRead" });
}
