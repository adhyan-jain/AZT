import { timingSafeEqual } from "node:crypto";
import type { Event, EventEntry, Prisma } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import type { Tx } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { ENTRY_TRANSITIONS } from "@/lib/machines/entry";
import { can, grantedBy, isLive, type UserActor } from "@/policy";
import { ageOnEventDate, eventDate } from "./dates";
import { badCredentials } from "./schemas";

export const publicStates = ["PUBLISHED", "POSTPONED", "CANCELLED", "COMPLETED"] as const;
export const publicEvent: Prisma.EventWhereInput = { deletedAt: null, state: { in: [...publicStates] } };
export const eventRelations = {
  ageBands: { orderBy: [{ minAge: "asc" }, { id: "asc" }] },
  communities: { select: { id: true, name: true, slug: true } },
  regions: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.EventInclude;

export const isPublic = (event: Event) =>
  event.deletedAt === null && publicStates.some((state) => event.state === state);

export const scopedResource = (event: { communities: { id: number }[]; regions: { id: number }[] }) => ({
  communityIds: event.communities.map(({ id }) => id),
  regionIds: event.regions.map(({ id }) => id),
});

export const canManage = (actor: UserActor, event: Parameters<typeof scopedResource>[0]) =>
  can(actor, "event.manage", scopedResource(event)).allowed;

export function managedEvents(actor: UserActor): Prisma.EventWhereInput {
  if (actor.status !== "ACTIVE" || actor.mfaPending) throw new ApiError("FORBIDDEN");
  if (actor.role === "ADMIN") return {};
  const grants = actor.grants.filter((grant) =>
    isLive(grant, clock.now()) && grantedBy(grant).some(({ permission }) => permission === "event.manage"));
  if (grants.some(({ effect, scopeType }) => effect === "DENY" && scopeType === "GLOBAL")) throw new ApiError("FORBIDDEN");
  const scoped = (effect: "ALLOW" | "DENY") => grants.flatMap<Prisma.EventWhereInput>(({ scopeType, scopeId, effect: actual }) => {
    if (effect !== actual || !scopeId || !/^[1-9]\d{0,9}$/.test(scopeId) || Number(scopeId) > 2147483647) return [];
    const some = { id: Number(scopeId) };
    if (scopeType === "COMMUNITY") return [{ communities: { some } }];
    if (scopeType === "REGION") return [{ regions: { some } }];
    return [];
  });
  const OR = scoped("ALLOW");
  const NOT = scoped("DENY");
  if (can(actor, "event.manage").allowed) return { NOT };
  if (!OR.length) throw new ApiError("FORBIDDEN");
  return { OR, NOT };
}

export async function lockEvent(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${id} FOR UPDATE`;
  const event = await tx.event.findUnique({ where: { id }, include: eventRelations });
  if (!event) throw new ApiError("NOT_FOUND");
  return event;
}
export type LockedEvent = Awaited<ReturnType<typeof lockEvent>>;

export function assertVersion(currentVersion: number, expectedVersion: number) {
  if (currentVersion !== expectedVersion) {
    throw new ApiError("CONFLICT", "Reload the current version", "नए बदलाव देखने के लिए पेज फिर खोलें", { currentVersion });
  }
}

export const occupiedStates = ["ACCEPTED", "ATTENDED"] as const;

export async function occupancy(tx: Tx, eventId: number) {
  const groups = await tx.eventEntry.groupBy({
    by: ["ageBandId"], where: { eventId, state: { in: [...occupiedStates] } }, _count: { _all: true },
  });
  return {
    total: groups.reduce((count, group) => count + group._count._all, 0),
    byBand: new Map(groups.map((group) => [group.ageBandId, group._count._all])),
  };
}
type Occupancy = Awaited<ReturnType<typeof occupancy>>;

export const hasSpace = (event: Pick<LockedEvent, "capacity" | "ageBands">, used: Occupancy, ageBandId: number | null) => {
  const band = event.ageBands.find(({ id }) => id === ageBandId);
  return (event.capacity === null || used.total < event.capacity)
    && (band?.capacity == null || (used.byBand.get(ageBandId) ?? 0) < band.capacity);
};

export const visibleEntries: Prisma.EventEntryWhereInput = {
  redactedAt: null, duplicateOfId: null, state: { in: [...occupiedStates] },
  OR: [{ isMinor: false }, { guardianConsentAt: { not: null }, guardianConsentVersion: { not: null } }],
};
const unexpiredPublicationConsent = (now: Date): Prisma.EventEntryWhereInput => ({
  OR: [
    { publicationConsentVersion: { not: null }, publicationConsentExpiresAt: { gt: now } },
    { isMinor: false, publicationConsentVersion: null, publicationConsentExpiresAt: null },
  ],
});
export const resultConsent = (now = clock.now()): Prisma.EventEntryWhereInput => ({
  ...visibleEntries, publishResultConsentAt: { not: null, lte: now }, resultConsentRevokedAt: null,
  AND: [unexpiredPublicationConsent(now)],
});
export const photoConsent = (now = clock.now()): Prisma.EventEntryWhereInput => ({
  ...visibleEntries, publishPhotoConsentAt: { not: null, lte: now }, photoConsentRevokedAt: null,
  AND: [unexpiredPublicationConsent(now)],
});
export const hasResult: Prisma.EventEntryWhereInput = { OR: [{ resultRank: { not: null } }, { resultText: { not: null } }] };

export function registrationBlock(event: Event, now = clock.now()) {
  if (event.state !== "PUBLISHED" || !event.registrationOpen) return "पंजीकरण बंद है";
  if (event.registrationOpensAt && now < event.registrationOpensAt) return "पंजीकरण अभी शुरू नहीं हुआ है";
  if (event.registrationClosesAt && now >= event.registrationClosesAt) return "पंजीकरण की समय सीमा बीत गई है";
}

export function entryBlock(event: Event, entry: EventEntry, to: keyof typeof ENTRY_TRANSITIONS, space: boolean) {
  if (entry.redactedAt) return "इस पंजीकरण की निजी जानकारी मिटाई जा चुकी है";
  if (!ENTRY_TRANSITIONS[entry.state].includes(to)) return "मौजूदा स्थिति से यह बदलाव नहीं हो सकता";
  if (to === "ACCEPTED") {
    if (event.state !== "PUBLISHED") return "स्वीकृति के लिए कार्यक्रम प्रकाशित होना चाहिए";
    if (entry.duplicateOfId) return "यह दोहरा पंजीकरण है";
    if (!space) return "इस कार्यक्रम या उम्र वर्ग की सीटें भर गई हैं";
    if (entry.isMinor && (!entry.guardianConsentAt || !entry.guardianConsentVersion)) return "अभिभावक की सहमति चाहिए";
  }
  if (to === "WAITLISTED" && !event.waitlistEnabled) return "प्रतीक्षा सूची चालू करें";
  return undefined;
}

export async function nextWaitlisted(tx: Tx, event: LockedEvent, used: Occupancy) {
  if (event.state !== "PUBLISHED" || (event.capacity !== null && used.total >= event.capacity)) return null;
  const openBands = event.ageBands.filter((band) => hasSpace(event, used, band.id)).map(({ id }) => id);
  return tx.eventEntry.findFirst({
    where: {
      eventId: event.id, state: "WAITLISTED", redactedAt: null, duplicateOfId: null,
      OR: [{ ageBandId: null }, { ageBandId: { in: openBands } }],
    },
    orderBy: [{ waitlistedAt: "asc" }, { id: "asc" }],
    select: { id: true, participantName: true },
  });
}

export function validateSchedule(event: Pick<Event, "startsAt" | "endsAt" | "allDay" | "registrationOpensAt" | "registrationClosesAt">) {
  const { startsAt, endsAt, allDay, registrationOpensAt: opens, registrationClosesAt: closes } = event;
  if (endsAt && (allDay ? eventDate(endsAt) < eventDate(startsAt) : endsAt <= startsAt)) {
    return { path: "endsAt", messageHi: "समाप्ति का समय शुरू होने के बाद रखें" };
  }
  if (opens && closes && closes <= opens) {
    return { path: "registrationClosesAt", messageHi: "पंजीकरण बंद होने का समय शुरू होने के बाद रखें" };
  }
}

export const minorOnDate = (entry: Pick<EventEntry, "dateOfBirth" | "isMinor">, startsAt: Date) =>
  entry.dateOfBirth ? ageOnEventDate(entry.dateOfBirth.toISOString().slice(0, 10), startsAt) < 18 : entry.isMinor;

export const receiptSelect = {
  id: true, eventId: true, redactedAt: true, codeHash: true, state: true, publishResultConsentAt: true,
  publishPhotoConsentAt: true, isMinor: true, publicationConsentExpiresAt: true,
  publicationConsentVersion: true,
  resultConsentRevokedAt: true, photoConsentRevokedAt: true, event: { select: { title: true, slug: true } },
} satisfies Prisma.EventEntrySelect;

export async function authenticateEntry(tx: Tx, input: { reference: string; code: string; website?: string }) {
  const entry = await tx.eventEntry.findFirst({
    where: { reference: input.reference, event: publicEvent },
    select: receiptSelect,
  });
  const valid = timingSafeEqual(
    Buffer.from(sha256(input.code), "hex"), Buffer.from(entry?.codeHash ?? "0".repeat(64), "hex"),
  );
  if (!valid || !entry || entry.redactedAt || input.website) {
    throw badCredentials();
  }
  return entry;
}

export function receipt(entry: Prisma.EventEntryGetPayload<{ select: typeof receiptSelect }>) {
  const current = entry.publicationConsentExpiresAt && entry.publicationConsentVersion
    ? entry.publicationConsentExpiresAt > clock.now()
    : !entry.isMinor && !entry.publicationConsentVersion && !entry.publicationConsentExpiresAt;
  return {
    event: entry.event,
    state: entry.state,
    publishResultConsent: current && entry.publishResultConsentAt !== null && !entry.resultConsentRevokedAt,
    publishPhotoConsent: current && entry.publishPhotoConsentAt !== null && !entry.photoConsentRevokedAt,
    canWithdraw: ENTRY_TRANSITIONS[entry.state].includes("WITHDRAWN"),
  };
}

export const assetUrl = (slug: string, assetId: string) => `/api/events/${encodeURIComponent(slug)}/media/${assetId}`;
export const staffAssetUrl = (id: number, assetId: string) => `/api/admin/events/${id}/media/${assetId}`;
export const assetKey = (id: string) => `events/${id}.webp`;

export function redactedEntry(entry: EventEntry, now: Date) {
  const to = ENTRY_TRANSITIONS[entry.state].includes("WITHDRAWN") ? "WITHDRAWN" : entry.state;
  return {
    state: to, participantName: "", identityName: "", reference: `redacted-${entry.id}`, codeHash: "0".repeat(64),
    locality: "", dateOfBirth: null, ageBandId: null, isMinor: false, phone: null, email: null, guardianName: null,
    guardianPhone: null, guardianConsentAt: null, guardianConsentVersion: null, publishResultConsentAt: null,
    publishPhotoConsentAt: null, resultConsentRevokedAt: entry.resultConsentRevokedAt ?? now,
    photoConsentRevokedAt: entry.photoConsentRevokedAt ?? now, note: null, resultRank: null, resultText: null, resultCleared: false, redactedAt: now,
  };
}
