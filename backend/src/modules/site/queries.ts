import type { Prisma, SiteRevision } from "@/generated/prisma/client";
import type { z } from "zod";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { filterMedia, publicAsset, visibleMedia } from "@/modules/media/queries";
import { publicStoryWhere } from "@/modules/stories/model";
import prisma from "@/utils/prisma";
import { liveRevision, parsePayload, type Target } from "./revisions";
import { pagePayload, siteSchemas, type Kind } from "./schemas";

const names = { select: { id: true, slug: true, name: true } } as const;
const collectionLinks = { categories: names, communities: names, regions: names, tags: names };
export const publishedGalleries: Prisma.GalleryWhereInput = {
  state: "PUBLISHED", OR: [{ collectionSlug: null }, { collection: { hidden: false } }],
};

const contentCache = new Map<number, { expires: number; payload: ReturnType<typeof parsePayload> }>();

function documentPayload(revision: SiteRevision, key: Kind, now: Date) {
  const payload = parsePayload({ documentKey: key }, revision.payload);
  contentCache.set(revision.id, { expires: +now + 30_000, payload });
  return payload;
}

async function clearPicture<T extends { picture: string | null }>(seo: T): Promise<T> {
  const asset = seo.picture ? await prisma.mediaAsset.findUnique({ where: { name: seo.picture } }) : null;
  const picture = asset?.kind === "IMAGE" && publicAsset(asset);
  return { ...seo, picture: picture ? seo.picture : null };
}

async function clearCircleCovers(stories: z.infer<typeof siteSchemas.home>["stories"], now: Date) {
  const names = stories.flatMap(({ cover }) => cover ? [cover] : []);
  if (!names.length) return stories;
  const assets = await prisma.mediaAsset.findMany({
    where: { ...visibleMedia(now), kind: "IMAGE", name: { in: names } }, select: { name: true },
  });
  const available = new Set(assets.map(({ name }) => name));
  return stories.map((story) => story.cover && !available.has(story.cover) ? { ...story, cover: null } : story);
}

async function publicHome(payload: unknown, now: Date) {
  const home = siteSchemas.home.parse(payload);
  const circles = home.stories.filter(({ hidden, storyIds }) => !hidden && storyIds.length);
  if (!circles.length) return { ...home, stories: [] };
  const ids = [...new Set(circles.flatMap(({ storyIds }) => storyIds))];
  const live = await prisma.article.findMany({ where: { ...publicStoryWhere, id: { in: ids } }, select: { id: true } });
  const liveIds = new Set(live.map(({ id }) => id));
  const stories = circles.map((circle) => ({ ...circle, storyIds: circle.storyIds.filter((id) => liveIds.has(id)) }));
  return { ...home, stories: await clearCircleCovers(stories.filter(({ storyIds }) => storyIds.length), now) };
}

export async function siteContent() {
  const now = clock.now();
  const heads = await prisma.siteRevision.findMany({
    where: { documentKey: { not: null }, ...liveRevision(now) },
    select: { id: true, documentKey: true, version: true, authorId: true },
  });
  for (const [id, cached] of contentCache) if (cached.expires <= +now) contentCache.delete(id);
  const cached = new Map(heads.map(({ id }) => [id, contentCache.get(id)?.payload]));
  const misses = heads.filter(({ id }) => !cached.get(id));
  if (misses.length) {
    const rows = await prisma.siteRevision.findMany({ where: { id: { in: misses.map(({ id }) => id) } } });
    for (const row of rows) cached.set(row.id, documentPayload(row, row.documentKey!, now));
  }
  const home = heads.find((row) => row.documentKey === "home");
  const payloads = Object.fromEntries(heads.map((row) => [row.documentKey, cached.get(row.id)]));
  const seo = payloads.seo && await clearPicture(siteSchemas.seo.parse(payloads.seo));
  const notice = payloads.notice && siteSchemas.notice.parse(payloads.notice);
  const publication = payloads.publication && siteSchemas.publication.parse(payloads.publication);
  const [filtered] = publication ? await filterMedia([{ content: publication.details }]) : [];
  return {
    ...payloads, home: payloads.home && await publicHome(payloads.home, now),
    asOf: +now, homeIsDefault: home?.version === 1 && home.authorId === null, seo,
    publication: publication && { ...publication, details: filtered?.content ?? "" },
    notice: notice?.text && (!notice.start || +new Date(notice.start) <= +now) && (!notice.end || +new Date(notice.end) > +now) ? notice : null,
  };
}

export async function publicPage(slug: string) {
  const revision = await prisma.siteRevision.findFirst({ where: { pageSlug: slug, ...liveRevision() } });
  if (!revision) throw new ApiError("NOT_FOUND");
  const { title, body, seo } = pagePayload.parse(revision.payload);
  const [[filtered], picture] = await Promise.all([filterMedia([{ content: body }]), clearPicture(seo)]);
  return { slug, title, body: filtered.content, seo: picture };
}

