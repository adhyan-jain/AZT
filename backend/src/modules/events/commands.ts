import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma, type EventState } from "@/generated/prisma/client";
import { assertCan } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import { randomToken, sha256 } from "@/lib/crypto";
import { afterDays, retentionDays } from "@/lib/retention";
import { ApiError } from "@/lib/errors";
import { ENTRY_TRANSITIONS } from "@/lib/machines/entry";
import { EVENT_TRANSITIONS } from "@/lib/machines/event";
import { assertTransition } from "@/lib/machines/transition";
import { assertMfaSatisfied } from "@/middleware/auth";
import { reloadSession, type SessionInfo } from "@/modules/auth/session";
import { deleteImage, putImage } from "@/modules/media/store";
import { sanitiseBody } from "@/modules/stories/model";
import { uniqueSlug } from "@/utils/slugify";
import prisma from "@/utils/prisma";
import { ageOnEventDate } from "./dates";
import {
  assetKey, assertVersion, authenticateEntry, canManage, entryBlock, hasResult, hasSpace, isPublic, lockEvent,
  minorOnDate, nextWaitlisted, occupancy, occupiedStates, photoConsent, publicEvent, receipt, receiptSelect,
  redactedEntry, registrationBlock, resultConsent, scopedResource, staffAssetUrl, validateSchedule, type LockedEvent,
} from "./model";
import { attendanceCsv } from "./queries";
import * as schema from "./schemas";

const blocked = (messageHi: string) => new ApiError("BLOCKED", undefined, messageHi);
const clearGallery = { galleryApprovedAt: null, galleryApprovedById: null };
const increment = { increment: 1 };

const eventAudit = (action: string, id: number, diff?: Prisma.InputJsonValue) =>
  ({ action: `event.${action}`, resourceType: "Event", resourceId: id, diff });
const entryAudit = (action: string, id: number, diff?: Prisma.InputJsonValue) =>
  ({ action: `event.entry.${action}`, resourceType: "EventEntry", resourceId: id, diff });
const saved = (event: { id: number; slug: string; version: number; state: EventState }) =>
  ({ id: event.id, slug: event.slug, version: event.version, state: event.state });

type BandInput = NonNullable<z.infer<typeof schema.update>["ageBands"]>;

function validateBands(kind: LockedEvent["kind"], bands: BandInput) {
  if (!bands.length) return;
  if (kind !== "COMPETITION") schema.invalid("ageBands", "उम्र वर्ग केवल प्रतियोगिता में जोड़ें");
  const sorted = [...bands].sort((a, b) => a.minAge - b.minAge);
  if (sorted.some((band, i) => band.minAge > band.maxAge || (i > 0 && band.minAge <= sorted[i - 1].maxAge))) {
    schema.invalid("ageBands", "उम्र वर्गों की सीमाएँ सही रखें और उन्हें अलग रखें");
  }
}

async function updateBands(tx: Tx, event: LockedEvent, kind: LockedEvent["kind"], bands: BandInput) {
  validateBands(kind, bands);
  const known = new Set(event.ageBands.map(({ id }) => id));
  const kept = new Map<number, BandInput[number]>();
  for (const band of bands) {
    if (band.id === undefined) continue;
    if (!known.has(band.id) || kept.has(band.id)) schema.invalid("ageBands", "इसी कार्यक्रम के अलग उम्र वर्ग चुनें");
    kept.set(band.id, band);
  }
  const entries = await tx.eventEntry.findMany({
    where: { eventId: event.id, ageBandId: { not: null } },
    select: { ageBandId: true, dateOfBirth: true },
  });
  for (const entry of entries) {
    const band = kept.get(entry.ageBandId!);
    if (!band) schema.invalid("ageBands", "पंजीकरण वाला उम्र वर्ग नहीं हटा सकते");
    if (entry.dateOfBirth) {
      const age = ageOnEventDate(entry.dateOfBirth.toISOString().slice(0, 10), event.startsAt);
      if (age < band.minAge || age > band.maxAge) schema.invalid("ageBands", "नई सीमा से किसी पंजीकरण का उम्र वर्ग बदल जाएगा");
    }
  }
  const used = await occupancy(tx, event.id);
  for (const [id, band] of kept) {
    if (band.capacity != null && band.capacity < (used.byBand.get(id) ?? 0)) {
      schema.invalid("ageBands", "उम्र वर्ग की सीटें स्वीकृत पंजीकरणों से कम नहीं हो सकतीं");
    }
  }
  const remove = [...known].filter((id) => !kept.has(id));
  if (remove.length) await tx.ageBand.deleteMany({ where: { id: { in: remove } } });
  for (const { id, ...data } of bands) {
    if (id === undefined) await tx.ageBand.create({ data: { ...data, eventId: event.id } });
    else await tx.ageBand.update({ where: { id }, data });
  }
}

