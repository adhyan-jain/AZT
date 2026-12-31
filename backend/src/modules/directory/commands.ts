import { can } from "@/policy";
import type { ListingState } from "@/generated/prisma/client";
import { ApiError } from "@/lib/errors";
import { clock } from "@/lib/clock";
import { LISTING_TRANSITIONS } from "@/lib/machines/directory";
import { assertTransition } from "@/lib/machines/transition";
import { assertVersion } from "@/modules/issues/model";
import { visibleMedia } from "@/modules/media/queries";
import { listingState } from "./queries";
import { authorizeStaff } from "@/lib/authorise";
import { CommandContext, runCommand, type Tx } from "@/lib/command";
import type { SessionInfo } from "@/modules/auth/session";
import { uniqueSlug } from "@/utils/slugify";
import { directoryInput, directoryUpdate, listingInput, listingAction } from "./schemas";

export function createRelease(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = directoryInput.parse(body);
  const action = "directory.create";
  return runCommand({
    name: action, actorId: session.user.id, input, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    const { title, description, releaseDate, pdfUrl } = input;
    const slug = input.slug || await uniqueSlug(title, "directory", async (candidate) =>
      !!(await tx.directoryRelease.findUnique({ where: { slug: candidate } })),
    );
    const result = await tx.directoryRelease.create({
      data: { title, slug, description: description || null, releaseDate: releaseDate || null, pdfUrl },
    });
    return { result, audit: { action, resourceType: "DirectoryRelease", resourceId: result.id } };
  });
}

export function updateRelease(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = directoryUpdate.parse(body);
  const action = "directory.update";
  return runCommand({
    name: action, actorId: session.user.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    const { title, description, releaseDate, pdfUrl, slug } = input;
    const result = await tx.directoryRelease.update({
      where: { id },
      data: { title, slug: slug || undefined, description: description ?? undefined, releaseDate: releaseDate || undefined, pdfUrl: pdfUrl ?? undefined },
    });
    return { result, audit: { action, resourceType: "DirectoryRelease", resourceId: id } };
  });
}

export function deleteRelease(session: SessionInfo, id: number, ctx: CommandContext) {
  const action = "directory.delete";
  return runCommand({
    name: action, actorId: session.user.id, input: { id }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    await tx.directoryRelease.delete({ where: { id } });
    return { result: { ok: true }, audit: { action, resourceType: "DirectoryRelease", resourceId: id } };
  });
}

async function lockListing(tx: Tx, slug: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`directory.listing:${slug}`}))`;
  return tx.directoryListing.findUnique({ where: { slug }, include: { fields: true } });
}

export function saveListing(session: SessionInfo, slug: string, body: unknown, ctx: CommandContext) {
  const input = listingInput.parse(body);
  if (input.slug !== slug) throw new ApiError("VALIDATION", "The listing address is fixed", "इस नाम का लिंक तय है");
  const action = "listing.save";
  return runCommand({
    name: action, actorId: session.user.id, input, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx, actor) => {
    const row = await lockListing(tx, slug);
    assertVersion(row?.version ?? 0, input.expectedVersion);
    if (row && row.state !== "DRAFT") throw new ApiError("ILLEGAL_TRANSITION", undefined, "पहले मसौदा खोलें");
    const { consent, fields, kind } = input;
    const now = clock.now();
    if (consent && (consent.at > now || consent.expiresAt <= consent.at)) {
      throw new ApiError("VALIDATION", undefined, "सहमति और उसकी आखिरी तारीख देखें");
    }
    const assetName = fields.find((item) => item.field === "PHOTO")?.assetName;
    if (assetName) {
      const existing = row?.fields.some((item) => item.assetName === assetName);
      const uploaded = existing || can(actor, "site.manage").allowed || await tx.auditEvent.count({
        where: { actorId: actor.id, action: "media.upload", resourceType: "Media", resourceId: assetName },
      });
      if (!uploaded || !await tx.mediaAsset.count({ where: { ...visibleMedia(now), name: assetName, kind: "IMAGE" } })) {
        throw new ApiError("NOT_FOUND", undefined, "तस्वीर नहीं मिली");
      }
    }
    const change = {
      kind, consentPurpose: consent?.purpose ?? null, consentEvidence: consent?.evidence ?? null,
      consentAt: consent?.at ?? null, expiresAt: consent?.expiresAt ?? null,
    };
    const result = row
      ? await tx.directoryListing.update({ where: { id: row.id }, data: {
        ...change, version: { increment: 1 }, fields: { deleteMany: {}, create: fields },
      }, select: { id: true, version: true } })
      : await tx.directoryListing.create({ data: { ...change, slug, fields: { create: fields } }, select: { id: true, version: true } });
    return { result, audit: { action, resourceType: "DirectoryListing", resourceId: result.id } };
  });
}

export function changeListing(session: SessionInfo, slug: string, state: ListingState, body: unknown, ctx: CommandContext) {
  const input = listingAction.parse(body);
  const action = `listing.${state.toLowerCase()}`;
  return runCommand({
    name: action, actorId: session.user.id, input: { slug, ...input }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    const row = await lockListing(tx, slug);
    if (!row) throw new ApiError("NOT_FOUND");
    assertVersion(row.version, input.expectedVersion);
    const now = clock.now();
    const current = listingState(row, now);
    assertTransition(LISTING_TRANSITIONS, current, state);
    if (state === "LIVE" && (!row.consentAt || row.consentAt > now || !row.expiresAt || row.expiresAt <= now
      || !row.consentPurpose || !row.consentEvidence || row.revokedAt
      || !row.fields.some((item) => item.field === "NAME" && item.approved && item.value))) {
      throw new ApiError("BLOCKED", undefined, "प्रकाशन के लिए नाम की सहमति और उसकी सही तारीखें चाहिए");
    }
    if (state === "WITHDRAWN" && !input.reason) throw new ApiError("VALIDATION", undefined, "हटाने का कारण लिखें");
    const renewed = state === "DRAFT" && (current === "WITHDRAWN" || current === "EXPIRED");
    const result = await tx.directoryListing.update({
      where: { id: row.id },
      data: {
        state, version: { increment: 1 },
        ...(state === "LIVE" ? { publishedAt: now } : {}),
        ...(state === "WITHDRAWN" ? { revokedAt: now } : {}),
        ...(renewed ? {
          consentAt: null, consentPurpose: null, consentEvidence: null, expiresAt: null, revokedAt: null,
          fields: { updateMany: { where: {}, data: { approved: false } } },
        } : {}),
      },
      select: { id: true, state: true, version: true },
    });
    return { result, audit: { action, resourceType: "DirectoryListing", resourceId: row.id, reason: input.reason, diff: { from: current, to: state } } };
  });
}