export const publicCollections = () => prisma.collection.findMany({ where: { hidden: false }, include: collectionLinks, orderBy: [{ order: "asc" }, { slug: "asc" }] });

export async function publicCollection(slug: string) {
  const row = await prisma.collection.findFirst({ where: { slug, hidden: false }, include: collectionLinks });
  if (!row) throw new ApiError("NOT_FOUND");
  return row;
}

const galleryInclude = { cover: true, items: { orderBy: { order: "asc" as const }, include: { asset: true } } };
function galleryView(row: Prisma.GalleryGetPayload<{ include: typeof galleryInclude }>) {
  const items = row.items.flatMap(({ asset, caption }) => {
    const picture = publicAsset(asset);
    return picture ? [{ ...picture, caption: caption || picture.caption }] : [];
  });
  return { slug: row.slug, title: row.title, collectionSlug: row.collectionSlug, cover: publicAsset(row.cover) ?? items[0] ?? null, items };
}

export async function publicGalleries(collectionSlug?: string, limit?: number) {
  return (await prisma.gallery.findMany({ where: { ...publishedGalleries, collectionSlug }, include: galleryInclude, orderBy: { slug: "asc" }, take: limit }))
    .map(galleryView).map(({ items: _items, ...gallery }) => gallery);
}

export async function publicGallery(slug: string) {
  const row = await prisma.gallery.findFirst({ where: { ...publishedGalleries, slug }, include: galleryInclude });
  if (!row) throw new ApiError("NOT_FOUND");
  return galleryView(row);
}

export async function publicVideos(limit?: number) {
  const rows = await prisma.videoItem.findMany({
    where: { state: "PUBLISHED" }, include: { poster: true, file: true, subtitles: true }, orderBy: { slug: "asc" },
  });
  return rows.flatMap(({ slug, title, youtubeId, poster, file, subtitles }) => {
    const source = publicAsset(file)?.url ?? null;
    const image = publicAsset(poster);
    return youtubeId || (source && image)
      ? [{ slug, title, youtubeId, source, poster: image, subtitles: publicAsset(subtitles)?.url ?? null }]
      : [];
  }).slice(0, limit);
}

export async function publicTimeline(limit?: number) {
  const rows = await prisma.timelineEntry.findMany({ where: { confirmedAt: { not: null }, confirmedBy: { not: null } },
    select: { id: true, title: true, date: true, text: true, picture: true }, orderBy: [{ date: "asc" }, { id: "asc" }], take: limit });
  return rows.map(({ picture, ...row }) => ({ ...row, picture: publicAsset(picture) }));
}

export async function publicTeam() {
  const rows = await prisma.teamMember.findMany({ where: { confirmedAt: { not: null }, confirmedBy: { not: null } },
    select: { id: true, name: true, role: true, bio: true, from: true, to: true, photo: true }, orderBy: [{ order: "asc" }, { id: "asc" }] });
  return rows.map(({ photo, ...row }) => ({ ...row, photo: publicAsset(photo) }));
}

export const deskKinds = ["collections", "galleries", "videos", "timeline", "team", "tags"] as const;
export type DeskKind = typeof deskKinds[number];

export function deskRecords(kind: DeskKind, q: string, page: number) {
  const paging = { skip: (page - 1) * 30, take: 31 };
  const contains = { contains: q, mode: "insensitive" as const };
  switch (kind) {
    case "collections": return prisma.collection.findMany({ ...paging, where: { label: contains }, include: collectionLinks, orderBy: [{ order: "asc" }, { slug: "asc" }] });
    case "galleries": return prisma.gallery.findMany({ ...paging, where: { title: contains }, include: { items: { orderBy: { order: "asc" } } }, orderBy: { slug: "asc" } });
    case "videos": return prisma.videoItem.findMany({ ...paging, where: { title: contains }, orderBy: { slug: "asc" } });
    case "timeline": return prisma.timelineEntry.findMany({ ...paging, where: { title: contains }, orderBy: [{ date: "asc" }, { id: "asc" }] });
    case "team": return prisma.teamMember.findMany({ ...paging, where: { name: contains }, orderBy: [{ order: "asc" }, { id: "asc" }] });
    case "tags": return prisma.tag.findMany({ ...paging, where: { name: contains }, orderBy: { slug: "asc" } });
  }
}

export async function listPages(q: string) {
  return prisma.staticPage.findMany({ where: { slug: { contains: q, mode: "insensitive" } },
    select: { slug: true, revisions: { orderBy: { version: "desc" }, take: 1, select: { state: true, payload: true } } },
    orderBy: { slug: "asc" } });
}

export async function preview(target: Target, payload: unknown) {
  if ("documentKey" in target && target.documentKey === "home") {
    const home = siteSchemas.home.parse(payload);
    return { ...home, stories: await clearCircleCovers(home.stories, clock.now()) };
  }
  return parsePayload(target, payload);
}