function details(input: z.infer<typeof schema.update>) {
  const { expectedVersion: _version, communityIds, regionIds, ageBands, storyId, coverAssetId, body, ...fields } = input;
  return {
    fields: { ...fields, ...(body === undefined ? {} : { body: sanitiseBody(body) ?? "" }) },
    communityIds, regionIds, ageBands, storyId, coverAssetId,
  };
}

const relationIds = (ids: number[]) => ids.map((id) => ({ id }));
const readonlyEvent = (event: LockedEvent) => {
  if (event.deletedAt) throw blocked("बदलाव से पहले कार्यक्रम वापस लाएँ");
};

async function liveActor(tx: Tx, session: SessionInfo) {
  const current = await reloadSession(tx, session);
  assertMfaSatisfied(current);
  return current.actor;
}

async function eventActor(tx: Tx, session: SessionInfo, event: LockedEvent, upload = false) {
  const actor = await liveActor(tx, session);
  if (!canManage(actor, event)) throw new ApiError("NOT_FOUND");
  if (upload) assertCan(actor, "media.upload", scopedResource(event));
  return actor;
}

const authorizeEvent = (session: SessionInfo, id: number, upload = false) => async (tx: Tx) => {
  const event = await lockEvent(tx, id);
  return { actor: await eventActor(tx, session, event, upload), event };
};

function invalidLinkedRecord(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2018", "P2025"].includes(error.code)) {
    throw new ApiError("VALIDATION", "Check the linked records", "जोड़े गए रिकॉर्ड जाँचें");
  }
  throw error;
}

export function createEvent(session: SessionInfo, body: unknown, ctx: CommandContext) {
  return runCommand({
    name: "event.create", actorId: session.actor.id, input: body, ctx,
    authorize: async (tx, replay) => {
      if (!replay) return liveActor(tx, session);
      const { id } = z.object({ id: schema.id }).parse(replay.response);
      return (await authorizeEvent(session, id)(tx)).actor;
    },
  }, async (tx, actor) => {
    const input = schema.create.parse(body);
    const { fields, communityIds, regionIds, ageBands, storyId, coverAssetId } = details({ ...input, expectedVersion: 1 });
    assertCan(actor, "event.manage", { communityIds, regionIds });
    if (coverAssetId) schema.invalid("coverAssetId", "पहले कार्यक्रम सहेजें और फिर तस्वीर जोड़ें");
    validateBands(input.kind, ageBands ?? []);
    if (ageBands?.some(({ id }) => id !== undefined)) schema.invalid("ageBands", "नए उम्र वर्ग में आईडी न दें");
    const problem = validateSchedule({
      startsAt: input.startsAt, endsAt: input.endsAt ?? null, allDay: input.allDay ?? false,
      registrationOpensAt: input.registrationOpensAt ?? null, registrationClosesAt: input.registrationClosesAt ?? null,
    });
    if (problem) schema.invalid(problem.path, problem.messageHi);
    const slug = await uniqueSlug(input.title, "karyakram", async (slug) =>
      slug === "entry" || !!await tx.event.findUnique({ where: { slug }, select: { id: true } }));
    const event = await tx.event.create({
      data: {
        ...fields, kind: input.kind, title: input.title, summary: input.summary, venue: input.venue, address: input.address,
        organiser: input.organiser, startsAt: input.startsAt, body: fields.body ?? "", rules: fields.rules ?? "", slug,
        communities: { connect: relationIds(communityIds ?? []) }, regions: { connect: relationIds(regionIds ?? []) },
        story: storyId ? { connect: { id: storyId } } : undefined,
        ageBands: ageBands ? { create: ageBands } : undefined,
      },
    }).catch(invalidLinkedRecord);
    return { result: saved(event), audit: eventAudit("create", event.id) };
  });
}

