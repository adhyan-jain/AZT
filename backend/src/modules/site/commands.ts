import { z } from "zod";
import { authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { GALLERY_TRANSITIONS } from "@/lib/machines/site";
import { assertTransition } from "@/lib/machines/transition";
import type { GalleryState } from "@/generated/prisma/client";
import type { SessionInfo } from "@/modules/auth/session";
import { visibleMedia } from "@/modules/media/queries";
import type { DeskKind } from "./queries";
import { assertVersion } from "./revisions";
import { collectionInput, galleryInput, tagInput, teamInput, timelineInput, videoInput, youtubeId } from "./schemas";

async function checkMedia(tx: Tx, names: (string | null)[], live: boolean) {
  const values = [...new Set(names.filter((name): name is string => !!name))];
  if (values.length !== await tx.mediaAsset.count({ where: { name: { in: values }, ...(live ? visibleMedia() : { revokedAt: null }) } })) {
    throw new ApiError("BLOCKED", "An attached file is unavailable", "जोड़ी गई फ़ाइल उपलब्ध नहीं है");
  }
}

function checkState(current: GalleryState | undefined, next: GalleryState) {
  if (current && current !== next) assertTransition(GALLERY_TRANSITIONS, current, next);
}

async function saveCollection(tx: Tx, slug: string, body: unknown) {
  const { expectedVersion, categoryIds, regionIds, communityIds, tagIds, ...fields } = collectionInput.parse(body);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`Collection:${slug}`}))`;
  await tx.$queryRaw`SELECT slug FROM "Collection" WHERE slug = ${slug} FOR UPDATE`;
  const current = await tx.collection.findUnique({ where: { slug } });
  assertVersion(current?.version ?? 0, expectedVersion);
  if (current?.type === "GALLERY" && fields.type !== "GALLERY" && await tx.gallery.count({ where: { collectionSlug: slug } })) {
    throw new ApiError("BLOCKED", "This collection contains galleries", "इस संग्रह में गैलरी हैं");
  }
  const where = (ids: number[]) => ids.map((id) => ({ id }));
  const links = { categories: where(categoryIds), communities: where(communityIds), regions: where(regionIds), tags: where(tagIds) };
  return tx.collection.upsert({ where: { slug },
    create: { slug, ...fields, categories: { connect: links.categories }, communities: { connect: links.communities },
      regions: { connect: links.regions }, tags: { connect: links.tags } },
    update: { ...fields, categories: { set: links.categories }, communities: { set: links.communities },
      regions: { set: links.regions }, tags: { set: links.tags }, version: { increment: 1 } },
  });
}

async function saveGallery(tx: Tx, slug: string, body: unknown) {
  const { expectedVersion, items, ...fields } = galleryInput.parse(body);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`Gallery:${slug}`}))`;
  await tx.$queryRaw`SELECT slug FROM "Gallery" WHERE slug = ${slug} FOR UPDATE`;
  const current = await tx.gallery.findUnique({ where: { slug } });
  assertVersion(current?.version ?? 0, expectedVersion);
  checkState(current?.state, fields.state);
  if (fields.collectionSlug) {
    await tx.$queryRaw`SELECT slug FROM "Collection" WHERE slug = ${fields.collectionSlug} FOR SHARE`;
    if (!(await tx.collection.count({ where: { slug: fields.collectionSlug, type: "GALLERY" } }))) {
      throw new ApiError("VALIDATION", undefined, "गैलरी का संग्रह चुनें");
    }
  }
  const live = fields.state === "PUBLISHED";
  if (live && !items.length) throw new ApiError("BLOCKED", undefined, "गैलरी में तस्वीरें जोड़ें");
  await checkMedia(tx, [fields.coverName, ...items.map((item) => item.assetName)], live);
  const entries = items.map((item, order) => ({ ...item, order }));
  return tx.gallery.upsert({ where: { slug }, create: { ...fields, slug, items: { create: entries } },
    update: { ...fields, version: { increment: 1 }, items: { deleteMany: {}, create: entries } } });
}

