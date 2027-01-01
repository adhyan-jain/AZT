import { publicStoryWhere } from "@/modules/stories/model";
import type { Prisma } from "@/generated/prisma/client";
import { assertCan } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { ENTRY_TRANSITIONS } from "@/lib/machines/entry";
import { can, type UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { localMidnight } from "./dates";
import {
  assetUrl, authenticateEntry, canManage, entryBlock, eventRelations, hasResult, hasSpace, managedEvents,
  nextWaitlisted, occupancy, photoConsent, publicEvent, receipt, registrationBlock, resultConsent, scopedResource, staffAssetUrl,
} from "./model";
import * as schema from "./schemas";

const baseSelect = {
  slug: true, kind: true, state: true, title: true, summary: true, venue: true, address: true,
  organiser: true, startsAt: true, endsAt: true, allDay: true, publicNote: true, coverAssetId: true,
} satisfies Prisma.EventSelect;

function base(event: Prisma.EventGetPayload<{ select: typeof baseSelect }>) {
  const { coverAssetId, ...fields } = event;
  return { ...fields, coverUrl: coverAssetId && assetUrl(event.slug, coverAssetId) };
}

function period(time: "upcoming" | "past"): Prisma.EventWhereInput {
  const now = clock.now();
  const ongoing: Prisma.EventWhereInput = {
    state: { not: "COMPLETED" },
    OR: [
      { allDay: true, endsAt: { gte: localMidnight(now) } },
      { allDay: true, endsAt: null, startsAt: { gte: localMidnight(now) } },
      { allDay: false, endsAt: { gte: now } },
      { allDay: false, endsAt: null, startsAt: { gte: now } },
    ],
  };
  return time === "upcoming" ? ongoing : { NOT: ongoing };
}

export async function listPublic(query: unknown) {
  const { kind, community, region, time, page, limit } = schema.eventList.parse(query);
  const where: Prisma.EventWhereInput = {
    AND: [publicEvent, period(time)], kind,
    communities: community ? { some: { slug: community } } : undefined,
    regions: region ? { some: { slug: region } } : undefined,
  };
  const [rows, total] = await prisma.$transaction([
    prisma.event.findMany({
      where, select: baseSelect, skip: (page - 1) * limit, take: limit,
      orderBy: [{ startsAt: time === "past" ? "desc" : "asc" }, { id: "asc" }],
    }),
    prisma.event.count({ where }),
  ]);
  return { data: rows.map(base), total, page, limit };
}

export async function eventBySlug(slug: string) {
  const event = await prisma.event.findFirst({ where: { ...publicEvent, slug } });
  if (!event) throw new ApiError("NOT_FOUND");
  return event;
}

const approvedPhoto = (): Prisma.EventPhotoWhereInput => ({
  cleared: true, entries: { every: photoConsent() },
});

export async function detailPublic(slug: string) {
  const event = await prisma.event.findFirst({
    where: { ...publicEvent, slug },
    include: {
      ...eventRelations,
      story: { where: publicStoryWhere, select: { id: true, slug: true, title: true } },
      entries: {
        where: {
          AND: [hasResult, resultConsent()],
          resultCleared: true,
          event: { ...publicEvent, resultsApprovedAt: { not: null } },
        },
        orderBy: [{ resultRank: "asc" }, { id: "asc" }],
        select: { participantName: true, ageBand: { select: { label: true } }, resultRank: true, locality: true },
      },
      photos: {
        where: { ...approvedPhoto(), event: { ...publicEvent, galleryApprovedAt: { not: null } } },
        orderBy: [{ order: "asc" }, { id: "asc" }],
        select: { assetId: true, caption: true, credit: true, altText: true },
      },
    },
  });
  if (!event) throw new ApiError("NOT_FOUND");
  const used = await occupancy(prisma, event.id);
  const seatsLeft = event.capacity === null ? null : Math.max(0, event.capacity - used.total);
  const blocked = registrationBlock(event)
    ?? (!event.waitlistEnabled && seatsLeft === 0 ? "सभी सीटें भर गई हैं" : undefined);
  return {
    ...base(event),
    body: event.body,
    mapUrl: event.mapUrl,
    rules: event.rules,
    contact: event.contact,
    registration: {
      open: !blocked, reason: blocked ?? null, opensAt: event.registrationOpensAt, closesAt: event.registrationClosesAt,
      waitlistEnabled: event.waitlistEnabled, ...(seatsLeft === null ? {} : { seatsLeft }),
    },
    communities: event.communities.map(({ name, slug }) => ({ name, slug })),
    regions: event.regions.map(({ name, slug }) => ({ name, slug })),
    story: event.story,
    ageBands: event.ageBands.map(({ id, label, minAge, maxAge, capacity }) => ({
      label, minAge, maxAge, ...(capacity === null ? {} : { seatsLeft: Math.max(0, capacity - (used.byBand.get(id) ?? 0)) }),
    })),
    results: event.entries.map(({ participantName, ageBand, resultRank, locality }) => ({
      name: participantName, ageBand: ageBand?.label ?? null, rank: resultRank, locality,
    })),
    gallery: event.photos.map(({ assetId, ...photo }) => ({ ...photo, url: assetUrl(event.slug, assetId) })),
  };
}

export function lookup(body: unknown) {
  return authenticateEntry(prisma, schema.credentialInput(body)).then(receipt);
}

export async function listStaff(actor: UserActor, query: unknown) {
  const { time, kind, state, deleted, q, page, limit } = schema.adminList.parse(query);
  const where: Prisma.EventWhereInput = {
    AND: [managedEvents(actor), ...(time ? [period(time)] : [])],
    state, kind, deletedAt: deleted === "true" ? { not: null } : null,
    OR: q ? [ { title: { contains: q, mode: "insensitive" } }, { venue: { contains: q, mode: "insensitive" } } ] : undefined,
  };
  const [data, total] = await prisma.$transaction([
    prisma.event.findMany({
      where, skip: (page - 1) * limit, take: limit, orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      select: { ...baseSelect, id: true, version: true, deletedAt: true, _count: { select: { entries: true } } },
    }),
    prisma.event.count({ where }),
  ]);
  return { data, total, page, limit };
}

export async function detailStaff(actor: UserActor, id: number) {
  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      ...eventRelations,
      entries: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        omit: { codeHash: true, identityName: true },
      },
      photos: { orderBy: [{ order: "asc" }, { id: "asc" }], include: { entries: { select: { id: true } } } },
    },
  });
  if (!event || !canManage(actor, event)) throw new ApiError("NOT_FOUND");
  const used = await occupancy(prisma, id);
  return {
    ...event,
    coverUrl: event.coverAssetId && staffAssetUrl(id, event.coverAssetId),
    mediaUploadAllowed: can(actor, "media.upload", scopedResource(event)).allowed,
    nextWaitlisted: await nextWaitlisted(prisma, event, used),
    entries: event.entries.map((entry) => ({
      ...entry,
      transitionTargets: ENTRY_TRANSITIONS[entry.state],
      actions: Object.fromEntries(Object.keys(ENTRY_TRANSITIONS).map((key) => {
        const to = key as keyof typeof ENTRY_TRANSITIONS;
        return [to, entryBlock(event, entry, to, hasSpace(event, used, entry.ageBandId)) ?? null];
      })),
    })),
    photos: event.photos.map(({ entries, ...photo }) => ({
      ...photo, entryIds: entries.map(({ id }) => id), url: staffAssetUrl(id, photo.assetId),
    })),
  };
}

