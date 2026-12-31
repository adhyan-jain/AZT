import type { Job, Prisma, SiteRevision } from "@/generated/prisma/client";
import { assertCan, authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { SITE_TRANSITIONS } from "@/lib/machines/site";
import { assertTransition } from "@/lib/machines/transition";
import { cancel, complete, enqueue } from "@/jobs/queue";
import type { SessionInfo } from "@/modules/auth/session";
import { plainText } from "@/modules/stories/model";
import { visibleMedia } from "@/modules/media/queries";
import prisma from "@/utils/prisma";
import { activationInput, draftInput, pagePayload, siteSchemas, type Kind } from "./schemas";

export type Target = { documentKey: Kind } | { pageSlug: string };
export const targetKey = (target: Target) => "documentKey" in target ? target.documentKey : target.pageSlug;

export const liveRevision = (now = clock.now()): Prisma.SiteRevisionWhereInput => ({
  state: "LIVE",
  activateAt: { lte: now },
  OR: [{ deactivateAt: null }, { deactivateAt: { gt: now } }],
});

export function parsePayload(target: Target, value: unknown) {
  return "documentKey" in target ? siteSchemas[target.documentKey].parse(value) : pagePayload.parse(value);
}

export function assertVersion(current: number, expected: number) {
  if (current !== expected) throw new ApiError("CONFLICT", "This content changed", "सामग्री बदल गई है। फिर से खोलें।", { currentVersion: current });
}

async function lockTarget(tx: Tx, target: Target, create = false) {
  if ("documentKey" in target) {
    const key = target.documentKey;
    if (create) await tx.siteDocument.createMany({ data: { key }, skipDuplicates: true });
    const [row] = await tx.$queryRaw<{ version: number }[]>`SELECT version FROM "SiteDocument" WHERE "key" = ${key}::"SiteKind" FOR UPDATE`;
    return row;
  }
  const { pageSlug: slug } = target;
  if (create) await tx.staticPage.createMany({ data: { slug }, skipDuplicates: true });
  const [row] = await tx.$queryRaw<{ version: number }[]>`SELECT version FROM "StaticPage" WHERE "slug" = ${slug} FOR UPDATE`;
  return row;
}

const bump = (tx: Tx, target: Target, version: number) =>
  "documentKey" in target
    ? tx.siteDocument.update({ where: { key: target.documentKey }, data: { version } })
    : tx.staticPage.update({ where: { slug: target.pageSlug }, data: { version } });

const scheduleKey = (id: number) => `site.activate:${id}`;

async function newRevision(tx: Tx, target: Target, input: {
  version: number; payload: Prisma.InputJsonValue; authorId: number; activateAt?: Date; deactivateAt?: Date | null;
}) {
  return tx.siteRevision.create({ data: { ...target, ...input, createdAt: clock.now() } });
}

export async function validateRelease(tx: Tx, target: Target, payload: Prisma.JsonValue, through: Date) {
  parsePayload(target, payload);
  let picture: string | null = null;
  if ("pageSlug" in target) {
    const page = pagePayload.parse(payload);
    if (!plainText(page.body)) throw new ApiError("BLOCKED", "Page needs content", "पेज का पाठ लिखें");
    picture = page.seo.picture;
  } else {
    if (target.documentKey === "publication") {
      const { description, details } = siteSchemas.publication.parse(payload);
      if (!description && !plainText(details)) throw new ApiError("BLOCKED", "Publication details are empty", "प्रकाशन का विवरण लिखें");
    }
    if (target.documentKey === "seo") picture = siteSchemas.seo.parse(payload).picture;
    if (target.documentKey === "home") {
      const { blocks } = siteSchemas.home.parse(payload);
      const visible = blocks.filter((b) => !b.hidden && (!b.expiresAt || Date.parse(b.expiresAt) > through.getTime()));
      const pins = [...new Set(visible.flatMap((b) => b.pinnedIds))];
      const collections = [...new Set(visible.flatMap((b) => b.collectionSlug ? [b.collectionSlug] : []))];
      const [stories, topics] = await Promise.all([
        tx.article.count({ where: { id: { in: pins }, isPublished: true } }),
        tx.collection.count({ where: { slug: { in: collections }, hidden: false, type: { not: "GALLERY" } } }),
      ]);
      if (stories !== pins.length || topics !== collections.length) {
        throw new ApiError("BLOCKED", "A pinned story or collection is unavailable", "चुनी खबर या विषय उपलब्ध नहीं है");
      }
    }
  }
  if (picture && !(await tx.mediaAsset.count({ where: { name: picture, ...visibleMedia(through) } }))) {
    throw new ApiError("BLOCKED", "Share picture is unavailable", "साझा करने की तस्वीर उपलब्ध नहीं है");
  }
}

async function makeLive(tx: Tx, target: Target, revision: SiteRevision, at: Date) {
  assertTransition(SITE_TRANSITIONS, revision.state, "LIVE");
  await tx.siteRevision.updateMany({ where: { ...target, state: "LIVE" }, data: { state: "ARCHIVED" } });
  return tx.siteRevision.update({ where: { id: revision.id }, data: { state: "LIVE", activateAt: at } });
}

async function clearScheduled(tx: Tx, target: Target) {
  const pending = await tx.siteRevision.findMany({ where: { ...target, state: "DRAFT", activateAt: { not: null } }, select: { id: true } });
  for (const { id } of pending) await cancel(tx, scheduleKey(id));
  await tx.siteRevision.updateMany({
    where: { ...target, state: "DRAFT", activateAt: { not: null } },
    data: { state: "ARCHIVED" },
  });
}

export function saveDraft(session: SessionInfo, target: Target, body: unknown, ctx: CommandContext) {
  const action = "site.draft.save";
  return runCommand({ name: action, actorId: session.user.id, input: { target, body }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "site.manage"),
  }, async (tx) => {
    const input = draftInput.parse(body);
    const payload = parsePayload(target, input.payload);
    const row = await lockTarget(tx, target, true);
    assertVersion(row.version, input.expectedVersion);
    await clearScheduled(tx, target);
    const version = row.version + 1;
    const revision = await newRevision(tx, target, { version, payload, authorId: session.user.id });
    await bump(tx, target, version);
    return { result: { version, revision }, audit: { action, resourceType: "SiteRevision", resourceId: revision.id } };
  });
}