async function saveVideo(tx: Tx, slug: string, body: unknown) {
  const { expectedVersion, youtube, ...fields } = videoInput.parse(body);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`VideoItem:${slug}`}))`;
  await tx.$queryRaw`SELECT slug FROM "VideoItem" WHERE slug = ${slug} FOR UPDATE`;
  const current = await tx.videoItem.findUnique({ where: { slug } });
  assertVersion(current?.version ?? 0, expectedVersion);
  checkState(current?.state, fields.state);
  await checkMedia(tx, [fields.fileName, fields.posterName, fields.subtitlesName], fields.state === "PUBLISHED");
  const data = { ...fields, youtubeId: youtube ? youtubeId(youtube) : null };
  return tx.videoItem.upsert({ where: { slug }, create: { ...data, slug }, update: { ...data, version: { increment: 1 } } });
}

async function saveTimeline(tx: Tx, actorId: number, key: string, body: unknown) {
  const { expectedVersion, confirmed, ...fields } = timelineInput.parse(body);
  const id = z.coerce.number().int().nonnegative().parse(key);
  if (id) await tx.$queryRaw`SELECT id FROM "TimelineEntry" WHERE id = ${id} FOR UPDATE`;
  const current = id ? await tx.timelineEntry.findUniqueOrThrow({ where: { id } }) : null;
  assertVersion(current?.version ?? 0, expectedVersion);
  await checkMedia(tx, [fields.pictureName], confirmed);
  if (fields.evidenceName && !(await tx.mediaAsset.count({ where: { name: fields.evidenceName, kind: "EVIDENCE", revokedAt: null } }))) {
    throw new ApiError("VALIDATION", undefined, "प्रमाण के लिए निजी PDF चुनें");
  }
  const data = { ...fields, confirmedBy: confirmed ? actorId : null, confirmedAt: confirmed ? clock.now() : null };
  return id ? tx.timelineEntry.update({ where: { id }, data: { ...data, version: { increment: 1 } } }) : tx.timelineEntry.create({ data });
}

async function saveTeam(tx: Tx, actorId: number, key: string, body: unknown) {
  const { expectedVersion, confirmed, ...fields } = teamInput.parse(body);
  const id = z.coerce.number().int().nonnegative().parse(key);
  if (id) await tx.$queryRaw`SELECT id FROM "TeamMember" WHERE id = ${id} FOR UPDATE`;
  const current = id ? await tx.teamMember.findUniqueOrThrow({ where: { id } }) : null;
  assertVersion(current?.version ?? 0, expectedVersion);
  await checkMedia(tx, [fields.photoName], confirmed);
  const data = { ...fields, confirmedBy: confirmed ? actorId : null, confirmedAt: confirmed ? clock.now() : null };
  return id ? tx.teamMember.update({ where: { id }, data: { ...data, version: { increment: 1 } } }) : tx.teamMember.create({ data });
}

async function saveTag(tx: Tx, slug: string, body: unknown) {
  const { name } = tagInput.parse(body);
  return tx.tag.upsert({ where: { slug }, create: { slug, name }, update: { name } });
}

export async function ensureStoryTag(tx: Tx, preferredSlug: string, value: string) {
  const { name } = tagInput.parse({ name: value });
  const existing = await tx.tag.findFirst({
    where: { name }, orderBy: { id: "asc" }, select: { id: true, slug: true },
  });
  if (existing) return { tag: existing, created: false };
  for (let suffix = 1; ; suffix++) {
    const slug = suffix === 1 ? preferredSlug : `${preferredSlug}-${suffix}`;
    const { count } = await tx.tag.createMany({ data: { slug, name }, skipDuplicates: true });
    const tag = await tx.tag.findUniqueOrThrow({ where: { slug }, select: { id: true, slug: true, name: true } });
    if (tag.name === name) return { tag, created: count === 1 };
  }
}

export function saveRecord(session: SessionInfo, kind: DeskKind, key: string, body: unknown, ctx: CommandContext) {
  const action = `site.${kind}.save`;
  return runCommand({
    name: action, actorId: session.user.id, input: { key, body }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "site.manage"),
  }, async (tx) => {
    const result = await (kind === "collections" ? saveCollection(tx, key, body)
      : kind === "galleries" ? saveGallery(tx, key, body)
        : kind === "videos" ? saveVideo(tx, key, body)
          : kind === "timeline" ? saveTimeline(tx, session.user.id, key, body)
            : kind === "team" ? saveTeam(tx, session.user.id, key, body)
              : saveTag(tx, key, body));
    return { result, audit: { action, resourceType: kind, resourceId: "slug" in result ? result.slug : result.id } };
  });
}