export async function publicMedia(slug: string, assetId: string) {
  const asset = await prisma.eventAsset.findFirst({
    where: {
      id: assetId, event: { ...publicEvent, slug },
      OR: [
        { kind: "COVER", coverOf: { ...publicEvent, slug } },
        { kind: "GALLERY", photo: { ...approvedPhoto(), event: { ...publicEvent, slug, galleryApprovedAt: { not: null } } } },
      ],
    },
    select: { id: true },
  });
  if (!asset) throw new ApiError("NOT_FOUND");
  return asset.id;
}

export async function authoriseUpload(actor: UserActor, id: number) {
  const event = await prisma.event.findUnique({
    where: { id }, select: { deletedAt: true, communities: true, regions: true },
  });
  if (!event || !canManage(actor, event)) throw new ApiError("NOT_FOUND");
  if (event.deletedAt) throw new ApiError("BLOCKED", undefined, "तस्वीर जोड़ने से पहले कार्यक्रम वापस लाएँ");
  assertCan(actor, "media.upload", scopedResource(event));
}

export async function staffMedia(actor: UserActor, eventId: number, assetId: string) {
  const asset = await prisma.eventAsset.findFirst({
    where: { id: assetId, eventId },
    select: { id: true, event: { select: { communities: { select: { id: true } }, regions: { select: { id: true } } } } },
  });
  if (!asset || !canManage(actor, asset.event)) throw new ApiError("NOT_FOUND");
  return asset.id;
}

export function attendanceCsv(entries: {
  participantName: string; phone: string | null; email: string | null; locality: string;
  state: string; ageBand: { label: string } | null; guardianName: string | null; guardianPhone: string | null;
}[]) {
  const field = (value: string | null | undefined) => {
    const text = value ?? "";
    const safe = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = entries.map((entry) => [
    entry.participantName, entry.ageBand?.label, entry.phone, entry.email, entry.locality,
    entry.guardianName, entry.guardianPhone, entry.state === "ATTENDED" ? "उपस्थित" : "स्वीकृत",
  ]);
  return "\ufeff" + [
    ["नाम", "उम्र वर्ग", "फ़ोन", "ईमेल", "इलाका", "अभिभावक", "अभिभावक का फ़ोन", "स्थिति"],
    ...rows,
  ].map((row) => row.map(field).join(",")).join("\r\n") + "\r\n";
}