export function updateEvent(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  return runCommand({
    name: "event.update", actorId: session.actor.id, input: { id, body }, ctx, authorize: authorizeEvent(session, id),
  }, async (tx, { actor, event }) => {
    const input = schema.update.parse(body);
    readonlyEvent(event);
    assertVersion(event.version, input.expectedVersion);
    const { fields, communityIds, regionIds, ageBands, storyId, coverAssetId } = details(input);
    const scope = scopedResource(event);
    assertCan(actor, "event.manage", { communityIds: communityIds ?? scope.communityIds, regionIds: regionIds ?? scope.regionIds });
    const moved = (fields.startsAt && +fields.startsAt !== +event.startsAt)
      || (fields.endsAt !== undefined && (fields.endsAt?.getTime() ?? null) !== (event.endsAt?.getTime() ?? null))
      || (fields.allDay !== undefined && fields.allDay !== event.allDay);
    if (moved && event.state !== "DRAFT") throw blocked("तारीख बदलने के लिए नई तारीख तय करें");
    const problem = validateSchedule({ ...event, ...fields });
    if (problem) schema.invalid(problem.path, problem.messageHi);
    const kind = fields.kind ?? event.kind;
    if (kind !== event.kind && await tx.eventEntry.count({ where: { eventId: id } })) {
      throw blocked("पंजीकरण आने के बाद कार्यक्रम का प्रकार नहीं बदल सकते");
    }
    if (ageBands !== undefined) await updateBands(tx, event, kind, ageBands);
    else validateBands(kind, event.ageBands);
    if (fields.capacity != null && fields.capacity < (await occupancy(tx, id)).total) {
      schema.invalid("capacity", "सीटें स्वीकृत पंजीकरणों से कम नहीं हो सकतीं");
    }
    if (coverAssetId && !await tx.eventAsset.findFirst({ where: { id: coverAssetId, eventId: id, kind: "COVER" } })) {
      schema.invalid("coverAssetId", "इस कार्यक्रम की मुख्य तस्वीर चुनें");
    }
    const updated = await tx.event.update({
      where: { id },
      data: {
        ...fields, version: increment,
        communities: communityIds && { set: relationIds(communityIds) },
        regions: regionIds && { set: relationIds(regionIds) },
        story: storyId === undefined ? undefined : storyId === null ? { disconnect: true } : { connect: { id: storyId } },
        coverAsset: coverAssetId === undefined ? undefined : coverAssetId === null ? { disconnect: true } : { connect: { id: coverAssetId } },
      },
    }).catch(invalidLinkedRecord);
    return { result: saved(updated), audit: eventAudit("update", id) };
  });
}

type EventAction = z.infer<typeof schema.eventAction>;
const stateActions = { publish: "PUBLISHED", postpone: "POSTPONED", cancel: "CANCELLED", complete: "COMPLETED" } as const;

async function approve(tx: Tx, event: LockedEvent, actorId: number, action: "approve-results" | "approve-gallery") {
  if (!isPublic(event) || event.state === "CANCELLED") throw blocked("स्वीकृति के लिए कार्यक्रम प्रकाशित होना चाहिए");
  const now = clock.now();
  if (action === "approve-results") {
    const where = { eventId: event.id };
    const permitted = resultConsent(now);
    const held = await tx.eventEntry.findMany({ where: { ...where, AND: [hasResult], NOT: permitted }, select: { id: true } });
    await tx.eventEntry.updateMany({ where: { eventId: event.id, resultCleared: true }, data: { resultCleared: false } });
    await tx.eventEntry.updateMany({ where: { ...where, AND: [hasResult, permitted] }, data: { resultCleared: true } });
    return { heldBack: held.map(({ id }) => id), data: { resultsApprovedAt: now, resultsApprovedById: actorId } };
  }
  const permitted = photoConsent(now);
  const held = await tx.eventPhoto.findMany({
    where: { eventId: event.id, entries: { some: { NOT: permitted } } },
    select: { id: true, entries: { where: { NOT: permitted }, select: { id: true } } },
  });
  await tx.eventPhoto.updateMany({ where: { eventId: event.id, cleared: true }, data: { cleared: false } });
  await tx.eventPhoto.updateMany({ where: { eventId: event.id, entries: { every: permitted } }, data: { cleared: true } });
  return {
    heldBack: held.map(({ id, entries }) => ({ photoId: id, entryIds: entries.map((entry) => entry.id) })),
    data: { galleryApprovedAt: now, galleryApprovedById: actorId },
  };
}

