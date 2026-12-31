import type { Candidate, CandidateBlock, CandidateState, Prisma } from "@/generated/prisma/client";
import { assertCan } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { CommandContext, runCommand, Tx, writeAudit } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { CANDIDATE_TRANSITIONS, RUN_TRANSITIONS } from "@/lib/machines/import";
import { assertTransition } from "@/lib/machines/transition";
import { enqueue } from "@/jobs/queue";
import { assertVersion, issueResource } from "@/modules/issues/model";
import { imageUrl } from "@/modules/media/store";
import { newArticle } from "@/modules/stories/commands";
import { contentOf } from "@/modules/stories/model";
import type { Permission, UserActor } from "@/policy";
import {
  ACTIVE_RUN,
  assembleJob,
  byOrder,
  candidateNotFound,
  FullCandidate,
  lockRun,
  pageJob,
  presentCandidate,
  runJobs,
  runNotFound,
  withBlocks,
} from "./model";
import { copyPhotos, discardPhotos } from "./photos";
import * as schemas from "./schemas";

const audit = (resourceType: string, action: string, id: number, extra: { reason?: string; diff?: object } = {}) => ({
  action,
  resourceType,
  resourceId: id,
  ...extra,
});
const runAudit = audit.bind(null, "ImportRun");
const candidateAudit = audit.bind(null, "Candidate");

type Run = Awaited<ReturnType<typeof lockRun>>;

function need(actor: UserActor, run: Run, permission: Permission) {
  assertCan(actor, permission, issueResource(run.editionFile.edition));
}

const blocked = (message: string, messageHi: string, details?: unknown) =>
  new ApiError("BLOCKED", message, messageHi, details);

// ---------------------------------------------------------------- runs

