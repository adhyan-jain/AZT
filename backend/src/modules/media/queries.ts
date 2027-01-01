import type { MediaAsset, Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { clock } from "@/lib/clock";
import { siteSchemas } from "@/modules/site/schemas";
import { storyAccessWhere } from "@/modules/stories/access";
import { publicStoryWhere } from "@/modules/stories/model";
import type { UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { imageUrl } from "./store";

export const visibleMedia = (now = clock.now()): Prisma.MediaAssetWhereInput => ({
  kind: { not: "EVIDENCE" }, archivedAt: null, revokedAt: null, purgedAt: null,
  OR: [{ rightsExpiresAt: null }, { rightsExpiresAt: { gt: now } }],
});

export function publicAsset(asset: MediaAsset | null, now = clock.now()) {
  if (!asset || asset.kind === "EVIDENCE" || asset.archivedAt || asset.revokedAt || asset.purgedAt || (asset.rightsExpiresAt && asset.rightsExpiresAt <= now)) return null;
  const { name, caption, credit, alt, focalX, focalY } = asset;
  return { url: imageUrl(name), caption, credit, alt, focalX, focalY };
}

export function publicObjectUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value.replace(/&amp;/gi, "&"), "https://allzonetimes.com");
    const protectedQuery = [...url.searchParams.keys()].some((key) =>
      /^(?:x-amz-|x-goog-|awsaccesskeyid$|signature$|sig$|(?:access[_-]?)?token$)/i.test(key));
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !protectedQuery ? value : null;
  } catch {
    return null;
  }
}

const mediaPattern = /\/api\/media\/([0-9a-f-]{36}\.(?:webp|mp4|vtt|pdf))(?![\w.])/g;
export const mediaNames = (value: string) => [...value.matchAll(mediaPattern)].map((match) => match[1]);

export async function blockedMedia(db: Tx, names: string[]) {
  const [assets, versions] = await Promise.all([
    db.mediaAsset.findMany({ where: { name: { in: names }, NOT: visibleMedia() }, select: { name: true } }),
    db.mediaVersion.findMany({ where: { objectName: { in: names } }, select: { objectName: true, assetName: true } }),
  ]);
  return new Set([...assets.map(({ name }) => name),
    ...versions.filter((v) => v.objectName !== v.assetName).map((v) => v.objectName)]);
}

export function managedImageName(url: string | null) {
  if (!url) return null;
  const [name] = mediaNames(url);
  return name?.endsWith(".webp") && url === imageUrl(name) ? name : null;
}