async function checkReschedule(tx: Tx, event: LockedEvent, startsAt: Date) {
  const entries = await tx.eventEntry.findMany({
    where: { eventId: event.id, dateOfBirth: { not: null }, state: { notIn: ["DECLINED", "WITHDRAWN"] } },
    select: { id: true, dateOfBirth: true, isMinor: true, guardianConsentAt: true, guardianConsentVersion: true, ageBandId: true },
  });
  for (const entry of entries) {
    const band = event.ageBands.find(({ id }) => id === entry.ageBandId);
    const age = ageOnEventDate(entry.dateOfBirth!.toISOString().slice(0, 10), startsAt);
    if (!band || age < band.minAge || age > band.maxAge) throw blocked("नई तारीख पर किसी पंजीकरण का उम्र वर्ग बदल जाएगा");
    const isMinor = minorOnDate(entry, startsAt);
    if (isMinor && (!entry.guardianConsentAt || !entry.guardianConsentVersion)) {
      throw blocked("नई तारीख पर किसी पंजीकरण के लिए अभिभावक की सहमति चाहिए");
    }
    if (isMinor !== entry.isMinor) await tx.eventEntry.update({ where: { id: entry.id }, data: { isMinor, version: increment } });
  }
}

export function changeEvent(session: SessionInfo, id: number, action: EventAction, body: unknown, ctx: CommandContext) {
  return runCommand({
    name: `event.${action}`, actorId: session.actor.id, input: { id, body }, ctx, authorize: authorizeEvent(session, id),
  }, async (tx, { actor, event }) => {
    const input = (action === "reschedule" ? schema.reschedule : action === "postpone" || action === "cancel"
      ? schema.reason : schema.versioned).parse(body);
    assertVersion(event.version, input.expectedVersion);
    if (action !== "restore") readonlyEvent(event);
    let data: Prisma.EventUncheckedUpdateInput = {};
    let diff: Prisma.InputJsonValue | undefined;
    let heldBack: number[] | { photoId: number; entryIds: number[] }[] | undefined;
    if (action === "delete" || action === "restore") {
      if (await tx.eventEntry.count({ where: { eventId: id } })) throw blocked("पंजीकरण वाले कार्यक्रम को हटा या वापस नहीं ला सकते");
      if (action === "restore" && !event.deletedAt) throw blocked("यह कार्यक्रम हटाया नहीं गया है");
      data = { deletedAt: action === "delete" ? clock.now() : null };
    } else if (action === "open" || action === "close") {
      if (event.state !== "PUBLISHED") throw blocked("पंजीकरण बदलने के लिए कार्यक्रम प्रकाशित होना चाहिए");
      if (action === "open" && event.registrationClosesAt && clock.now() >= event.registrationClosesAt) {
        throw blocked("पंजीकरण की समय सीमा बदलें");
      }
      if (event.registrationOpen === (action === "open")) throw blocked("पंजीकरण की स्थिति पहले से यही है");
      data = { registrationOpen: action === "open" };
    } else if (action === "reschedule") {
      const { startsAt, endsAt, allDay, reason } = schema.reschedule.parse(body);
      if (event.state === "POSTPONED") assertTransition(EVENT_TRANSITIONS, event.state, "PUBLISHED");
      else if (event.state !== "PUBLISHED") throw blocked("प्रकाशित या स्थगित कार्यक्रम की नई तारीख तय करें");
      const problem = validateSchedule({ ...event, startsAt, endsAt, allDay });
      if (problem) schema.invalid(problem.path, problem.messageHi);
      await checkReschedule(tx, event, startsAt);
      data = { startsAt, endsAt, allDay, state: "PUBLISHED", publicNote: reason };
      diff = {
        previousStartsAt: event.startsAt.toISOString(), previousEndsAt: event.endsAt?.toISOString() ?? null,
        startsAt: startsAt.toISOString(), endsAt: endsAt?.toISOString() ?? null,
      };
    } else if (action === "approve-results" || action === "approve-gallery") {
      ({ data, heldBack } = await approve(tx, event, actor.id, action));
    } else {
      const state = stateActions[action];
      assertTransition(EVENT_TRANSITIONS, event.state, state);
      if (action === "publish" && event.state !== "DRAFT") throw blocked("स्थगित कार्यक्रम की नई तारीख तय करें");
      const publicNote = action === "postpone" || action === "cancel" ? schema.reason.parse(input).reason : undefined;
      data = { state, publicNote, registrationOpen: false };
      diff = { from: event.state, to: state };
    }
    const updated = await tx.event.update({ where: { id }, data: { ...data, version: increment } });
    return { result: { ...saved(updated), heldBack }, audit: eventAudit(action, id, diff) };
  });
}