/** Locks the file, so two requests cannot both start a run on it. */
async function lockFile(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT id FROM "EditionFile" WHERE id = ${id} FOR UPDATE`;
  const file = await tx.editionFile.findUnique({ where: { id }, include: { edition: true } });
  if (!file) throw new ApiError("NOT_FOUND", "File not found", "फ़ाइल नहीं मिली");
  return file;
}

async function assertCanRun(tx: Tx, file: Awaited<ReturnType<typeof lockFile>>) {
  if (file.state !== "READY" || !file.pageCount) throw blocked("The file is not ready", "फ़ाइल अभी तैयार नहीं है");
  const active = await tx.importRun.findFirst({
    where: { editionFileId: file.id, state: { in: ACTIVE_RUN } },
    select: { id: true },
  });
  return active?.id;
}

const alreadyRunning = (runId: number) =>
  new ApiError("CONFLICT", "An extraction is already open for this file", "इस फ़ाइल का निष्कर्षण पहले से जारी है", { runId });

export function createRun(actor: UserActor, fileId: number, ctx: CommandContext) {
  return runCommand({ name: "import.run.create", actorId: actor.id, input: { fileId }, ctx }, async (tx) => {
    const file = await lockFile(tx, fileId);
    assertCan(actor, "extraction.run", issueResource(file.edition));
    const active = await assertCanRun(tx, file);
    if (active) throw alreadyRunning(active);

    const numbers = Array.from({ length: file.pageCount! }, (_, i) => i + 1);
    const run = await tx.importRun.create({
      data: {
        editionFileId: fileId,
        createdById: actor.id,
        pages: { createMany: { data: numbers.map((pageNumber) => ({ pageNumber })) } },
      },
    });
    for (const n of numbers) await enqueue(tx, { ...pageJob(run.id, n), createdById: actor.id });
    return {
      result: { id: run.id, state: run.state },
      audit: runAudit("import.run.create", run.id, { diff: { editionFileId: fileId, pages: numbers.length } }),
    };
  });
}

export function cancelRun(actor: UserActor, id: number, ctx: CommandContext) {
  return runCommand({ name: "import.run.cancel", actorId: actor.id, input: { id }, ctx }, async (tx) => {
    const run = await lockRun(tx, id);
    need(actor, run, "extraction.run");
    assertTransition(RUN_TRANSITIONS, run.state, "CANCELLED");
    await tx.importRun.update({ where: { id }, data: { state: "CANCELLED" } });
    // A job a worker holds now is left to it; it sees the state and writes nothing.
    await tx.job.updateMany({
      where: { OR: runJobs(id), status: "QUEUED" },
      data: { status: "CANCELLED", finishedAt: clock.now() },
    });
    return { result: { id, state: "CANCELLED" as const }, audit: runAudit("import.run.cancel", id) };
  });
}

/** Failed pages only: pages that were read are not read again. */
export function retryRun(actor: UserActor, id: number, ctx: CommandContext) {
  return runCommand({ name: "import.run.retry", actorId: actor.id, input: { id }, ctx }, async (tx) => {
    const found = await tx.importRun.findUnique({ where: { id }, select: { editionFileId: true } });
    if (!found) throw runNotFound();
    // File before run, the same order as createRun takes them.
    const file = await lockFile(tx, found.editionFileId);
    const run = await lockRun(tx, id);
    need(actor, run, "extraction.run");
    const state = run.state === "FAILED" ? "QUEUED" : "RUNNING";
    if (run.state !== "PARTIAL" && run.state !== "FAILED") {
      throw new ApiError("ILLEGAL_TRANSITION", undefined, undefined, { from: run.state, to: state });
    }
    assertTransition(RUN_TRANSITIONS, run.state, state);
    const active = await assertCanRun(tx, file);
    if (active && active !== id) throw alreadyRunning(active);

    const pages = await tx.importPage.findMany({
      where: { runId: id, state: run.state === "FAILED" ? { not: "DONE" } : "FAILED" },
      orderBy: { pageNumber: "asc" },
    });
    await tx.importPage.updateMany({
      where: { id: { in: pages.map((p) => p.id) } },
      data: { state: "PENDING", error: null },
    });
    for (const p of pages) await enqueue(tx, { ...pageJob(id, p.pageNumber), createdById: actor.id });
    if (!pages.length) {
      if (run.state === "PARTIAL") throw blocked("There are no failed pages", "कोई विफल पन्ना नहीं है");
      await enqueue(tx, { ...assembleJob(id), createdById: actor.id });
    } else {
      // The last page inserts it again. A dead one left behind would fail the run.
      await tx.job.updateMany({
        where: { dedupeKey: assembleJob(id).dedupeKey, status: "DEAD" },
        data: { status: "CANCELLED" },
      });
    }
    await tx.importRun.update({ where: { id }, data: { state } });
    const numbers = pages.map((p) => p.pageNumber);
    return {
      result: { id, state, pages: numbers },
      audit: runAudit("import.run.retry", id, { diff: { pages: numbers } }),
    };
  });
}

// ---------------------------------------------------------------- candidates

async function lockRunOfCandidate(tx: Tx, actor: UserActor, candidateId: number) {
  const found = await tx.candidate.findUnique({ where: { id: candidateId }, select: { runId: true } });
  if (!found) throw candidateNotFound();
  const run = await lockRun(tx, found.runId);
  need(actor, run, "proof.work");
  if (run.state === "CANCELLED") throw blocked("This extraction was cancelled", "यह निष्कर्षण रद्द किया गया था");
  return run;
}

/** Read after the run is locked, so nothing can change it underneath. */
async function load(tx: Tx, runId: number, id: number, expectedVersion: number): Promise<FullCandidate> {
  const candidate = await tx.candidate.findFirst({ where: { id, runId }, include: withBlocks });
  if (!candidate) throw candidateNotFound();
  assertVersion(candidate.version, expectedVersion);
  return candidate;
}

const touch = () => ({ touchedAt: clock.now(), version: { increment: 1 } });

async function present(tx: Tx, id: number) {
  return presentCandidate(await tx.candidate.findUniqueOrThrow({ where: { id }, include: withBlocks }));
}

/** One change to one candidate: lock, version check, the work, audit row. */
function candidateCommand(
  name: string,
  actor: UserActor,
  id: number,
  input: { expectedVersion: number },
  ctx: CommandContext,
  work: (tx: Tx, candidate: FullCandidate) => Promise<{ reason?: string; diff?: object; data?: Prisma.CandidateUpdateInput }>,
) {
  return runCommand({ name, actorId: actor.id, input: { id, ...input }, ctx }, async (tx) => {
    const run = await lockRunOfCandidate(tx, actor, id);
    const candidate = await load(tx, run.id, id, input.expectedVersion);
    const { data, ...extra } = await work(tx, candidate);
    await tx.candidate.update({ where: { id }, data: { ...data, ...touch() } });
    return { result: await present(tx, id), audit: candidateAudit(name, id, extra) };
  });
}

export function patchCandidate(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.patchInput.parse(body);
  return candidateCommand("candidate.update", actor, id, input, ctx, async (tx, candidate) => {
    // What was verified must not change unnoticed: reopen it first.
    if (candidate.state !== "NEEDS_REVIEW") {
      throw new ApiError("ILLEGAL_TRANSITION", "Reopen it before editing", "बदलने से पहले इसे दोबारा खोलें", {
        from: candidate.state,
        to: "NEEDS_REVIEW",
      });
    }
    const { expectedVersion, blocks = [], ...data } = input;
    for (const { id: blockId, ...changes } of blocks) {
      const block = candidate.blocks.find((b) => b.id === blockId);
      if (!block) throw new ApiError("VALIDATION", "That block is not part of this item", "वह खंड इस हिस्से में नहीं है");
      const retyped = changes.text !== undefined && changes.text !== block.text;
      await tx.candidateBlock.update({
        where: { id: blockId },
        data: { ...changes, ...(retyped ? { source: "MANUAL" as const } : {}) },
      });
    }
    // Names only: the audit log is permanent, so no page text.
    return { data, diff: { fields: Object.keys(data), blockIds: blocks.map((b) => b.id) } };
  });
}

type Flag = { code: string; message: string; messageHi: string; page?: number };
const flagsOf = (candidate: Pick<Candidate, "flags">) => (Array.isArray(candidate.flags) ? (candidate.flags as Flag[]) : []);
const STAFF_EXCLUDED = "EXCLUDED_BY_STAFF";

function changeState(
  name: string,
  to: CandidateState,
  actor: UserActor,
  id: number,
  input: { expectedVersion: number; reason?: string },
  ctx: CommandContext,
) {
  return candidateCommand(name, actor, id, input, ctx, async (tx, candidate) => {
    assertTransition(CANDIDATE_TRANSITIONS, candidate.state, to);
    const kept = flagsOf(candidate).filter((f) => f.code !== STAFF_EXCLUDED);
    const added = to === "EXCLUDED" ? [{ code: STAFF_EXCLUDED, message: input.reason!, messageHi: input.reason! }] : [];
    return {
      data: { state: to, flags: [...kept, ...added] },
      reason: input.reason,
      diff: { from: candidate.state, to },
    };
  });
}

export const verifyCandidate = (actor: UserActor, id: number, body: unknown, ctx: CommandContext) =>
  changeState("candidate.verify", "VERIFIED", actor, id, schemas.verifyInput.parse(body), ctx);
export const excludeCandidate = (actor: UserActor, id: number, body: unknown, ctx: CommandContext) =>
  changeState("candidate.exclude", "EXCLUDED", actor, id, schemas.reasonInput.parse(body), ctx);
export const reopenCandidate = (actor: UserActor, id: number, body: unknown, ctx: CommandContext) =>
  changeState("candidate.reopen", "NEEDS_REVIEW", actor, id, schemas.reasonInput.parse(body), ctx);

const copyOf = ({ pageNumber, bbox, role, text, source, confidence }: CandidateBlock, order: number) => ({
  pageNumber,
  bbox: bbox as Prisma.InputJsonValue,
  role,
  text,
  source,
  confidence,
  order,
});

const textOf = (blocks: CandidateBlock[], role: CandidateBlock["role"]) =>
  blocks
    .filter((b) => b.role === role)
    .map((b) => b.text.trim())
    .filter(Boolean)
    .join(" ") || null;

/** A candidate a person made, from copies of blocks. The sources keep theirs. */
function derive(
  tx: Tx,
  runId: number,
  sources: Candidate[],
  blocks: CandidateBlock[],
  fields: Pick<Candidate, "kind" | "title" | "byline" | "order">,
) {
  return tx.candidate.create({
    data: {
      ...fields,
      runId,
      sourceIds: sources.map((c) => c.id),
      flags: sources.flatMap(flagsOf),
      touchedAt: clock.now(),
      blocks: { createMany: { data: blocks.map(copyOf) } },
    },
    include: withBlocks,
  });
}

export function splitCandidate(actor: UserActor, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.splitInput.parse(body);
  return runCommand({ name: "candidate.split", actorId: actor.id, input: { id, ...input }, ctx }, async (tx) => {
    const run = await lockRunOfCandidate(tx, actor, id);
    const original = await load(tx, run.id, id, input.expectedVersion);
    assertTransition(CANDIDATE_TRANSITIONS, original.state, "SPLIT");

    const chosen = new Set(input.blockIds);
    const moved = original.blocks.filter((b) => chosen.has(b.id));
    const rest = original.blocks.filter((b) => !chosen.has(b.id));
    if (moved.length !== chosen.size || !rest.length) {
      throw new ApiError("VALIDATION", "Choose some of this item's blocks, not all", "इस हिस्से के कुछ खंड चुनें, सभी नहीं");
    }
    // A part takes its own headline. Only the remainder may keep a title no block carries.
    const hadHeadline = original.blocks.some((b) => b.role === "HEADLINE");
    const hadByline = original.blocks.some((b) => b.role === "BYLINE");
    const made = [];
    for (const [blocks, isRest] of [[rest, true], [moved, false]] as const) {
      made.push(
        await derive(tx, run.id, [original], blocks, {
          kind: original.kind,
          title: textOf(blocks, "HEADLINE") ?? (isRest && !hadHeadline ? original.title : null),
          byline: textOf(blocks, "BYLINE") ?? (isRest && !hadByline ? original.byline : null),
          order: original.order,
        }),
      );
    }
    await tx.candidate.update({ where: { id }, data: { state: "SPLIT", ...touch() } });
    return {
      result: made.map(presentCandidate),
      audit: candidateAudit("candidate.split", id, { diff: { into: made.map((c) => c.id) } }),
    };
  });
}

/** Blocks follow the order the candidates are listed in. */
export function mergeCandidates(actor: UserActor, body: unknown, ctx: CommandContext) {
  const input = schemas.mergeInput.parse(body);
  return runCommand({ name: "candidate.merge", actorId: actor.id, input, ctx }, async (tx) => {
    const run = await lockRunOfCandidate(tx, actor, input.candidates[0].id);
    const sources: FullCandidate[] = [];
    for (const { id, expectedVersion } of input.candidates) {
      const candidate = await load(tx, run.id, id, expectedVersion);
      assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "MERGED");
      sources.push(candidate);
    }
    const merged = await derive(
      tx,
      run.id,
      sources,
      sources.flatMap((c) => c.blocks),
      {
        kind: sources.every((c) => c.kind === sources[0].kind) ? sources[0].kind : "UNCERTAIN",
        title: sources.find((c) => c.title)?.title ?? null,
        byline: sources.find((c) => c.byline)?.byline ?? null,
        order: Math.min(...sources.map((c) => c.order)),
      },
    );
    const ids = sources.map((c) => c.id);
    for (const id of ids) {
      await tx.candidate.update({ where: { id }, data: { state: "MERGED", ...touch() } });
    }
    return {
      result: presentCandidate(merged),
      audit: candidateAudit("candidate.merge", merged.id, { diff: { from: ids } }),
    };
  });
}

// ---------------------------------------------------------------- drafts

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The words exactly as read or typed; blank lines separate paragraphs. */
function bodyHtml(blocks: CandidateBlock[]) {
  return (
    blocks
      .filter((b) => b.role === "BODY" || b.role === "CAPTION")
      .flatMap((b) => b.text.split(/\n\s*\n/))
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join("")
      .normalize("NFC") || null
  );
}

type Region = { x: number; y: number; w: number; h: number };

/** Block boxes are [x0, y0, x1, y1] as fractions of the page. */
function region(bbox: unknown): Region | null {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every((v) => Number.isFinite(v))) return null;
  const [x0, y0, x1, y1] = (bbox as number[]).map((v) => Math.min(Math.max(v, 0), 1));
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: round(x1 - x0), h: round(y1 - y0) } : null;
}

function pageLinks(blocks: CandidateBlock[]) {
  const pages = [...new Set(blocks.map((b) => b.pageNumber))].sort((a, b) => a - b);
  return pages.map((pageNumber) => ({
    pageNumber,
    regions: blocks
      .filter((b) => b.pageNumber === pageNumber)
      .map((b) => region(b.bbox))
      .filter((r): r is Region => !!r)
      // The most that the page-link editor accepts.
      .slice(0, 50),
  }));
}

/**
 * The first copied photo is the main picture; the rest follow the text, each
 * with the caption printed after it. No alt text: staff must write it.
 */
function layOut(blocks: FullCandidate["blocks"], photos: Map<number, string>) {
  const images = blocks.filter((b) => b.role === "IMAGE");
  const names = images.flatMap((b) => photos.get(b.id) ?? []);
  const inBody = images.filter((b) => photos.has(b.id)).slice(1);
  const captions = new Map(
    inBody.flatMap((image) => {
      const next = blocks[blocks.indexOf(image) + 1];
      return next?.role === "CAPTION" && next.pageNumber === image.pageNumber ? [[image.id, next] as const] : [];
    }),
  );
  const moved = new Set<CandidateBlock>(captions.values());
  const pictures = inBody.map((image) => {
    const caption = captions.get(image.id);
    return `<img src="${imageUrl(photos.get(image.id)!)}">${(caption && bodyHtml([caption])) ?? ""}`;
  });
  return {
    featuredImage: names[0] ? imageUrl(names[0]) : null,
    content: [bodyHtml(blocks.filter((b) => !moved.has(b))), ...pictures].join("") || null,
    names,
    missingImages: images.length - names.length,
  };
}

async function draftFrom(tx: Tx, actor: UserActor, run: Run, candidate: FullCandidate, photos: Map<number, string>) {
  const links = pageLinks(candidate.blocks);
  const { featuredImage, content, names, missingImages } = layOut(candidate.blocks, photos);
  const article = await newArticle(
    tx,
    actor,
    contentOf({
      title: candidate.title ?? "",
      excerpt: textOf(candidate.blocks, "DECK")?.slice(0, 1000).normalize("NFC") ?? null,
      author: candidate.byline,
      content,
      featuredImage,
    }),
    { editionId: run.editionFile.editionId, pdfPageNumber: links[0]?.pageNumber ?? null },
  );
  await tx.articlePageLink.createMany({
    data: links.map((l) => ({
      ...l,
      articleId: article.id,
      editionFileId: run.editionFileId,
      // A replaced file means someone has to look again.
      verified: run.editionFile.state === "READY",
    })),
  });
  return { article, names, missingImages };
}

const problem = (candidateId: number, code: string, message: string, messageHi: string) => ({
  candidateId,
  code,
  message,
  messageHi,
});

/** Makes DRAFT stories. Never submits, approves or publishes. */
export async function createDrafts(actor: UserActor, runId: number, body: unknown, ctx: CommandContext) {
  const input = schemas.draftsInput.parse(body);
  // Storage work stays outside the transaction. Whatever it does not keep is deleted.
  const photos = await copyPhotos(actor, runId, input.candidateIds);
  const attached: string[] = [];
  let kept: string[] = [];
  try {
    const result = await draftsCommand(actor, runId, input, ctx, photos, attached);
    kept = attached;
    return result;
  } finally {
    await discardPhotos([...photos.values()].filter((name) => !kept.includes(name)));
  }
}

function draftsCommand(
  actor: UserActor,
  runId: number,
  input: { candidateIds: number[] },
  ctx: CommandContext,
  photos: Map<number, string>,
  attached: string[],
) {
  return runCommand({ name: "import.drafts", actorId: actor.id, input: { runId, ...input }, ctx }, async (tx) => {
    const run = await lockRun(tx, runId);
    need(actor, run, "draft.prepare");
    if (!["REVIEW_READY", "PARTIAL", "COMPLETED"].includes(run.state)) {
      throw blocked("This extraction is not ready for drafts", "इस निष्कर्षण से अभी ड्राफ़्ट नहीं बन सकते", {
        state: run.state,
      });
    }
    const ids = [...new Set(input.candidateIds)];
    const candidates = await tx.candidate.findMany({
      where: { runId, id: { in: ids } },
      include: withBlocks,
      orderBy: byOrder,
    });
    if (candidates.length !== ids.length) {
      throw new ApiError("VALIDATION", "Some items are not part of this extraction", "कुछ हिस्से इस निष्कर्षण के नहीं हैं");
    }
    const made = await tx.article.findMany({
      where: { id: { in: candidates.flatMap((c) => (c.articleId ? [c.articleId] : [])) } },
      select: { id: true, slug: true },
    });
    const existing = (c: Candidate) => (c.state === "DRAFT_CREATED" ? made.find((a) => a.id === c.articleId) : undefined);

    // All or nothing, and say everything that is wrong at once.
    const problems = candidates.flatMap((c) => {
      // DRAFT_CREATED with its story since deleted may be drafted again.
      if (c.state !== "VERIFIED" && c.state !== "DRAFT_CREATED") {
        return [problem(c.id, "NOT_VERIFIED", "Verify it first", "पहले इसे सत्यापित करें")];
      }
      if (c.kind !== "STORY") {
        return [problem(c.id, "NOT_A_STORY", "Only stories become drafts", "केवल खबर का ड्राफ़्ट बनता है")];
      }
      return [];
    });
    if (problems.length) throw blocked("Some items cannot become drafts", "कुछ हिस्सों का ड्राफ़्ट नहीं बन सकता", problems);

    const drafts = [];
    for (const candidate of candidates) {
      let article: { id: number; slug: string } | undefined = existing(candidate);
      const created = !article;
      let missingImages = 0;
      if (!article) {
        if (candidate.state === "VERIFIED") assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "DRAFT_CREATED");
        const draft = await draftFrom(tx, actor, run, candidate, photos);
        article = draft.article;
        missingImages = draft.missingImages;
        for (const name of draft.names) {
          await writeAudit(tx, actor.id, ctx.correlationId, { action: "media.upload", resourceType: "Media", resourceId: name });
        }
        attached.push(...draft.names);
        await tx.candidate.update({
          where: { id: candidate.id },
          data: { state: "DRAFT_CREATED", articleId: article.id, ...touch() },
        });
        await writeAudit(tx, actor.id, ctx.correlationId, {
          action: "article.create",
          resourceType: "Article",
          resourceId: article.id,
          diff: { candidateId: candidate.id },
        });
      }
      drafts.push({ candidateId: candidate.id, articleId: article.id, slug: article.slug, created, missingImages });
    }

    let state = run.state;
    const open = await tx.candidate.count({
      where: { runId, OR: [{ state: "NEEDS_REVIEW" }, { state: "VERIFIED", kind: "STORY" }] },
    });
    if (state === "REVIEW_READY" && !open) {
      assertTransition(RUN_TRANSITIONS, state, "COMPLETED");
      state = "COMPLETED";
      await tx.importRun.update({ where: { id: runId }, data: { state } });
    }
    return {
      result: { runId, state, drafts },
      audit: runAudit("import.drafts", runId, { diff: { articleIds: drafts.filter((d) => d.created).map((d) => d.articleId) } }),
    };
  });
}