export function activate(session: SessionInfo, target: Target, body: unknown, ctx: CommandContext, rollback = false) {
  const action = rollback ? "site.rollback" : "site.activate";
  return runCommand({ name: action, actorId: session.user.id, input: { target, body }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "site.manage"),
  }, async (tx) => {
    const input = activationInput.parse(body);
    const row = await lockTarget(tx, target);
    if (!row) throw new ApiError("NOT_FOUND");
    assertVersion(row.version, input.expectedVersion);
    const source = await tx.siteRevision.findFirst({ where: { ...target, id: input.revisionId } });
    if (!source) throw new ApiError("NOT_FOUND");
    const now = clock.now();
    const historical = source.state === "ARCHIVED" || (source.state === "LIVE" && !!source.deactivateAt && source.deactivateAt <= now);
    if (rollback ? !historical : source.state !== "DRAFT" || !!source.activateAt) {
      throw new ApiError("ILLEGAL_TRANSITION");
    }
    const requested = input.activateAt ? new Date(input.activateAt) : now;
    const at = requested > now ? requested : now;
    const until = input.deactivateAt ? new Date(input.deactivateAt) : null;
    if (until && until <= at) throw new ApiError("VALIDATION", "End must follow start", "अंत का समय शुरू होने के बाद रखें");
    await validateRelease(tx, target, source.payload, at);
    await clearScheduled(tx, target);
    const version = row.version + 1;
    const revision = await newRevision(tx, target, {
      version, payload: parsePayload(target, source.payload), authorId: session.user.id, activateAt: at, deactivateAt: until,
    });
    await bump(tx, target, version);
    if (at > now) {
      await enqueue(tx, {
        type: "site.activate", dedupeKey: scheduleKey(revision.id), runAfter: at, createdById: session.user.id,
        payload: { target, revisionId: revision.id },
      });
    }
    return {
      result: { version, revision: at > now ? revision : await makeLive(tx, target, revision, now) },
      audit: { action: at > now ? "site.schedule" : action, resourceType: "SiteRevision", resourceId: revision.id, diff: { sourceId: source.id } },
    };
  });
}

export async function activateScheduled(job: Job, worker: string) {
  const { target, revisionId } = job.payload as unknown as { target: Target; revisionId: number };
  return runCommand({ name: "site.schedule.execute", actorId: null, input: { revisionId }, ctx: { correlationId: `job-${job.id}` } },
    async (tx) => {
      assertCan({ type: "job", permissions: ["schedule.execute"] }, "schedule.execute");
      const row = await lockTarget(tx, target);
      const revision = row && await tx.siteRevision.findFirst({ where: { ...target, id: revisionId, version: row.version, state: "DRAFT" } });
      const now = clock.now();
      let action = "site.schedule.skipped";
      let reason: string | undefined;
      if (revision?.activateAt && revision.activateAt <= now) {
        const user = revision.authorId && await tx.user.findUnique({ where: { id: revision.authorId }, include: { grants: true } });
        try {
          if (!user || (revision.deactivateAt && revision.deactivateAt <= now)) throw new ApiError("BLOCKED");
          assertCan({ ...user, type: "user", mfaPending: false }, "site.manage");
          await validateRelease(tx, target, revision.payload, now);
          await makeLive(tx, target, revision, now);
          action = "site.activate";
        } catch (error) {
          if (!(error instanceof ApiError) && !(error instanceof Error && error.name === "ZodError")) throw error;
          reason = error instanceof ApiError ? error.messageHi : "सामग्री अमान्य है";
          assertTransition(SITE_TRANSITIONS, revision.state, "ARCHIVED");
          await tx.siteRevision.update({ where: { id: revision.id }, data: { state: "ARCHIVED" } });
          action = "site.schedule.blocked";
        }
        await bump(tx, target, row.version + 1);
      }
      if (!(await complete(tx, job.id, worker))) throw new Error("lease lost");
      if (reason) await tx.job.update({ where: { id: job.id }, data: { lastError: reason } });
      return { result: null, audit: { action, resourceType: "SiteRevision", resourceId: revisionId, reason } };
    },
  );
}

export async function history(target: Target) {
  const owner = "documentKey" in target
    ? await prisma.siteDocument.findUnique({ where: { key: target.documentKey } })
    : await prisma.staticPage.findUnique({ where: { slug: target.pageSlug } });
  const revisions = await prisma.siteRevision.findMany({
    where: target, orderBy: { version: "desc" }, take: 50,
  });
  const jobs = await prisma.job.findMany({
    where: { dedupeKey: { in: revisions.filter((row) => row.activateAt).map((row) => scheduleKey(row.id)) }, lastError: { not: null } },
    select: { dedupeKey: true, lastError: true },
  });
  const errors = new Map(jobs.map((row) => [row.dedupeKey, row.lastError]));
  return { version: owner?.version ?? 0, revisions: revisions.map((row) => ({ ...row, scheduleError: errors.get(scheduleKey(row.id)) ?? null })) };
}