export const guardianConsentVersion = "1";
const publicationConsentVersion = "1";
const publicationExpiry = (event: Pick<LockedEvent, "startsAt" | "endsAt">, minor: boolean) => {
  const days = retentionDays();
  return afterDays(event.endsAt ?? event.startsAt, minor ? days.minors : days.entries);
};
const referenceAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const newReference = () => "AZT-E" + Array.from({ length: 8 }, () => referenceAlphabet[randomInt(referenceAlphabet.length)]).join("");

export function register(slug: string, body: unknown, ctx: CommandContext) {
  return runCommand({ name: "event.entry.register", actorId: 0, input: { slug, body }, ctx, once: true }, async (tx) => {
    const input = schema.register.parse(body);
    assertCan({ type: "anonymous" }, "form.submit");
    if (input.website) throw new ApiError("VALIDATION");
    const match = await tx.event.findFirst({ where: { ...publicEvent, slug }, select: { id: true } });
    if (!match) throw new ApiError("NOT_FOUND");
    const event = await lockEvent(tx, match.id);
    if (!isPublic(event)) throw new ApiError("NOT_FOUND");
    const now = clock.now();
    const unavailable = registrationBlock(event, now);
    if (unavailable) throw blocked(unavailable);
    if (!input.phone && !input.email) schema.invalid("phone", "फ़ोन या ईमेल दें");
    let ageBandId: number | null = null;
    let isMinor: boolean;
    if (event.kind === "COMPETITION" && event.ageBands.length) {
      if (!input.dateOfBirth) schema.invalid("dateOfBirth", "जन्म तारीख दें");
      const age = ageOnEventDate(input.dateOfBirth, event.startsAt);
      if (age < 0 || ageOnEventDate(input.dateOfBirth, now) < 0) schema.invalid("dateOfBirth", "जन्म तारीख सही करें");
      const band = event.ageBands.find(({ minAge, maxAge }) => age >= minAge && age <= maxAge);
      if (!band) schema.invalid("dateOfBirth", "इस उम्र के लिए कोई वर्ग नहीं है");
      ageBandId = band.id;
      isMinor = age < 18;
    } else {
      if (input.dateOfBirth) schema.invalid("dateOfBirth", "इस कार्यक्रम के लिए जन्म तारीख की ज़रूरत नहीं है");
      if (input.isMinor === undefined) schema.invalid("isMinor", "उम्र की पुष्टि करें");
      isMinor = input.isMinor;
    }
    if (isMinor && !input.guardianName) schema.invalid("guardianName", "अभिभावक का नाम दें");
    if (isMinor && !input.guardianPhone) schema.invalid("guardianPhone", "अभिभावक का फ़ोन दें");
    if (isMinor && (!input.guardianConsent || input.guardianConsentVersion !== guardianConsentVersion)) {
      schema.invalid("guardianConsent", "अभिभावक की सहमति दें");
    }
    const identityName = input.participantName.toLowerCase().replace(/\s+/g, " ");
    const contacts = [...(input.phone ? [{ phone: input.phone }] : []), ...(input.email ? [{ email: input.email }] : [])];
    const duplicate = await tx.eventEntry.findFirst({
      where: { eventId: event.id, identityName, OR: contacts }, select: { id: true },
    });
    if (duplicate) throw new ApiError("CONFLICT", "A registration already exists for this participant and contact", "इस नाम और संपर्क से पंजीकरण पहले ही हो चुका है");
    const space = hasSpace(event, await occupancy(tx, event.id), ageBandId);
    if (!space && !event.waitlistEnabled) throw blocked("इस कार्यक्रम या उम्र वर्ग की सीटें भर गई हैं");
    const state = space ? "PENDING" : "WAITLISTED";
    const code = randomToken();
    const data = {
      eventId: event.id, participantName: input.participantName, identityName, codeHash: sha256(code),
      dateOfBirth: input.dateOfBirth ? new Date(`${input.dateOfBirth}T00:00:00Z`) : null,
      ageBandId, phone: input.phone, email: input.email,
      locality: input.locality, isMinor, guardianName: isMinor ? input.guardianName : null,
      guardianPhone: isMinor ? input.guardianPhone : null, guardianConsentAt: isMinor ? now : null,
      guardianConsentVersion: isMinor ? guardianConsentVersion : null, state, waitlistedAt: space ? null : now,
      publishResultConsentAt: input.publishResultConsent ? now : null,
      publishPhotoConsentAt: input.publishPhotoConsent ? now : null,
      ...(input.publishResultConsent || input.publishPhotoConsent ? {
        publicationConsentVersion, publicationConsentExpiresAt: publicationExpiry(event, isMinor),
      } : {}),
    } satisfies Omit<Prisma.EventEntryCreateManyInput, "reference">;
    for (let attempt = 0; attempt < 5; attempt++) {
      const reference = newReference();
      const { count } = await tx.eventEntry.createMany({ data: { ...data, reference }, skipDuplicates: true });
      if (count) {
        const entry = await tx.eventEntry.findUniqueOrThrow({ where: { reference }, select: { id: true } });
        return { result: { reference, code, state }, audit: entryAudit("register", entry.id, { eventId: event.id, state }), auditActorId: null };
      }
    }
    throw new ApiError("INTERNAL");
  });
}

