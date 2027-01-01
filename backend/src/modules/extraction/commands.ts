import { Prisma, type Candidate, type CandidateBlock, type CandidateState } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { CommandContext, runCommand, Tx, writeAudit } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { CANDIDATE_TRANSITIONS, RUN_TRANSITIONS } from "@/lib/machines/import";
import { assertTransition } from "@/lib/machines/transition";
import { enqueue } from "@/jobs/queue";
import { assertVersion, authorizeIssue, fileNotFound, issueAssignments, needIssue } from "@/modules/issues/model";

import type { SessionInfo } from "@/modules/auth/session";
import { imageUrl } from "@/modules/media/store";
import { reserveExtraction } from "@/modules/operations/settings";
import { lockArticleSlugCreation, need as needStory, newArticle, writeDraft } from "@/modules/stories/commands";
import { storyAccessWhere } from "@/modules/stories/access";
import { contentOf, lockArticle, storyNotFound, storyResource } from "@/modules/stories/model";
import { can, type Permission, type UserActor } from "@/policy";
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
import { assertCriticalCleared, cleanReasons, currentItem, flagsOf, json, needsReprintDecision, proofFlags, resolutionsOf } from "./proof";
import { latestChange, recordChange, restoreChange, touch, type ProofEffect } from "./history";
import { comparisonPool, sourceKey, visibleStory } from "./reconciliation";
import { sectionTagIds } from "./sections";

const audit = (resourceType: string, action: string, id: number, extra: { reason?: string; diff?: object } = {}) => ({
  action,
  resourceType,
  resourceId: id,
  ...extra,
});
const runAudit = audit.bind(null, "ImportRun");
const candidateAudit = audit.bind(null, "Candidate");

type Run = Awaited<ReturnType<typeof lockRun>>;

function need(actor: UserActor, run: Run, permission: Permission, notFound = runNotFound) {
  needIssue(actor, run.editionFile.edition, permission, notFound);
}

async function authorizeFile(tx: Tx, session: SessionInfo, fileId: number, permission: Permission, notFound = fileNotFound) {
  const file = await tx.editionFile.findUnique({ where: { id: fileId }, select: { editionId: true } });
  if (!file) throw notFound();
  const { actor } = await authorizeIssue(tx, session, file.editionId, permission, notFound);
  return actor;
}

async function authorizeRun(tx: Tx, session: SessionInfo, id: number, permission: Permission, notFound = runNotFound) {
  const run = await tx.importRun.findUnique({ where: { id }, select: { editionFileId: true } });
  if (!run) throw notFound();
  return authorizeFile(tx, session, run.editionFileId, permission, notFound);
}

async function authorizeCandidate(tx: Tx, session: SessionInfo, id: number, permission: Permission = "proof.work") {
  const candidate = await tx.candidate.findUnique({ where: { id }, select: { runId: true } });
  if (!candidate) throw candidateNotFound();
  return authorizeRun(tx, session, candidate.runId, permission, candidateNotFound);
}

const blocked = (message: string, messageHi: string, details?: unknown) =>
  new ApiError("BLOCKED", message, messageHi, details);

// ---------------------------------------------------------------- runs

