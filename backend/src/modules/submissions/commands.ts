import { countMetric } from "@/modules/analytics/commands";
import { settings } from "@/modules/operations/settings";
import { randomBytes, randomInt } from "node:crypto";
import type { Prisma, Submission, SubmissionDirection, SubmissionState } from "@/generated/prisma/client";
import { assertCan } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, writeAudit, type Tx, type CommandContext } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { CLOSED_SUBMISSIONS } from "@/lib/machines/submission";
import { enqueue } from "@/jobs/queue";
import { assertMfaSatisfied } from "@/middleware/auth";
import { reloadSession, type SessionInfo } from "@/modules/auth/session";
import { assertVersion } from "@/modules/issues/model";
import { imageUrl } from "@/modules/media/store";
import { newArticle } from "@/modules/stories/commands";
import { contentOf, storyKey } from "@/modules/stories/model";
import { type UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { copyStoryPhotos, deleteFiles, prepareFiles, storeFiles } from "./files";
import {
  assertMove, assigneeSelect, conversionBlock, mayAssign, receipt, receiptItem, requireVisible, withoutContact,
} from "./queries";
import { CONSENT_VERSION, createInput, MIN_FILL_MS, senderText, staffInputs, versioned, type StaffAction } from "./schemas";

const reader = { type: "anonymous" } as const;
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newReference = () => "AZT-" + Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
const audit = (action: string, item: Pick<Submission, "id" | "state">) => ({
  action, resourceType: "Submission", resourceId: item.id, diff: { state: item.state },
});

export async function create(raw: unknown, files: Express.Multer.File[], ctx: CommandContext, privateSignal = false) {
  const input = createInput.parse(raw);
  const now = clock.now();
  const duration = now.getTime() - Number(input.startedAt);
  const spam = !!input.website || !input.startedAt || !Number.isFinite(duration) || duration < MIN_FILL_MS;
  const prepared = await prepareFiles(spam ? [] : files, input.photoPermission);
  const reference = newReference();
  const followUpCode = randomBytes(16).toString("base64url");
  const followUpHash = sha256(followUpCode);
  const attempted: string[] = [];
  try {
    await storeFiles(prepared, attempted);
    const saved = await runCommand({
      name: "submission.receive", actorId: 0, input: { raw, files: prepared.map(({ contentType, size }) => ({ contentType, size })) }, ctx, once: true,
    }, async (tx) => {
      const data = createInput.parse(raw);
      assertCan(reader, "form.submit");
      const textHash = sha256(`${data.kind}\n${data.body.normalize("NFC").replace(/\s+/g, " ").toLowerCase()}`);
      let original: { id: number } | null = null;
      if (!spam) {
        // Serialize identical text across requests without locking other submissions.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${textHash}, 0))`;
        original = await tx.submission.findFirst({
          where: { textHash, createdAt: { gte: new Date(now.getTime() - 86_400_000) }, state: { notIn: ["SPAM", "WITHDRAWN"] }, duplicateOfId: null },
          orderBy: { id: "asc" }, select: { id: true },
        });
      }
      const article = data.kind === "CORRECTION" && data.articleSlug
        ? await tx.article.findFirst({ where: { ...storyKey(data.articleSlug), publication: "LIVE", liveRevisionId: { not: null } }, select: { id: true } })
        : null;
      if (data.kind === "CORRECTION" && data.articleSlug && !article) {
        throw new ApiError("NOT_FOUND", "Article not found", "यह खबर नहीं मिली।", [{ path: "articleSlug", message: "प्रकाशित खबर का सही लिंक लिखें।" }]);
      }
      const row = await tx.submission.create({
        data: {
          kind: data.kind, reference, followUpHash, state: spam ? "SPAM" : original ? "DUPLICATE" : "RECEIVED",
          name: data.name, phone: data.phone, email: data.email, title: data.title, body: data.body, locality: data.locality,
          eventDate: data.kind === "EVENT" && data.eventDate ? new Date(data.eventDate) : null,
          articleId: article?.id, page: data.kind === "CORRECTION" ? data.page : undefined,
          listingReference: data.kind === "LISTING" ? data.listingReference : undefined,
          whatsappOk: data.whatsappOk, contactPermission: data.contactPermission, consentAt: now, consentText: CONSENT_VERSION,
          duplicateOfId: original?.id, textHash, createdAt: now, updatedAt: now,
          attachments: { create: prepared.map(({ storageKey, contentType, size }) => ({ storageKey, contentType, size, createdAt: now })) },
        },
        select: { id: true, state: true, reference: true },
      });
      if (row.state === "RECEIVED" && data.kind !== "ADVERTISING" && !privateSignal && (await settings(tx)).publicAnalytics) await countMetric(tx, "submission", "kind", data.kind);
      return { result: { reference: row.reference }, audit: audit("submission.receive", row) };
    });
    return { ...saved, followUpCode };
  } catch (error) {
    await deleteFiles(attempted).catch(() => {});
    throw error;
  }
}

const addMessage = (tx: Tx, item: Submission, direction: SubmissionDirection, text: string) =>
  tx.submissionMessage.create({ data: { submissionId: item.id, direction, text, createdAt: clock.now() } });

export function senderCommand(action: "reply" | "withdraw", raw: unknown, ctx: CommandContext) {
  const name = `submission.sender.${action}`;
  return runCommand({ name, actorId: 0, input: raw, ctx }, async (tx) => {
    const item = await receiptItem(tx, raw, true);
    assertCan(reader, "form.submit");
    let state: SubmissionState = item.state;
    if (action === "withdraw") {
      assertMove(item.state, "WITHDRAWN");
      state = "WITHDRAWN";
    } else {
      if (CLOSED_SUBMISSIONS.includes(item.state) || item.redactedAt) throw new ApiError("BLOCKED", undefined, "इस संदेश पर अब जवाब नहीं भेज सकते।");
      const text = senderText.parse((raw as { text?: unknown }).text);
      await addMessage(tx, item, "FROM_SENDER", text);
      if (item.state === "NEEDS_DETAILS") {
        state = item.assignedToId ? "ASSIGNED" : "SCREENING";
        assertMove(item.state, state);
      }
    }
    const updated = await tx.submission.update({
      where: { id: item.id },
      data: { state, version: { increment: 1 }, updatedAt: clock.now() },
    });
    return { result: await receipt(tx, updated), audit: audit(name, updated) };
  });
}

const closed = (item: Submission) => CLOSED_SUBMISSIONS.includes(item.state);
const blocked = (hi: string) => new ApiError("BLOCKED", undefined, hi);

const photoSelect = { where: { contentType: "image/webp" }, select: { storageKey: true }, orderBy: { id: "asc" as const } };
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function convert(tx: Tx, actor: UserActor, item: Submission, names: string[], ctx: CommandContext) {
  if (item.convertedAt) throw new ApiError("CONFLICT", undefined, "इस संदेश से मसौदा पहले ही बन चुका है।");
  assertMove(item.state, "CONVERTED");
  const photoCount = await tx.submissionAttachment.count({ where: { submissionId: item.id, contentType: "image/webp" } });
  const why = conversionBlock(actor, item, photoCount > 0);
  if (why) throw blocked(why);
  if (names.length !== photoCount) throw new ApiError("CONFLICT", undefined, "तस्वीरें बदल गई हैं। फिर कोशिश करें।");
  const title = withoutContact(item.title, item);
  const paragraphs = withoutContact(item.body, item).split(/\n\s*\n/).map((part) => `<p>${escape(part).replace(/\n/g, "<br>")}</p>`);
  const [featured, ...rest] = names;
  const photos = rest.map((name) => `<p><img src="${imageUrl(name)}" alt=""></p>`);
  const story = await newArticle(tx, actor, contentOf({
    title, content: [...paragraphs, ...photos].join(""), featuredImage: featured ? imageUrl(featured) : null,
  }), { standalone: true });
  await writeAudit(tx, actor.id, ctx.correlationId, { action: "article.create", resourceType: "Article", resourceId: story.id });
  return { state: "CONVERTED" as const, convertedArticleId: story.id, convertedAt: clock.now() };
}

export async function eraseSubmissionAttachments(tx: Tx, id: number, actorId?: number) {
  const attachments = await tx.submissionAttachment.findMany({ where: { submissionId: id }, select: { storageKey: true } });
  await tx.submissionAttachment.deleteMany({ where: { submissionId: id } });
  if (attachments.length) {
    await enqueue(tx, {
      type: "submission.erase-files", dedupeKey: `submission.erase-files:${id}`,
      payload: { keys: attachments.map(({ storageKey }) => storageKey) }, createdById: actorId,
    });
  }
}

async function redact(tx: Tx, actor: UserActor, item: Submission, reason: string) {
  assertCan(actor, "submission.manage", { assigneeIds: item.assignedToId ? [item.assignedToId] : [] });
  if (item.redactedAt) throw blocked("निजी जानकारी पहले ही हटा दी गई है।");
  await eraseSubmissionAttachments(tx, item.id, actor.id);
  const thread = await tx.submissionMessage.findMany({ where: { submissionId: item.id }, select: { id: true, text: true } });
  for (const message of thread) {
    const text = withoutContact(message.text, item);
    if (text !== message.text) await tx.submissionMessage.update({ where: { id: message.id }, data: { text } });
  }
  await addMessage(tx, item, "INTERNAL", withoutContact(reason, item));
  return {
    redactedAt: clock.now(), name: null, phone: null, email: null, whatsappOk: false, contactPermission: false,
    title: withoutContact(item.title, item), body: withoutContact(item.body, item),
    locality: item.locality && withoutContact(item.locality, item),
    listingReference: item.listingReference && withoutContact(item.listingReference, item),
  };
}

export async function staffCommand(action: StaffAction, session: SessionInfo, id: number, raw: unknown, ctx: CommandContext) {
  const name = `submission.staff.${action}`;
  const snapshot = requireVisible(session.actor, await prisma.submission.findUnique({ where: { id }, include: { attachments: photoSelect } }));
  const photos: string[] = [];
  let wrote = false;
  try {
    if (action === "convert" && !conversionBlock(session.actor, snapshot, snapshot.attachments.length > 0) && snapshot.state === "VERIFYING"
        && versioned.safeParse(raw).data?.expectedVersion === snapshot.version) {
      await copyStoryPhotos(snapshot.attachments, photos);
    }
    const result = await runCommand({
      name, actorId: session.actor.id, input: { id, raw }, ctx,
      authorize: async (tx) => {
        const duplicate = action === "duplicate" ? staffInputs.duplicate.parse(raw) : null;
        const target = duplicate && await tx.submission.findUnique({ where: { reference: duplicate.reference }, select: { id: true } });
        await tx.$queryRaw`SELECT id FROM "Submission" WHERE id IN (${id}, ${target?.id ?? id}) ORDER BY id FOR UPDATE`;
        const current = await reloadSession(tx, session);
        assertMfaSatisfied(current);
        const item = requireVisible(current.actor, await tx.submission.findUnique({ where: { id } }));
        return { actor: current.actor, item, duplicate, target };
      },
    }, async (tx, { actor, item, duplicate, target }) => {
      const { expectedVersion } = versioned.parse(raw);
      assertVersion(item.version, expectedVersion);
      const changes: Prisma.SubmissionUncheckedUpdateInput = {};
      switch (action) {
        case "assign": {
          const { assignedToId } = staffInputs.assign.parse(raw);
          if (closed(item) || item.state === "RECEIVED") throw blocked("संदेश सौंपने से पहले शुरुआती जाँच करें।");
          const user = await tx.user.findUnique({ where: { id: assignedToId }, select: assigneeSelect });
          if (!user || !mayAssign(user, item)) throw blocked("इस सदस्य को यह संदेश सौंपने की अनुमति नहीं है।");
          changes.assignedToId = assignedToId;
          if (item.state === "SCREENING" || item.state === "NEEDS_DETAILS") {
            assertMove(item.state, "ASSIGNED");
            changes.state = "ASSIGNED";
          }
          break;
        }
        case "transition": {
          const { state, reason } = staffInputs.transition.parse(raw);
          if (closed(item)) throw blocked("संदेश फिर से खोलें।");
          assertMove(item.state, state);
          if (state === "VERIFYING" && !item.assignedToId) throw blocked("पहले संदेश किसी सदस्य को सौंपें।");
          if (CLOSED_SUBMISSIONS.includes(state)) {
            if (!reason) throw new ApiError("VALIDATION", undefined, "कारण लिखें।");
            await addMessage(tx, item, "INTERNAL", reason);
          }
          changes.state = state;
          break;
        }
        case "request-details": {
          const { text } = staffInputs["request-details"].parse(raw);
          assertMove(item.state, "NEEDS_DETAILS");
          if (item.redactedAt) throw blocked("निजी जानकारी हटाए गए संदेश पर जवाब नहीं माँग सकते।");
          await addMessage(tx, item, "TO_SENDER", text);
          changes.state = "NEEDS_DETAILS";
          break;
        }
        case "note": {
          const { text } = staffInputs.note.parse(raw);
          await addMessage(tx, item, "INTERNAL", text);
          break;
        }
        case "duplicate": {
          assertMove(item.state, "DUPLICATE");
          const other = requireVisible(actor, target ? await tx.submission.findUnique({ where: { id: target.id } }) : null);
          if (other.id === id || other.duplicateOfId || other.kind !== item.kind) {
            throw blocked("इसी तरह के दूसरे मूल संदेश का संदर्भ लिखें।");
          }
          await addMessage(tx, item, "INTERNAL", duplicate!.reason);
          changes.duplicateOfId = other.id;
          changes.state = "DUPLICATE";
          break;
        }
        case "convert":
          Object.assign(changes, await convert(tx, actor, item, photos, ctx));
          break;
        case "reopen": {
          const { reason } = staffInputs.reopen.parse(raw);
          if (!closed(item)) throw new ApiError("ILLEGAL_TRANSITION", undefined, "संदेश पहले से खुला है।");
          assertMove(item.state, "SCREENING");
          await addMessage(tx, item, "INTERNAL", reason);
          changes.state = "SCREENING";
          changes.duplicateOfId = null;
          break;
        }
        case "redact":
          Object.assign(changes, await redact(tx, actor, item, staffInputs.redact.parse(raw).reason));
          break;
      }
      const updated = await tx.submission.update({
        where: { id }, data: { ...changes, version: { increment: 1 }, updatedAt: clock.now() },
        select: { id: true, version: true, state: true, convertedArticleId: true },
      });
      wrote = true;
      return { result: updated, audit: audit(name, updated) };
    });
    if (!wrote) await deleteFiles(photos.map((name) => `media/${name}`)).catch(() => {});
    return result;
  } catch (error) {
    await deleteFiles(photos.map((name) => `media/${name}`)).catch(() => {});
    throw error;
  }
}