export function changeReceipt(action: "withdraw" | "consent", body: unknown, ctx: CommandContext) {
  return runCommand({
    name: `event.receipt.${action}`, actorId: 0, input: body, ctx, once: true,
    authorize: async (tx) => {
      const input = schema.credentialInput(body);
      assertCan({ type: "anonymous" }, "form.submit");
      const match = await authenticateEntry(tx, input);
      const event = await lockEvent(tx, match.eventId);
      const entry = await authenticateEntry(tx, input);
      return { entry, event };
    },
  }, async (tx, { entry, event }) => {
    let changes: Prisma.EventEntryUncheckedUpdateInput;
    if (action === "withdraw") {
      if (entry.state !== "WITHDRAWN") assertTransition(ENTRY_TRANSITIONS, entry.state, "WITHDRAWN");
      changes = { state: "WITHDRAWN", publishResultConsentAt: null, publishPhotoConsentAt: null, resultCleared: false,
        resultConsentRevokedAt: entry.resultConsentRevokedAt ?? clock.now(), photoConsentRevokedAt: entry.photoConsentRevokedAt ?? clock.now() };
      await tx.eventPhoto.updateMany({ where: { cleared: true, entries: { some: { id: entry.id } } }, data: { cleared: false } });
    } else {
      const consent = schema.consent.parse(body);
      const now = clock.now();
      if (entry.state === "WITHDRAWN" && (consent.publishResultConsent || consent.publishPhotoConsent)) {
        throw blocked("वापस लिए गए पंजीकरण पर सहमति नहीं दे सकते");
      }
      const expiry = publicationExpiry(event, entry.isMinor);
      if ((consent.publishResultConsent || consent.publishPhotoConsent) && expiry <= now) {
        throw blocked("प्रकाशन की सहमति का समय बीत गया है");
      }
      changes = {
        ...(consent.publishResultConsent || consent.publishPhotoConsent ? {
          publicationConsentVersion, publicationConsentExpiresAt: expiry,
        } : {}),
        resultConsentRevokedAt: consent.publishResultConsent ? null : entry.resultConsentRevokedAt ?? now,
        photoConsentRevokedAt: consent.publishPhotoConsent ? null : entry.photoConsentRevokedAt ?? now,
        publishResultConsentAt: consent.publishResultConsent ? entry.publishResultConsentAt ?? now : null,
        publishPhotoConsentAt: consent.publishPhotoConsent ? entry.publishPhotoConsentAt ?? now : null,
        resultCleared: consent.publishResultConsent ? undefined : false,
      };
      if (!consent.publishPhotoConsent) {
        await tx.eventPhoto.updateMany({ where: { cleared: true, entries: { some: { id: entry.id } } }, data: { cleared: false } });
      }
    }
    const updated = await tx.eventEntry.update({ where: { id: entry.id }, data: { ...changes, version: increment }, select: receiptSelect });
    return { result: receipt(updated), audit: entryAudit(action === "withdraw" ? "self-withdraw" : "consent", entry.id), auditActorId: null };
  });
}