export const storyPictureNames = ({ featuredImage, content }: { featuredImage: string | null; content: string | null }) => {
  const urls = [...(content ?? "").matchAll(/<img\b[^>]*\ssrc=(["'])([^"']+)\1/gi)].map((match) => match[2]);
  return [...new Set([featuredImage, ...urls].map(managedImageName).filter((name) => name !== null))];
};

export async function publicPicture(url: string | null, db: Tx = prisma) {
  const name = managedImageName(url);
  if (!name) return null;
  const asset = await db.mediaAsset.findUnique({ where: { name } });
  return asset?.kind === "IMAGE" ? publicAsset(asset)?.url ?? null : null;
}

export async function filterMedia<T extends { featuredImage?: string | null; content?: string | null }>(
  rows: T[], isPublic: (row: T) => boolean = () => true,
): Promise<T[]> {
  const names = [...new Set(rows.filter(isPublic).flatMap(({ featuredImage, content }) => mediaNames(`${featuredImage ?? ""} ${content ?? ""}`)))];
  const blocked = names.length ? await blockedMedia(prisma, names) : new Set<string>();
  return rows.map((row) => isPublic(row) ? ({
    ...row,
    featuredImage: mediaNames(row.featuredImage ?? "").some((name) => blocked.has(name))
      ? null : publicObjectUrl(row.featuredImage),
    content: row.content?.replace(/<img\b[^>]*>|<a\b[^>]*>/gi, (tag) => {
      const url = /\s(?:src|href)=(["'])(.*?)\1/i.exec(tag)?.[2];
      const protectedUrl = url && !/^(?:mailto|tel):/i.test(url) && !publicObjectUrl(url);
      return mediaNames(tag).some((name) => blocked.has(name)) || protectedUrl
        ? (/^<a\b/i.test(tag) ? "<a>" : "") : tag;
    })
      .replace(mediaPattern, (url, name: string) => blocked.has(name) ? "" : url) ?? row.content,
  }) : row);
}

export async function siteMediaUse(name: string, publicOnly: boolean) {
  const url = imageUrl(name);
  const now = clock.now();
  const live = { state: "LIVE" as const, activateAt: { lte: now }, OR: [{ deactivateAt: null }, { deactivateAt: { gt: now } }] };
  const gallery = publicOnly ? { state: "PUBLISHED" as const, OR: [{ collectionSlug: null }, { collection: { hidden: false } }] } : {};
  const published = publicOnly ? { state: "PUBLISHED" as const } : {};
  const confirmed = publicOnly ? { confirmedAt: { not: null }, confirmedBy: { not: null } } : {};
  const [pages, galleries, videos, timeline, team] = await Promise.all([
    prisma.siteRevision.findMany({
      where: publicOnly ? live : {},
      select: { pageSlug: true, documentKey: true, payload: true, version: true },
    }),
    prisma.gallery.findMany({ where: { ...gallery, AND: [{ OR: [{ coverName: name }, { items: { some: { assetName: name } } }] }] }, select: { slug: true, title: true } }),
    prisma.videoItem.findMany({ where: { ...published, OR: [{ fileName: name }, { posterName: name }, { subtitlesName: name }] }, select: { slug: true, title: true } }),
    prisma.timelineEntry.findMany({
      where: { ...confirmed, OR: [{ pictureName: name }, ...(!publicOnly ? [{ evidenceName: name }] : [])] }, select: { id: true, title: true },
    }),
    prisma.teamMember.findMany({ where: { ...confirmed, photoName: name }, select: { id: true, name: true } }),
  ]);
  const circleUse = pages.flatMap((revision) => {
    if (revision.documentKey !== "home") return [];
    const home = siteSchemas.home.safeParse(revision.payload);
    if (!home.success) return [];
    const circles = home.data.stories.filter(({ cover, hidden }) => cover === name && (!publicOnly || !hidden));
    return circles.length ? [{ revision, ids: circles.flatMap(({ storyIds }) => storyIds) }] : [];
  });
  const ids = [...new Set(circleUse.flatMap((use) => use.ids))];
  const liveStories = publicOnly && ids.length ? await prisma.article.findMany({
    where: { ...publicStoryWhere, id: { in: ids } }, select: { id: true },
  }) : [];
  const liveIds = new Set(liveStories.map(({ id }) => id));
  const circleRevisions = new Set(circleUse.filter((use) => !publicOnly || use.ids.some((id) => liveIds.has(id))).map(({ revision }) => revision));
  return {
    revisions: pages.filter((revision) => {
      if (circleRevisions.has(revision)) return true;
      const { payload } = revision;
      if (!payload || Array.isArray(payload) || typeof payload !== "object") return false;
      const seo = payload.seo;
      return payload.picture === name || (!!seo && typeof seo === "object" && !Array.isArray(seo) && seo.picture === name)
        || [payload.body, payload.details].some((body) => typeof body === "string" && body.includes(url));
    }).map(({ pageSlug, documentKey, version }) => ({ pageSlug, documentKey, version })),
    galleries, videos, timeline, team,
  };
}

export async function mediaUsage(name: string, actor: UserActor) {
  const url = imageUrl(name);
  const reference = { OR: [{ featuredImage: url }, { content: { contains: url } }] };
  const where = { OR: [reference, { revisions: { some: reference } }] };
  const [site, [stories, storyCount]] = await Promise.all([
    siteMediaUse(name, false),
    prisma.$transaction([
      prisma.article.findMany({
        where: { AND: [where, storyAccessWhere(actor), {
          OR: [{ deletedAt: null }, storyAccessWhere(actor, ["draft.edit", "article.purge"])],
        }] },
        select: { id: true, slug: true, title: true },
      }),
      prisma.article.count({ where }),
    ], { isolationLevel: "RepeatableRead" }),
  ]);
  return { ...site, stories, hiddenStoryCount: storyCount - stories.length };
}

export function staffAsset<T extends MediaAsset>(asset: T) {
  const { objectName: _objectName, ...data } = asset;
  return { ...data, url: imageUrl(asset.name) };
}