/** Locks the file, so two requests cannot both start a run on it. */
async function lockFile(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT id FROM "EditionFile" WHERE id = ${id} FOR UPDATE`;
  const file = await tx.editionFile.findUnique({ where: { id }, include: { edition: { include: { assignments: issueAssignments } } } });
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
  new ApiError("CONFLICT", "An extraction is already open for this file", "इस फ़ाइल के पेज पढ़ने का काम पहले से खुला है", { runId });

export function createRun(session: SessionInfo, fileId: number, ctx: CommandContext) {
  return runCommand({ name: "import.run.create", actorId: session.actor.id, input: { fileId }, ctx, authorize: (tx) => authorizeFile(tx, session, fileId, "extraction.run") }, async (tx, actor) => {
    const file = await lockFile(tx, fileId);
    needIssue(actor, file.edition, "extraction.run", fileNotFound);
    const active = await assertCanRun(tx, file);
    if (active) throw alreadyRunning(active);

    const numbers = Array.from({ length: file.pageCount! }, (_, i) => i + 1);
    await reserveExtraction(tx, numbers.length);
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

export function cancelRun(session: SessionInfo, id: number, ctx: CommandContext) {
  return runCommand({ name: "import.run.cancel", actorId: session.actor.id, input: { id }, ctx, authorize: (tx) => authorizeRun(tx, session, id, "extraction.run") }, async (tx, actor) => {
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
export function retryRun(session: SessionInfo, id: number, ctx: CommandContext) {
  return runCommand({ name: "import.run.retry", actorId: session.actor.id, input: { id }, ctx, authorize: (tx) => authorizeRun(tx, session, id, "extraction.run") }, async (tx, actor) => {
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
    if (pages.length) await reserveExtraction(tx, pages.length);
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

export function setRunState(session: SessionInfo, id: number, action: "pause" | "resume" | "manual", body: unknown, ctx: CommandContext) {
  const reason = action === "manual" ? schemas.manualInput.parse(body).reason : undefined;
  return runCommand({
    name: `import.run.${action}`, actorId: session.actor.id, input: { id, reason }, ctx,
    authorize: (tx) => authorizeRun(tx, session, id, "extraction.run"),
  }, async (tx, actor) => {
    const run = await lockRun(tx, id);
    need(actor, run, "extraction.run");
    const state = { pause: "PAUSED", resume: "QUEUED", manual: "REVIEW_READY" } as const;
    const allowed = action === "pause" ? ["QUEUED", "RUNNING"] : action === "resume" ? ["PAUSED"] : ["PARTIAL", "BLOCKED"];
    if (!allowed.includes(run.state)) {
      throw new ApiError("ILLEGAL_TRANSITION", "This action is unavailable in this state", "इस स्थिति में यह काम नहीं हो सकता।");
    }
    const reassemble = action === "manual" && run.state === "BLOCKED";
    const to = reassemble ? "QUEUED" : state[action];
    assertTransition(RUN_TRANSITIONS, run.state, to);
    if (reassemble) {
      await tx.importPage.updateMany({
        where: { runId: id, state: { in: ["PENDING", "RUNNING"] } },
        data: { state: "FAILED", error: "MANUAL_RECOVERY" },
      });
      const job = assembleJob(id);
      await enqueue(tx, { ...job, payload: { ...job.payload, manual: true }, createdById: session.actor.id });
    }
    await tx.importRun.update({ where: { id }, data: { state: to } });
    return { result: { id, state: to }, audit: runAudit(`import.run.${action}`, id, {
      reason,
      diff: { from: run.state, to },
    }) };
  });
}

export function manualStory(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.manualStoryInput.parse(body);
  return runCommand({
    name: "import.manualStory", actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeRun(tx, session, id, "proof.work"),
  }, async (tx, actor) => {
    const run = await lockRun(tx, id);
    need(actor, run, "proof.work");
    if (!["PARTIAL", "BLOCKED", "REVIEW_READY"].includes(run.state)) {
      throw blocked("The run is not open for manual recovery", "अभी हाथ से खबर नहीं जोड़ सकते।");
    }
    const page = await tx.editionPage.findUnique({
      where: { fileId_pageNumber: { fileId: run.editionFileId, pageNumber: input.pageNumber } },
      select: { id: true },
    });
    if (!page) throw new ApiError("NOT_FOUND", "Page not found", "पन्ना नहीं मिला");
    const last = await tx.candidate.aggregate({ where: { runId: id }, _max: { order: true } });
    const created = await tx.candidate.create({
      data: {
        runId: id, kind: "STORY", title: input.title.trim(), order: (last._max.order ?? 0) + 1, touchedAt: clock.now(),
        blocks: { create: {
          pageNumber: input.pageNumber, role: "BODY", source: "MANUAL", text: input.text.trim(), order: 1,
          bbox: [0, 0, 1, 1], provenance: { editionPageId: page.id, sourceHash: run.editionFile.pdfSha256 ?? run.editionFile.sha256 },
        } },
      },
      include: withBlocks,
    });
    await recordChange(tx, run.id, "import.manualStory", [], [created.id]);
    return { result: presentCandidate(created), audit: candidateAudit("import.manualStory", created.id, { diff: { runId: id, pageNumber: input.pageNumber } }) };
  });
}

// ---------------------------------------------------------------- candidates

async function lockRunOfCandidate(tx: Tx, actor: UserActor, candidateId: number) {
  const found = await tx.candidate.findUnique({ where: { id: candidateId }, select: { runId: true } });
  if (!found) throw candidateNotFound();
  const run = await lockRun(tx, found.runId);
  need(actor, run, "proof.work", candidateNotFound);
  if (run.state === "CANCELLED") throw blocked("This extraction was cancelled", "पेज पढ़ने का काम रद्द हो गया");
  return run;
}

/** Read after the run is locked, so nothing can change it underneath. */
async function load(tx: Tx, runId: number, id: number, expectedVersion: number): Promise<FullCandidate> {
  const candidate = await tx.candidate.findFirst({ where: { id, runId }, include: withBlocks });
  if (!candidate) throw candidateNotFound();
  assertVersion(candidate.version, expectedVersion);
  return candidate;
}

async function present(tx: Tx, id: number, actor?: UserActor) {
  const row = await tx.candidate.findUniqueOrThrow({ where: { id }, include: withBlocks });
  if (actor && row.articleId && !await tx.article.count({ where: visibleStory(actor, [row.articleId]) })) row.articleId = null;
  return presentCandidate(row);
}

/** One change to one candidate: lock, version check, the work, audit row. */
function candidateCommand(
  name: string,
  session: SessionInfo,
  id: number,
  input: { expectedVersion: number },
  ctx: CommandContext,
  work: (tx: Tx, candidate: FullCandidate) => Promise<{ reason?: string; diff?: object; data?: Prisma.CandidateUpdateInput }>,
) {
  return runCommand({ name, actorId: session.actor.id, input: { id, ...input }, ctx, authorize: (tx) => authorizeCandidate(tx, session, id) }, async (tx, actor) => {
    const run = await lockRunOfCandidate(tx, actor, id);
    const candidate = await load(tx, run.id, id, input.expectedVersion);
    const { data, ...extra } = await work(tx, candidate);
    await tx.candidate.update({ where: { id }, data: { ...data, ...touch() } });
    await recordChange(tx, run.id, name, [candidate], [id]);
    return { result: await present(tx, id), audit: candidateAudit(name, id, extra) };
  });
}

export function patchCandidate(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.patchInput.parse(body);
  return candidateCommand("candidate.update", session, id, input, ctx, async (tx, candidate) => {
    assertEditable(candidate);
    const { expectedVersion, blocks = [], ...data } = input;
    for (const { id: blockId, ...changes } of blocks) {
      const block = candidate.blocks.find((b) => b.id === blockId);
      if (!block) throw new ApiError("VALIDATION", "That block is not part of this item", "वह खंड इस हिस्से में नहीं है");
      const retyped = changes.text !== undefined && changes.text !== block.text;
      await tx.candidateBlock.update({
        where: { id: blockId },
        data: { ...changes, ...(retyped ? { transcript: block.transcript ?? (block.source === "MANUAL" ? null : block.text), source: "MANUAL" as const } : {}) },
      });
    }
    // Names only: the audit log is permanent, so no page text.
    return { data: { ...data, ...(data.title !== undefined || data.byline !== undefined || blocks.some((b) => b.text !== undefined) ? { flagResolutions: {} } : {}), manualTitle: data.title !== undefined ? true : undefined,
      manualByline: data.byline !== undefined ? true : undefined }, diff: { fields: Object.keys(data), blockIds: blocks.map((b) => b.id) } };
  });
}

const STAFF_EXCLUDED = "EXCLUDED_BY_STAFF";

function changeState(
  name: string,
  to: CandidateState,
  session: SessionInfo,
  id: number,
  input: { expectedVersion: number; reason?: string },
  ctx: CommandContext,
) {
  return candidateCommand(name, session, id, input, ctx, async (tx, candidate) => {
    assertTransition(CANDIDATE_TRANSITIONS, candidate.state, to);
    if (to === "VERIFIED") assertCriticalCleared(candidate);
    const kept = flagsOf(candidate).filter((f) => f.code !== STAFF_EXCLUDED);
    const added = to === "EXCLUDED" ? [{ code: STAFF_EXCLUDED, message: input.reason!, messageHi: input.reason! }] : [];
    return {
      data: { state: to, flags: [...kept, ...added] },
      reason: input.reason,
      diff: { from: candidate.state, to },
    };
  });
}

export const verifyCandidate = (session: SessionInfo, id: number, body: unknown, ctx: CommandContext) =>
  changeState("candidate.verify", "VERIFIED", session, id, schemas.verifyInput.parse(body), ctx);
export const excludeCandidate = (session: SessionInfo, id: number, body: unknown, ctx: CommandContext) =>
  changeState("candidate.exclude", "EXCLUDED", session, id, schemas.reasonInput.parse(body), ctx);
export const reopenCandidate = (session: SessionInfo, id: number, body: unknown, ctx: CommandContext) =>
  changeState("candidate.reopen", "NEEDS_REVIEW", session, id, schemas.reasonInput.parse(body), ctx);

const copyOf = ({ pageNumber, bbox, role, text, transcript, detached, source, confidence, provenance }: CandidateBlock, order: number) => ({
  pageNumber,
  bbox: bbox as Prisma.InputJsonValue,
  role,
  text,
  transcript,
  detached,
  source,
  confidence,
  provenance: provenance == null ? undefined : provenance as Prisma.InputJsonValue,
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
  fields: Pick<Candidate, "kind" | "title" | "byline" | "order"> & Partial<Pick<Candidate, "manualTitle" | "manualByline">>,
) {
  return tx.candidate.create({
    data: {
      ...fields,
      runId,
      sourceIds: sources.map((c) => c.id),
      flags: json(sources.flatMap(flagsOf)),
      touchedAt: clock.now(),
      blocks: { createMany: { data: blocks.map(copyOf) } },
    },
    include: withBlocks,
  });
}

export function splitCandidate(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.splitInput.parse(body);
  return runCommand({ name: "candidate.split", actorId: session.actor.id, input: { id, ...input }, ctx, authorize: (tx) => authorizeCandidate(tx, session, id) }, async (tx, actor) => {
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
          title: isRest && original.manualTitle ? original.title : textOf(blocks, "HEADLINE") ?? (isRest && !hadHeadline ? original.title : null),
          manualTitle: isRest && original.manualTitle,
          byline: isRest && original.manualByline ? original.byline : textOf(blocks, "BYLINE") ?? (isRest && !hadByline ? original.byline : null),
          manualByline: isRest && original.manualByline,
          order: original.order,
        }),
      );
    }
    await tx.candidate.update({ where: { id }, data: { state: "SPLIT", ...touch() } });
    await recordChange(tx, run.id, "candidate.split", [original], [id, ...made.map((c) => c.id)]);
    return {
      result: made.map(presentCandidate),
      audit: candidateAudit("candidate.split", id, { diff: { into: made.map((c) => c.id) } }),
    };
  });
}

/** Blocks follow the order the candidates are listed in. */
export function mergeCandidates(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = schemas.mergeInput.parse(body);
  return runCommand({ name: "candidate.merge", actorId: session.actor.id, input, ctx, authorize: (tx) => authorizeCandidate(tx, session, input.candidates[0].id) }, async (tx, actor) => {
    const run = await lockRunOfCandidate(tx, actor, input.candidates[0].id);
    const sources: FullCandidate[] = [];
    for (const { id, expectedVersion } of input.candidates) {
      const candidate = await load(tx, run.id, id, expectedVersion);
      assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "MERGED");
      sources.push(candidate);
    }
    const story = sources.find((c) => c.kind === "STORY");
    const joinsStory = story && sources.every((c) => c.kind === "STORY" || c.kind === "UNCERTAIN");
    const titled = (joinsStory && story.title ? story : sources.find((c) => c.title));
    const bylined = (joinsStory && story.byline ? story : sources.find((c) => c.byline));
    const merged = await derive(
      tx,
      run.id,
      sources,
      sources.flatMap((c) => c.blocks),
      {
        kind: joinsStory ? "STORY" : sources.every((c) => c.kind === sources[0].kind) ? sources[0].kind : "UNCERTAIN",
        title: titled?.title ?? null,
        byline: bylined?.byline ?? null,
        manualTitle: titled?.manualTitle,
        manualByline: bylined?.manualByline,
        order: Math.min(...sources.map((c) => c.order)),
      },
    );
    const ids = sources.map((c) => c.id);
    for (const id of ids) {
      await tx.candidate.update({ where: { id }, data: { state: "MERGED", ...touch() } });
    }
    await recordChange(tx, run.id, "candidate.merge", sources, [...ids, merged.id]);
    return {
      result: presentCandidate(merged),
      audit: candidateAudit("candidate.merge", merged.id, { diff: { from: ids } }),
    };
  });
}

// ---------------------------------------------------------------- drafts

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function paragraphsHtml(texts: string[]) {
  return (
    texts
      .flatMap((text) => text.split(/\n\s*\n/))
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join("")
      .normalize("NFC") || null
  );
}

function bodyHtml(blocks: CandidateBlock[]) {
  const texts: string[] = [];
  let previous: CandidateBlock | undefined;
  for (const block of blocks) {
    if (block.detached || block.role !== "BODY" || !block.text.trim()) continue;
    const anchor = (block.provenance as { continuesPrevious?: number[] } | null)?.continuesPrevious;
    const previousBox = previous?.bbox;
    if (previous && block.pageNumber === previous.pageNumber && Array.isArray(previousBox)
      && Array.isArray(anchor) && anchor.length === 4 && anchor.every((point, i) => point === previousBox[i])
      && previous.source !== "MANUAL" && block.source !== "MANUAL") {
      const start = texts.pop()!.trimEnd();
      texts.push(start + (start.endsWith("-") ? "" : " ") + block.text.trimStart());
    } else {
      texts.push(block.text);
    }
    previous = block;
  }
  return paragraphsHtml(texts);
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
  blocks = blocks.filter((b) => !b.detached);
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

export function linkStory(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.attachStoryInput.parse(body);
  return runCommand({
    name: "candidate.linkStory", actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: async (tx, replay) => {
      const actor = await authorizeCandidate(tx, session, id);
      const run = await lockRunOfCandidate(tx, actor, id);
      const article = await lockArticle(tx, input.articleId);
      if (!await tx.article.count({ where: visibleStory(actor, [article.id]) })) throw storyNotFound();
      needStory(actor, article, "article.classify");
      if (article.publication === "LIVE") needStory(actor, article, "publication.correct");
      if (!replay) assertVersion(article.version, input.articleVersion);
      return { run, article };
    },
  }, async (tx, { run, article }) => {
    const candidate = await load(tx, run.id, id, input.expectedVersion);
    assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "LINKED");
    if (candidate.kind !== "STORY" || run.editionFile.state !== "READY") {
      throw blocked("Link a verified story from a ready file", "तैयार फ़ाइल की सत्यापित ख़बर जोड़ें।");
    }
    assertCriticalCleared(candidate);
    const addedLinks = await addCitations(tx, article.id, run.editionFileId, candidate);
    if (addedLinks.length) await tx.article.update({ where: { id: article.id }, data: { version: { increment: 1 } } });
    await tx.candidate.update({ where: { id }, data: { state: "LINKED", articleId: article.id, reconciliation: "link", ...touch() } });
    await recordChange(tx, run.id, "candidate.linkStory", [candidate], [id], {
      article: { id: article.id, version: article.version + Number(addedLinks.length > 0), addedLinks },
    });
    return { result: await present(tx, id), audit: candidateAudit("candidate.linkStory", id, {
      diff: { articleId: article.id, editionFileId: run.editionFileId },
    }) };
  });
}

/**
 * The first copied photo is the main picture; the rest follow the text, each
 * with the caption printed after it. No alt text: staff must write it.
 */
function layOut(blocks: FullCandidate["blocks"], photos: Map<number, string>) {
  blocks = blocks.filter((b) => !b.detached);
  const images = blocks.filter((b) => b.role === "IMAGE");
  const names = images.flatMap((b) => photos.get(b.id) ?? []);
  const copied = images.filter((b) => photos.has(b.id));
  const inBody = copied.slice(1);
  const captions = new Map(
    copied.flatMap((image) => {
      const next = blocks[blocks.indexOf(image) + 1];
      return next?.role === "CAPTION" && next.pageNumber === image.pageNumber ? [[image.id, next] as const] : [];
    }),
  );
  const pictures = inBody.map((image) => {
    const caption = captions.get(image.id);
    return `<img src="${imageUrl(photos.get(image.id)!)}">${(caption && paragraphsHtml([caption.text])) ?? ""}`;
  });
  return {
    featuredImage: names[0] ? imageUrl(names[0]) : null,
    imageCaption: copied[0] ? captions.get(copied[0].id)?.text.trim().normalize("NFC") || null : null,
    content: [bodyHtml(blocks), ...pictures].join("") || null,
    names,
    missingImages: images.length - names.length,
  };
}

async function draftFrom(tx: Tx, actor: UserActor, run: Run, candidate: FullCandidate, photos: Map<number, string>, ctx: CommandContext) {
  const links = pageLinks(candidate.blocks);
  const { featuredImage, imageCaption, content, names, missingImages } = layOut(candidate.blocks, photos);
  // Take the story creation lock before inserting any of the shared tags.
  await lockArticleSlugCreation(tx);
  const tagIds = await sectionTagIds(tx, run.id, links.map((link) => link.pageNumber), actor.id, ctx);
  const article = await newArticle(
    tx,
    actor,
    contentOf({
      title: candidate.title ?? "",
      excerpt: textOf(candidate.blocks, "DECK")?.slice(0, 1000).normalize("NFC") ?? null,
      author: candidate.byline,
      content,
      featuredImage,
      imageCaption,
      tagIds,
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
export async function createDrafts(session: SessionInfo, runId: number, body: unknown, ctx: CommandContext) {
  const input = schemas.draftsInput.parse(body);
  // Storage work stays outside the transaction. Whatever it does not keep is deleted.
  const photos = await copyPhotos(session.actor, runId, "items" in input ? input.items.map(({ id }) => id) : input.candidateIds, "items" in input);
  const attached: string[] = [];
  let kept: string[] = [];
  try {
    const result = await draftsCommand(session, runId, input, ctx, photos, attached);
    kept = attached;
    return result;
  } finally {
    await discardPhotos([...photos.values()].filter((name) => !kept.includes(name)));
  }
}

async function previousDraft(tx: Tx, key: ReturnType<typeof sourceKey>) {
  const indexed = await tx.extractedStory.findUnique({
    where: { editionId_pageNumber_fingerprint: key }, select: { article: { select: { id: true, slug: true } } },
  });
  if (indexed) return indexed.article;
  const older = await tx.candidate.findMany({
    where: { articleId: { not: null }, run: { editionFile: { editionId: key.editionId } },
      blocks: key.pageNumber ? { some: { pageNumber: key.pageNumber } } : { none: {} } },
    include: withBlocks, orderBy: { id: "asc" },
  });
  for (const candidate of older) {
    const existing = sourceKey(key.editionId, candidate);
    if (existing.pageNumber !== key.pageNumber || existing.fingerprint !== key.fingerprint) continue;
    const article = await tx.article.findUnique({ where: { id: candidate.articleId! }, select: { id: true, slug: true } });
    if (!article) continue;
    await tx.extractedStory.create({ data: { ...key, articleId: article.id } });
    return article;
  }
}

function draftsCommand(
  session: SessionInfo,
  runId: number,
  input: ReturnType<typeof schemas.draftsInput.parse>,
  ctx: CommandContext,
  photos: Map<number, string>,
  attached: string[],
) {
  return runCommand({
    name: "import.drafts", timeout: 60_000, actorId: session.actor.id, input: { runId, ...input }, ctx,
    authorize: async (tx, replay) => {
      const actor = await authorizeRun(tx, session, runId, "draft.prepare");
      const result = replay?.response as { drafts: { articleId: number | null }[] } | undefined;
      const ids = [...new Set(result?.drafts.flatMap(({ articleId }) => articleId ?? []) ?? [])];
      if (ids.length && await tx.article.count({
        where: { id: { in: ids }, deletedAt: null, AND: [storyAccessWhere(actor)] },
      }) !== ids.length) throw storyNotFound();
      return actor;
    },
  }, async (tx, actor) => {
    const run = await lockRun(tx, runId);
    need(actor, run, "draft.prepare");
    if (!["REVIEW_READY", "PARTIAL", "COMPLETED"].includes(run.state)) {
      throw blocked("This extraction is not ready for drafts", "अभी इन खबरों के ड्राफ़्ट नहीं बन सकते", {
        state: run.state,
      });
    }
    const versions = "items" in input ? new Map(input.items.map((item) => [item.id, item.expectedVersion])) : null;
    const ids = "items" in input ? input.items.map((item) => item.id) : [...new Set(input.candidateIds)];
    const candidates = await tx.candidate.findMany({
      where: { runId, id: { in: ids } },
      include: withBlocks,
      orderBy: byOrder,
    });
    if (candidates.length !== ids.length) {
      throw versions ? candidateNotFound() : new ApiError("VALIDATION", "Some items are not part of this extraction", "कुछ हिस्से इस काम के नहीं हैं");
    }
    for (const candidate of candidates) assertVersion(candidate.version, versions?.get(candidate.id));
    const matches = await comparisonPool(tx, { id: runId, editionFileId: run.editionFileId, editionId: run.editionFile.editionId }, candidates);
    const made = await tx.article.findMany({
      where: { id: { in: candidates.flatMap((c) => (c.articleId ? [c.articleId] : [])) } },
      select: { id: true, slug: true },
    });
    const existing = (c: Candidate) => made.find((a) => a.id === c.articleId);

    // All or nothing, and say everything that is wrong at once.
    const problems = candidates.flatMap((c) => {
      // DRAFT_CREATED with its story since deleted may be drafted again.
      if ((!versions || c.state !== "NEEDS_REVIEW") && c.state !== "VERIFIED" && c.state !== "DRAFT_CREATED" && c.state !== "LINKED") {
        return [problem(c.id, "NOT_VERIFIED", "Verify it first", "पहले इसे सत्यापित करें")];
      }
      if (c.kind !== "STORY") {
        return [problem(c.id, "NOT_A_STORY", "Only stories become drafts", "केवल खबर का ड्राफ़्ट बनता है")];
      }
      if (versions && (c.state === "NEEDS_REVIEW" || c.state === "VERIFIED")) {
        return cleanReasons(c).map((reason) => problem(c.id, "CHECK_PRINT", "Review this item", reason));
      }
      return [];
    });
    if (problems.length) throw blocked("Some items cannot become drafts", "कुछ हिस्सों का ड्राफ़्ट नहीं बन सकता", problems);

    const drafts = [];
    const createdIds = [];
    for (const candidate of candidates) {
      const key = sourceKey(run.editionFile.editionId, candidate);
      let article = existing(candidate) ?? await previousDraft(tx, key);
      assertCriticalCleared(candidate);
      if (!article && candidate.reconciliation !== "separate" && (needsReprintDecision(candidate) || matches(candidate).length)) {
        throw blocked("A possible match needs a decision", "इससे मिलती खबर मिली है। पहले तय करें कि क्या करना है।",
          [problem(candidate.id, "POSSIBLE_MATCH", "Review the match", "मिलती खबर देखें।")]);
      }
      if (candidate.state === "NEEDS_REVIEW") assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "VERIFIED");
      const from = candidate.state === "NEEDS_REVIEW" ? "VERIFIED" : candidate.state;
      const created = !article;
      let missingImages = 0;
      if (!article) {
        if (from === "VERIFIED") assertTransition(CANDIDATE_TRANSITIONS, from, "DRAFT_CREATED");
        const draft = await draftFrom(tx, actor, run, candidate, photos, ctx);
        article = draft.article;
        createdIds.push(article.id);
        await tx.extractedStory.create({ data: { ...key, articleId: article.id } });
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
      if (!created && from === "VERIFIED") {
        assertTransition(CANDIDATE_TRANSITIONS, from, "LINKED");
        let effect: ProofEffect | undefined;
        if (run.editionFile.state === "READY") {
          const locked = await lockArticle(tx, article.id);
          const resource = storyResource(locked);
          const mayAttach = await tx.article.count({ where: visibleStory(actor, [article.id]) }) > 0 &&
            (locked.publication !== "LIVE" || (can(actor, "article.classify", resource).allowed && can(actor, "publication.correct", resource).allowed));
          const addedLinks = mayAttach ? await addCitations(tx, article.id, run.editionFileId, candidate) : [];
          if (addedLinks.length) {
            await tx.article.update({ where: { id: article.id }, data: { version: { increment: 1 } } });
            effect = { article: { id: article.id, version: locked.version + 1, addedLinks } };
          }
        }
        await tx.candidate.update({ where: { id: candidate.id }, data: { state: "LINKED", articleId: article.id, ...touch() } });
        await recordChange(tx, run.id, "candidate.linkRepeated", [candidate], [candidate.id], effect);
      }
      const visible = !!await tx.article.count({ where: {
        id: article.id, deletedAt: null, AND: [storyAccessWhere(actor)],
      } });
      drafts.push({ candidateId: candidate.id, articleId: visible ? article.id : null,
        slug: visible ? article.slug : null, created, missingImages });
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
      audit: runAudit("import.drafts", runId, { diff: { articleIds: createdIds } }),
    };
  });
}

function assertEditable(candidate: FullCandidate) {
  if (candidate.state !== "NEEDS_REVIEW") {
    throw new ApiError("ILLEGAL_TRANSITION", "Reopen it before editing", "बदलने से पहले इसे दोबारा खोलें।");
  }
}

async function addCitations(tx: Tx, articleId: number, editionFileId: number, candidate: FullCandidate) {
  const rows = await tx.articlePageLink.createManyAndReturn({
    skipDuplicates: true,
    data: pageLinks(candidate.blocks).map((link) => ({ ...link, articleId, editionFileId, verified: true })),
    select: { id: true },
  });
  return rows.map(({ id }) => id);
}

export function proofAction(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.proofInput.parse(body);
  const name = `candidate.${input.action}`;
  const ocr = input.action === "ocr" || input.action === "apply-ocr";
  return runCommand({
    name, actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: async (tx) => {
      const actor = await authorizeCandidate(tx, session, id);
      if (ocr) await authorizeCandidate(tx, session, id, "extraction.run");
      return actor;
    },
  }, async (tx, actor) => {
    const run = await lockRunOfCandidate(tx, actor, id);
    const candidate = await load(tx, run.id, id, input.expectedVersion);
    if (ocr) need(actor, run, "extraction.run", candidateNotFound);
    if (input.action === "undo") {
      const change = await latestChange(tx, candidate);
      const effect = change.effect as ProofEffect | null;
      if (effect?.jobId) {
        need(actor, run, "extraction.run", candidateNotFound);
        await tx.job.updateMany({ where: { id: effect.jobId, status: "QUEUED" }, data: { status: "CANCELLED", finishedAt: clock.now() } });
      }
      if (change.action === "candidate.apply-ocr") need(actor, run, "extraction.run", candidateNotFound);
      if (effect?.article && (effect.article.addedLinks.length || effect.article.previousContent)) {
        const article = await lockArticle(tx, effect.article.id);
        if (!await tx.article.count({ where: visibleStory(actor, [article.id]) })) throw storyNotFound();
        needStory(actor, article, "article.classify");
        if (article.publication === "LIVE") needStory(actor, article, "publication.correct");
        assertVersion(article.version, effect.article.version);
        if (effect.article.previousContent) {
          needStory(actor, article, "draft.edit");
          await writeDraft(tx, actor, article, effect.article.previousContent, true);
        }
        await tx.articlePageLink.deleteMany({ where: { articleId: article.id, id: { in: effect.article.addedLinks } } });
        await tx.article.update({ where: { id: article.id }, data: { version: { increment: 1 } } });
      }
      const restored = await restoreChange(tx, change);
      return { result: await present(tx, restored[0] ?? id, actor), audit: candidateAudit(name, id, { diff: { changeId: change.id } }) };
    }
    const before = [candidate];
    let selectedId = id;
    let data: Prisma.CandidateUncheckedUpdateInput = {};
    let effect: ProofEffect | undefined;
    const reason = "reason" in input ? input.reason : undefined;
    if (input.action === "resolve") {
      if (!currentItem(candidate)) assertEditable(candidate);
      if (!proofFlags(candidate).some((f) => f.critical && f.code === input.code)) {
        throw new ApiError("VALIDATION", "No such critical check", "यह ज़रूरी जाँच इस हिस्से में नहीं है।");
      }
      data = { flagResolutions: { ...resolutionsOf(candidate), [input.code]: input.reason } };
    } else if (input.action === "story") {
      if (candidate.state !== "VERIFIED") assertEditable(candidate);
      const ready = cleanReasons(candidate).length === 0;
      if (ready && candidate.state !== "VERIFIED") assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "VERIFIED");
      data = { kind: "STORY", state: ready ? "VERIFIED" : candidate.state };
    } else if (input.action === "restore" || input.action === "ad") {
      const restoredKind = candidate.kind === "AD" ? "UNCERTAIN" : candidate.kind;
      const target = input.action === "ad" ? "EXCLUDED" : "NEEDS_REVIEW";
      if (target !== candidate.state || (input.action === "restore" && candidate.kind !== "AD")) assertTransition(CANDIDATE_TRANSITIONS, candidate.state, target);
      else assertEditable(candidate);
      if (input.action === "restore" && !reason) throw new ApiError("VALIDATION", "A reason is required", "वजह लिखें।");
      data = { state: target, kind: input.action === "ad" ? "AD" : restoredKind,
        flags: json(flagsOf(candidate).filter((f) => f.code !== STAFF_EXCLUDED)), reconciliation: null };
    } else {
      assertEditable(candidate);
      if (input.action === "draw") {
        if (!await tx.editionPage.count({ where: { fileId: run.editionFileId, pageNumber: input.pageNumber, state: "READY" } })) {
          throw new ApiError("NOT_FOUND", "Page not found", "पेज नहीं मिला।");
        }
        await tx.candidateBlock.create({ data: { candidateId: id, pageNumber: input.pageNumber, bbox: input.bbox,
          source: "MANUAL", order: (candidate.blocks[candidate.blocks.length - 1]?.order ?? 0) + 1,
          provenance: { sourceHash: run.editionFile.pdfSha256 ?? run.editionFile.sha256 } } });
      } else if ("blockId" in input) {
        const block = candidate.blocks.find((b) => b.id === input.blockId);
        if (!block) throw candidateNotFound();
        if (input.action === "box" || input.action === "crop") {
          if (input.action === "crop" && Array.isArray(block.bbox) &&
              input.bbox.some((x, i) => i < 2 ? x < Number((block.bbox as number[])[i]) : x > Number((block.bbox as number[])[i]))) {
            throw new ApiError("VALIDATION", "Crop must be inside the box", "कटाई पुराने बॉक्स के अंदर रखें।");
          }
          await tx.candidateBlock.update({ where: { id: block.id }, data: { bbox: input.bbox } });
          data = { flagResolutions: {} };
        } else if (input.action === "detach") {
          if (block.role !== "IMAGE" || block.detached) throw new ApiError("VALIDATION", "Choose an attached photo", "जुड़ी हुई फोटो चुनें।");
          await tx.candidateBlock.update({ where: { id: block.id }, data: { detached: true } });
        } else if (input.action === "relink") {
          if (input.targetId === id) {
            throw new ApiError("VALIDATION", "Choose another story", "दूसरी खबर चुनें।");
          }
          const target = await load(tx, run.id, input.targetId, input.targetVersion);
          assertEditable(target);
          if (target.kind !== "STORY") throw new ApiError("VALIDATION", "Choose a story", "जोड़ने के लिए खबर चुनें।");
          before.push(target);
          const order = (target.blocks[target.blocks.length - 1]?.order ?? 0) + 1;
          const whole = candidate.blocks.length === 1;
          if (whole) {
            assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "MERGED");
            await tx.candidateBlock.create({ data: { ...copyOf(block, order), candidateId: target.id } });
            data = { state: "MERGED" };
            selectedId = target.id;
          } else {
            await tx.candidateBlock.update({ where: { id: block.id }, data: { candidateId: target.id, order } });
            data = { flagResolutions: {} };
          }
          await tx.candidate.update({ where: { id: target.id }, data: { flagResolutions: {},
            flags: whole ? json([...flagsOf(target), ...flagsOf(candidate)]) : undefined, ...touch() } });
        } else if (input.action === "ocr") {
          await reserveExtraction(tx, 1);
          const key = `proof.ocr:${id}:${input.expectedVersion}`;
          await enqueue(tx, { type: "proof.ocr", dedupeKey: key, createdById: actor.id,
            payload: { runId: run.id, candidateId: id, blockId: block.id, fileId: run.editionFileId, pageNumber: block.pageNumber,
              bbox: json(block.bbox), version: input.expectedVersion + 1 } });
          effect = { jobId: (await tx.job.findUniqueOrThrow({ where: { dedupeKey: key }, select: { id: true } })).id };
        } else if (input.action === "apply-ocr") {
          const job = await tx.job.findFirst({ where: { id: input.jobId, type: "proof.ocr", status: "SUCCEEDED" } });
          const payload = job?.payload as { candidateId: number; blockId: number; version: number } | null;
          const result = schemas.ocrResult.safeParse(job?.result);
          if (payload?.candidateId !== id || payload.blockId !== block.id) throw candidateNotFound();
          assertVersion(candidate.version, payload.version);
          if (!result.success || !result.data.text.trim()) throw blocked("No text was read", "इस हिस्से से पाठ नहीं मिला।");
          await tx.candidateBlock.update({ where: { id: block.id }, data: { ...result.data, source: "OCR",
            transcript: block.transcript ?? (block.source === "TEXT" || block.source === "OCR" ? block.text : "") } });
          data = { flagResolutions: {} };
        }
      }
    }
    await tx.candidate.update({ where: { id }, data: { ...data, ...touch() } });
    const change = await recordChange(tx, run.id, name, before, before.map((c) => c.id), effect);
    return { result: await present(tx, selectedId, actor), audit: candidateAudit(name, id, { reason, diff: { changeId: change.id } }) };
  });
}

export function reconcileCandidate(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = schemas.reconcileInput.parse(body);
  if (input.decision !== "revision") {
    return candidateCommand(`candidate.reconcile.${input.decision}`, session, id, input, ctx, async (_tx, candidate) => {
      if (input.decision === "ignore") assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "EXCLUDED");
      else if (candidate.state !== "VERIFIED") assertEditable(candidate);
      return { reason: input.reason, data: { reconciliation: input.decision,
        ...(input.decision === "ignore" && { state: "EXCLUDED", flags: json([...flagsOf(candidate),
          { code: STAFF_EXCLUDED, messageHi: input.reason }]) }) } };
    });
  }
  const name = "candidate.reconcile.revision";
  return runCommand({
    name, actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: async (tx) => {
      const actor = await authorizeCandidate(tx, session, id);
      const run = await lockRunOfCandidate(tx, actor, id);
      const article = await lockArticle(tx, input.articleId);
      if (!await tx.article.count({ where: visibleStory(actor, [article.id]) })) throw storyNotFound();
      needStory(actor, article, "draft.edit", "article.classify");
      if (article.publication === "LIVE") needStory(actor, article, "publication.correct");
      return { actor, run, article };
    },
  }, async (tx, { actor, run, article }) => {
    const candidate = await load(tx, run.id, id, input.expectedVersion);
    assertVersion(article.version, input.articleVersion);
    assertTransition(CANDIDATE_TRANSITIONS, candidate.state, "LINKED");
    assertCriticalCleared(candidate);
    if (candidate.kind !== "STORY" || run.editionFile.state !== "READY") {
      throw blocked("Verify the story and its source first", "पहले इस खबर और इसकी फ़ाइल की जाँच पूरी करें।");
    }
    const prior = input.priorId ? await tx.candidate.findFirst({ where: {
      id: input.priorId, articleId: article.id, runId: { not: run.id }, run: { editionFile: { editionId: run.editionFile.editionId } },
    }, include: withBlocks }) : null;
    if (input.priorId && !prior) throw candidateNotFound();
    const revision = article.workingRevision ?? (article.liveRevisionId
      ? await tx.articleRevision.findUnique({ where: { id: article.liveRevisionId } })
      : null);
    const previousContent = contentOf(revision ?? article);
    const content = { ...previousContent };
    if (prior) {
      if (!prior.manualTitle && content.title === prior.title && candidate.title) content.title = candidate.title;
      if (!prior.manualByline && content.author === prior.byline) content.author = candidate.byline;
      const proofedBody = prior.sourceIds.length > 0 || prior.blocks.some((block) => block.detached || block.source === "MANUAL" ||
        (block.transcript != null && block.transcript !== block.text)) || !!await tx.proofChange.count({ where: {
        runId: prior.runId, candidateIds: { has: prior.id }, undoneAt: null,
        action: { in: ["candidate.update", "candidate.relink", "candidate.apply-ocr"] },
      } });
      if (!proofedBody && content.content === bodyHtml(prior.blocks)) content.content = bodyHtml(candidate.blocks);
    }
    await writeDraft(tx, actor, article, content, true);
    const addedLinks = await addCitations(tx, article.id, run.editionFileId, candidate);
    await tx.article.update({ where: { id: article.id }, data: { version: { increment: 1 } } });
    await tx.candidate.update({ where: { id }, data: { state: "LINKED", articleId: article.id, reconciliation: "revision", ...touch() } });
    await recordChange(tx, run.id, name, [candidate], [id], {
      article: { id: article.id, version: article.version + 1, addedLinks, previousContent },
    });
    return { result: await present(tx, id), audit: candidateAudit(name, id, { diff: { articleId: article.id, priorId: prior?.id } }) };
  });
}