type EntryAction = z.infer<typeof schema.entryAction>;
const entryActions = { accept: "ACCEPTED", waitlist: "WAITLISTED", decline: "DECLINED", attend: "ATTENDED", withdraw: "WITHDRAWN" } as const;

export function changeEntry(session: SessionInfo, eventId: number, id: number, action: EntryAction, body: unknown, ctx: CommandContext) {
  return runCommand({
    name: `event.entry.${action}`, actorId: session.actor.id, input: { eventId, id, body }, ctx, authorize: authorizeEvent(session, eventId),
  }, async (tx, { event }) => {
    const input = (action === "duplicate" ? schema.markDuplicate : action === "result" ? schema.setResult : schema.entryChange).parse(body);
    readonlyEvent(event);
    const entry = await tx.eventEntry.findFirst({ where: { id, eventId } });
    if (!entry) throw new ApiError("NOT_FOUND");
    assertVersion(entry.version, input.expectedVersion);
    if (entry.redactedAt) throw blocked("इस पंजीकरण की निजी जानकारी मिटाई जा चुकी है");
    let data: Prisma.EventEntryUncheckedUpdateInput = { note: input.note };
    if (action === "redact") {
      data = redactedEntry(entry, clock.now());
    } else if (action === "duplicate") {
      const { duplicateOfId } = schema.markDuplicate.parse(body);
      const original = duplicateOfId !== id && await tx.eventEntry.findFirst({
        where: { id: duplicateOfId, eventId, duplicateOfId: null, redactedAt: null }, select: { id: true },
      });
      if (!original) throw new ApiError("NOT_FOUND");
      if (entry.state !== "DECLINED") assertTransition(ENTRY_TRANSITIONS, entry.state, "DECLINED");
      data = { ...data, duplicateOfId, state: "DECLINED" };
    } else if (action === "result") {
      if ((entry.state !== "ACCEPTED" && entry.state !== "ATTENDED") || entry.duplicateOfId) {
        throw blocked("नतीजे के लिए पंजीकरण स्वीकृत होना चाहिए");
      }
      const { resultRank, resultText } = schema.setResult.parse(body);
      data = { ...data, resultRank, resultText: resultText || null, resultCleared: false };
    } else {
      const to = entryActions[action];
      assertTransition(ENTRY_TRANSITIONS, entry.state, to);
      const space = to !== "ACCEPTED" || hasSpace(event, await occupancy(tx, eventId), entry.ageBandId);
      const reason = entryBlock(event, entry, to, space);
      if (reason) throw blocked(reason);
      data = { ...data, state: to, waitlistedAt: to === "WAITLISTED" ? clock.now() : undefined };
      if (to === "WITHDRAWN") data = { ...data, publishResultConsentAt: null, publishPhotoConsentAt: null, resultCleared: false,
        resultConsentRevokedAt: entry.resultConsentRevokedAt ?? clock.now(), photoConsentRevokedAt: entry.photoConsentRevokedAt ?? clock.now() };
    }
    const updated = await tx.eventEntry.update({ where: { id }, data: { ...data, version: increment } });
    const released = occupiedStates.some((state) => state === entry.state) && !occupiedStates.some((state) => state === updated.state);
    if (released) {
      await tx.eventPhoto.updateMany({ where: { cleared: true, entries: { some: { id } } }, data: { cleared: false } });
    }
    const next = released ? await nextWaitlisted(tx, event, await occupancy(tx, eventId)) : null;
    const result = { id, state: updated.state, version: updated.version, nextWaitlistedId: next?.id ?? null };
    return { result, audit: entryAudit(action, id, { eventId, from: entry.state, to: updated.state }) };
  });
}

