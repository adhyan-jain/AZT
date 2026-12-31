import { issueProofBlockers } from "@/modules/extraction/proof";
import { Prisma, type Edition } from "@/generated/prisma/client";
import { appendChanges } from "@/modules/distribution/journal";
import { countMetric } from "@/modules/analytics/commands";
import { settings } from "@/modules/operations/settings";
import { CommandContext, runCommand, Tx, writeChange } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { assertCan, authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { PUBLICATION_TRANSITIONS } from "@/lib/machines/issue";
import { assertTransition } from "@/lib/machines/transition";
import type { SessionInfo } from "@/modules/auth/session";
import { publish } from "@/modules/stories/model";
import { approvalSelection, lockSelection } from "./selection";
import { uniqueSlug } from "@/utils/slugify";
import {
  approvalBlockers,
  approvalHash,
  approvalIsValid,
  assertVersion,
  authorizeIssue,
  candidateFile, needIssue,
  NO_APPROVAL,
} from "./model";
import { approveInput, coverInput, createIssueInput, patchIssueInput, releaseInput, withdrawInput } from "./schemas";

function issueResult(edition: Edition) {
  const { approvedStorySelection: _selection, ...result } = edition;
  return result;
}

/** Two regular issues may not cover the same day. */
async function assertNoOverlap(
  tx: Tx,
  issue: { id?: number; startDate: Date | null; endDate: Date | null; special: boolean },
) {
  const { id, startDate, endDate, special } = issue;
  if (startDate && endDate && endDate <= startDate) {
    throw new ApiError("VALIDATION", "The end date must be after the start date", "समाप्ति तारीख शुरू की तारीख के बाद होनी चाहिए");
  }
  if (special || !startDate || !endDate) return;
  // Serialises check-then-insert between concurrent requests.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('edition.overlap'))`;
  const other = await tx.edition.findFirst({
    where: {
      id: id ? { not: id } : undefined,
      special: false,
      startDate: { lt: endDate },
      endDate: { gt: startDate },
    },
    select: { id: true, title: true },
  });
  if (other) {
    throw new ApiError(
      "CONFLICT",
      `These dates overlap the issue "${other.title}". Mark this one as special if that is intended.`,
      "इन तारीखों का अंक पहले से है। विशेष अंक हो तो उसे विशेष चिह्नित करें।",
      { editionId: other.id },
    );
  }
}

const audit = (action: string, id: number, extra: { reason?: string; diff?: object } = {}) => ({
  action,
  resourceType: "Edition",
  resourceId: id,
  ...extra,
});

export function createIssue(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = createIssueInput.parse(body);
  return runCommand({ name: "edition.create", actorId: session.actor.id, input, ctx,
    authorize: async (tx) => {
      const actor = await authorizeStaff(tx, session);
      assertCan(actor, "edition.manage", { ownerId: actor.id, assigneeIds: [actor.id], channelId: "web" });
      return actor;
    },
  }, async (tx, actor) => {
    await assertNoOverlap(tx, { ...input, special: !!input.special });
    const slug =
      input.slug ??
      (await uniqueSlug(input.title, "issue", async (s) => !!(await tx.edition.findUnique({ where: { slug: s } }))));
    const result = await tx.edition.create({ data: { ...input, slug, createdById: actor.id,
      assignments: { create: { userId: actor.id, assignedById: actor.id } },
    } });
    return { result, audit: audit("edition.create", result.id) };
  });
}

export function updateIssue(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const { expectedVersion, ...changes } = patchIssueInput.parse(body);
  const input = { id, expectedVersion, ...changes };
  return runCommand({ name: "edition.update", actorId: session.actor.id, input, ctx,
    authorize: (tx) => authorizeIssue(tx, session, id, "edition.manage"),
  }, async (tx, { actor, edition }) => {
    assertVersion(edition.version, expectedVersion);

    const moved = (["startDate", "endDate"] as const).some(
      (k) => changes[k] && changes[k].getTime() !== edition[k]?.getTime(),
    );
    if (edition.publication === "LIVE") {
      needIssue(actor, edition, "publication.correct");
      if (moved) {
        throw new ApiError(
          "BLOCKED",
          "The dates of a live issue are part of its approval. Withdraw it first.",
          "प्रकाशित अंक की तारीखें मंज़ूरी का हिस्सा हैं। पहले अंक हटाएँ।",
        );
      }
    }
    if (moved || changes.special !== undefined) {
      await assertNoOverlap(tx, {
        id,
        startDate: changes.startDate ?? edition.startDate,
        endDate: changes.endDate ?? edition.endDate,
        special: changes.special ?? edition.special,
      });
    }
    const result = await tx.edition.update({
      where: { id },
      data: { ...changes, ...(moved ? NO_APPROVAL : {}), version: { increment: 1 } },
    });
    if (edition.publication === "LIVE" && Object.keys(changes).length) {
      await appendChanges(tx, { kind: "ISSUE", objectId: id, action: "UPDATE", issueRevision: true });
    }
    return { result: issueResult(result), audit: audit("edition.update", id, { diff: { fields: Object.keys(changes) } }) };
  });
}

/** Only an issue nobody has ever seen or uploaded to can be removed. */
export function deleteIssue(session: SessionInfo, id: number, ctx: CommandContext) {
  return runCommand({ name: "edition.delete", actorId: session.actor.id, input: { id }, ctx,
    authorize: (tx) => authorizeIssue(tx, session, id, "edition.manage"),
  }, async (tx, { edition }) => {
    const files = await tx.editionFile.count({ where: { editionId: id } });
    if (edition.publication !== "UNRELEASED" || files > 0) {
      throw new ApiError("BLOCKED", "Only an unreleased issue without files can be deleted", "केवल बिना फ़ाइल वाला अप्रकाशित अंक हटाया जा सकता है");
    }
    await tx.edition.delete({ where: { id } });
    return { result: { ok: true }, audit: audit("edition.delete", id) };
  });
}

export function setCover(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = coverInput.parse(body);
  return runCommand({ name: "edition.cover", actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeIssue(tx, session, id, "file.manage"),
  }, async (tx, { edition }) => {
    assertVersion(edition.version, input.expectedVersion);
    const candidate = candidateFile(edition, await tx.editionFile.findMany({ where: { editionId: id } }));
    const pageCount =
      candidate?.state === "READY"
        ? await tx.editionPage.count({ where: { fileId: candidate.id, pageNumber: input.pageNumber, state: "READY" } })
        : 0;
    if (!pageCount) throw new ApiError("VALIDATION", "That page has no image", "उस पन्ने की तस्वीर नहीं है");
    const result = await tx.edition.update({
      where: { id },
      data: {
        coverPage: input.pageNumber,
        ...(input.pageNumber !== edition.coverPage ? NO_APPROVAL : {}),
        version: { increment: 1 },
      },
    });
    return { result: issueResult(result), audit: audit("edition.cover", id, { diff: { page: input.pageNumber } }) };
  });
}

export function approveIssue(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = approveInput.parse(body);
  return runCommand({ name: "edition.approve", actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: async (tx, replay) => {
      const allowed = await authorizeIssue(tx, session, id, "approval.grant");
      const selected = await lockSelection(tx, allowed.actor, id, input.stories ?? [], "approve", !!replay);
      return { ...allowed, selected };
    },
  }, async (tx, { actor, edition, selected }) => {
    assertVersion(edition.version, input.expectedVersion);
    const file = await tx.editionFile.findFirst({
      where: { id: input.fileId, editionId: id },
      include: { pages: true },
    });
    if (!file) throw new ApiError("NOT_FOUND", "File not found on this issue", "इस अंक में यह फ़ाइल नहीं है");
    const blockers = [...approvalBlockers(edition, file), ...await issueProofBlockers(tx, file.id)];
    if (blockers.length) throw new ApiError("BLOCKED", undefined, undefined, blockers);
    if (file.sha256 !== input.sha256) {
      throw new ApiError("CONFLICT", "That is not the file you looked at", "यह वही फ़ाइल नहीं है जो आपने देखी थी");
    }
    const { startDate, endDate, coverPage } = edition;
    const selectedCopies = approvalSelection(selected);
    const result = await tx.edition.update({
      where: { id },
      data: {
        approvedFileId: file.id,
        approvedStorySelection: selectedCopies.length ? selectedCopies : Prisma.DbNull,
        approvalHash: approvalHash({
          fileId: file.id,
          sha256: file.sha256,
          publicPdfSha256: file.publicPdfSha256,
          startDate: startDate!,
          endDate: endDate!,
          coverPage,
          stories: selectedCopies.length ? selectedCopies : undefined,
        }),
        approvedById: actor.id,
        approvedAt: clock.now(),
        version: { increment: 1 },
      },
    });
    return { result: issueResult(result), audit: audit("edition.approve", id, { diff: { fileId: file.id, clearedWholeFile: true } }) };
  });
}

export function releaseIssue(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = releaseInput.parse(body ?? {});
  return runCommand({ name: "edition.release", actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: async (tx, replay) => {
      const allowed = await authorizeIssue(tx, session, id, "publication.publish");
      const previous = replay?.response as { corrected?: boolean } | undefined;
      const corrected = previous?.corrected ?? allowed.edition.publication === "LIVE";
      if (corrected) needIssue(allowed.actor, allowed.edition, "publication.correct");
      const selected = await lockSelection(tx, allowed.actor, id, input.stories ?? [], "publish", !!replay);
      return { ...allowed, selected, corrected };
    },
  }, async (tx, { actor, edition, selected, corrected }) => {
    assertVersion(edition.version, input.expectedVersion);
    assertTransition(PUBLICATION_TRANSITIONS, edition.publication, "LIVE");

    if (edition.approvedFileId) {
      await tx.$queryRaw`SELECT id FROM "EditionFile" WHERE id = ${edition.approvedFileId} FOR UPDATE`;
    }
    const files = await tx.editionFile.findMany({ where: { editionId: id } });
    if (edition.publication === "LIVE") {
      const unchanged =
        edition.coverPage === edition.liveCoverPage &&
        (!edition.approvedFileId || edition.approvedFileId === edition.liveFileId);
      if (unchanged) throw new ApiError("ILLEGAL_TRANSITION", "This issue is already live", "यह अंक पहले से प्रकाशित है");
      if ((await settings(tx)).publicAnalytics) await countMetric(tx, "correction", "issue", String(id));
    }
    if (!approvalIsValid(edition, files)) {
      throw new ApiError("BLOCKED", undefined, undefined, [
        { code: "APPROVAL_MISSING", message: "Approve the issue first", messageHi: "पहले अंक को मंज़ूरी दें" },
      ]);
    }

    if (JSON.stringify(approvalSelection(selected)) !== JSON.stringify(edition.approvedStorySelection ?? [])) {
      throw new ApiError("CONFLICT", undefined, "खबरों की वही मंज़ूर सूची चुनें।");
    }

    const previous = edition.liveFileId;
    const fileId = edition.approvedFileId!;
    const blockers = await issueProofBlockers(tx, fileId);
    if (blockers.length) throw new ApiError("BLOCKED", undefined, undefined, blockers);
    if (previous && previous !== fileId) {
      await tx.editionFile.updateMany({ where: { id: previous, state: "READY" }, data: { state: "REPLACED" } });
      // Page numbers and boxes may no longer match the new file.
      await tx.articlePageLink.updateMany({ where: { editionFileId: previous }, data: { verified: false } });
    }
    const result = await tx.edition.update({
      where: { id },
      data: {
        publication: "LIVE",
        releasedAt: clock.now(),
        liveFileId: fileId,
        liveCoverPage: edition.coverPage,
        withdrawnAt: null,
        withdrawReason: null,
        version: { increment: 1 },
      },
    });
    for (const { article, revision } of selected) {
      await publish(tx, article, revision, actor.id, null);
      await tx.article.update({ where: { id: article.id }, data: { version: { increment: 1 } } });
      await writeChange(tx, actor.id, ctx.correlationId, { action: "article.release", resourceType: "Article",
        resourceId: article.id, diff: { revisionId: revision.id, editionId: id } });
    }
    await appendChanges(tx, {
      kind: "ISSUE", objectId: id, action: corrected ? "UPDATE" : "PUBLISH", issueRevision: true,
    });
    return { result: { ...issueResult(result), corrected }, audit: audit("edition.release", id, { diff: { fileId, corrected } }) };
  });
}

export function withdrawIssue(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = withdrawInput.parse(body);
  return runCommand({ name: "edition.withdraw", actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeIssue(tx, session, id, "publication.withdraw"),
  }, async (tx, { edition }) => {
    assertVersion(edition.version, input.expectedVersion);
    assertTransition(PUBLICATION_TRANSITIONS, edition.publication, "WITHDRAWN");
    const result = await tx.edition.update({
      where: { id },
      data: {
        publication: "WITHDRAWN",
        withdrawnAt: clock.now(),
        withdrawReason: input.reason,
        // Going live again takes a new approval.
        ...NO_APPROVAL,
        version: { increment: 1 },
      },
    });
    await appendChanges(tx, { kind: "ISSUE", objectId: id, action: "WITHDRAW" });
    return { result, audit: audit("edition.withdraw", id, { reason: input.reason }) };
  });
}