export async function bulkEntries(session: SessionInfo, eventId: number, body: unknown, ctx: CommandContext) {
  const input = schema.bulk.parse(body);
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { communities: true, regions: true } });
  if (!event || !canManage(session.actor, event)) throw new ApiError("NOT_FOUND");
  const results = [];
  for (const { id, expectedVersion } of input.items) {
    try {
      const itemCtx = { ...ctx, idempotencyKey: ctx.idempotencyKey && sha256(JSON.stringify([ctx.idempotencyKey, eventId, id])) };
      const data = await changeEntry(session, eventId, id, input.action, { expectedVersion }, itemCtx);
      results.push({ id, data });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      results.push({ id, ...error.toBody() });
    }
  }
  return results;
}

export function changePhoto(session: SessionInfo, eventId: number, id: number | undefined, body: unknown, ctx: CommandContext, remove = false) {
  const action = remove ? "remove" : id === undefined ? "add" : "update";
  return runCommand({
    name: `event.photo.${action}`, actorId: session.actor.id, input: { eventId, id, body }, ctx, authorize: authorizeEvent(session, eventId),
  }, async (tx, { event }) => {
    const input = (remove ? schema.versioned : schema.photo).parse(body);
    readonlyEvent(event);
    assertVersion(event.version, input.expectedVersion);
    if (id !== undefined && !await tx.eventPhoto.findFirst({ where: { id, eventId } })) throw new ApiError("NOT_FOUND");
    let photoId = id;
    if (remove && id !== undefined) await tx.eventPhoto.delete({ where: { id } });
    else {
      const { assetId, entryIds, caption, credit, altText, order } = schema.photo.parse(input);
      if (!await tx.eventAsset.findFirst({ where: { id: assetId, eventId, kind: "GALLERY" } })) {
        schema.invalid("assetId", "इस कार्यक्रम की गैलरी की तस्वीर चुनें");
      }
      if (await tx.eventEntry.count({ where: { eventId, id: { in: entryIds } } }) !== entryIds.length) {
        schema.invalid("entryIds", "इसी कार्यक्रम के पंजीकरण चुनें");
      }
      const fields = { assetId, caption, credit, altText, order, cleared: false };
      const photo = id === undefined
        ? await tx.eventPhoto.create({ data: { ...fields, eventId, entries: { connect: relationIds(entryIds) } } })
        : await tx.eventPhoto.update({ where: { id }, data: { ...fields, entries: { set: relationIds(entryIds) } } });
      photoId = photo.id;
    }
    const updated = await tx.event.update({ where: { id: eventId }, data: { ...clearGallery, version: increment } });
    return { result: { ...saved(updated), photoId }, audit: eventAudit(`photo.${action}`, eventId) };
  });
}

export async function uploadAsset(session: SessionInfo, eventId: number, type: unknown, webp: Buffer, ctx: CommandContext) {
  const id = randomUUID();
  const key = assetKey(id);
  let attempted = false;
  try {
    return await runCommand({
      name: "event.asset.upload", actorId: session.actor.id, input: { eventId, type, digest: sha256(webp.toString("base64")) }, ctx,
      authorize: authorizeEvent(session, eventId, true),
    }, async (tx, { event }) => {
      const kind = schema.assetKind.parse(type);
      readonlyEvent(event);
      attempted = true;
      await putImage(key, webp);
      await eventActor(tx, session, event, true);
      await tx.eventAsset.create({ data: { id, eventId, kind, size: webp.length } });
      return { result: { id, url: staffAssetUrl(eventId, id) }, audit: eventAudit("asset.upload", eventId) };
    });
  } catch (error) {
    if (attempted && !await prisma.eventAsset.findUnique({ where: { id }, select: { id: true } })) {
      await deleteImage(key).catch(() => undefined);
    }
    throw error;
  }
}

export function exportAttendance(session: SessionInfo, id: number, ctx: CommandContext) {
  return runCommand({
    name: "event.attendance.export", actorId: session.actor.id, input: { id }, ctx, once: true, authorize: authorizeEvent(session, id),
  }, async (tx, { event }) => {
    readonlyEvent(event);
    const entries = await tx.eventEntry.findMany({
      where: { eventId: id, state: { in: [...occupiedStates] }, redactedAt: null, duplicateOfId: null },
      orderBy: [{ participantName: "asc" }, { id: "asc" }],
      select: {
        participantName: true, ageBand: { select: { label: true } }, phone: true, email: true, locality: true,
        guardianName: true, guardianPhone: true, state: true,
      },
    });
    return { result: attendanceCsv(entries), audit: eventAudit("attendance.export", id, { count: entries.length }) };
  });
}
