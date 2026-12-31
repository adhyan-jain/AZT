import { createHash } from "node:crypto";
import { z } from "zod";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import type { Readable } from "node:stream";
import type { EditionFile, EditionPage, Prisma } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { CommandContext, runCommand, Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { FILE_TRANSITIONS } from "@/lib/machines/issue";
import { RUN_TRANSITIONS } from "@/lib/machines/import";
import { assertTransition } from "@/lib/machines/transition";
import { enqueue } from "@/jobs/queue";
import type { SessionInfo } from "@/modules/auth/session";
import type { UserActor } from "@/policy";
import { assertVersion, authorizeIssue, fileNotFound, issueAssignments, keys, needIssue, NO_APPROVAL } from "./model";
import { createFileInput, intakeKind, pageLabelsInput } from "./schemas";

/**
 * Files that make an upload a duplicate. Replaced files, and any older than the
 * public one, do not count: sending those bytes again is how to roll back.
 */
const duplicateScope = (liveFileId: number | null) => ({
  state: { notIn: ["CANCELLED" as const, "REPLACED" as const] },
  id: { gte: liveFileId ?? 0 },
});

export const prepareKey = (fileId: number) => `edition.prepare:${fileId}`;

const partCount = (file: EditionFile) => Math.ceil(file.size / file.partSize);
const partBytes = (file: EditionFile, n: number) =>
  n < partCount(file) ? file.partSize : file.size - (n - 1) * file.partSize;

const audit = (action: string, fileId: number, diff?: Prisma.InputJsonValue) => ({
  action,
  resourceType: "EditionFile",
  resourceId: fileId,
  diff,
});

/** Loads a file and checks that the actor manages files on its issue. */
async function authorise(db: Tx | typeof prisma, actor: UserActor, fileId: number) {
  const file = await db.editionFile.findUnique({ where: { id: fileId }, include: { edition: { include: { assignments: issueAssignments } } } });
  if (!file) throw fileNotFound();
  needIssue(actor, file.edition, "file.manage", fileNotFound);
  return file;
}

const target = (file: EditionFile) => ({
  Bucket,
  Key: keys.intake(file.editionId, file.id, file.kind),
  UploadId: file.uploadId!,
});

/** Parts already stored, so an interrupted upload can continue. */
async function storedParts(file: EditionFile) {
  if (!file.uploadId) return [];
  // The largest Quark project is 308 parts, within one page of 1000.
  const listed = await s3Client.send(new ListPartsCommand(target(file)));
  return (listed.Parts ?? []).filter((p) => p.Size === partBytes(file, p.PartNumber!));
}

async function authorizeFile(tx: Tx, session: SessionInfo, fileId: number) {
  const before = await tx.editionFile.findUnique({ where: { id: fileId }, select: { editionId: true } });
  if (!before) throw fileNotFound();
  const { actor, edition } = await authorizeIssue(tx, session, before.editionId, "file.manage", fileNotFound);
  const file = await tx.editionFile.findUnique({ where: { id: fileId } });
  if (!file) throw fileNotFound();
  return { actor, file, edition };
}

const allParts = (file: EditionFile) => Array.from({ length: partCount(file) }, (_, i) => i + 1);

async function uploadedParts(file: EditionFile) {
  if (file.state !== "UPLOADING" && file.state !== "INTERRUPTED") return allParts(file);
  try {
    return (await storedParts(file)).map((p) => p.PartNumber!);
  } catch (error) {
    if (!(error instanceof Error) || error.name !== "NoSuchUpload") throw error;
    const Key = keys.intake(file.editionId, file.id, file.kind);
    const object = await s3Client.send(new HeadObjectCommand({ Bucket, Key }));
    if (object.ContentLength !== file.size) throw error;
    return allParts(file);
  }
}

function signature(kind: EditionFile["kind"], head: Buffer) {
  switch (kind) {
    case "QUARK": return ["IIXPR3", "MMXPR3"].includes(head.subarray(2, 8).toString("latin1"));
    case "BUNDLE": return head.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4]));
    case "TEXT": return true;
    case "PDF": return head.subarray(0, 5).toString("latin1") === "%PDF-";
  }
}

const typeError = (kind: EditionFile["kind"]) => ({
  code: kind === "PDF" ? "NOT_A_PDF" : "BAD_SOURCE_SIGNATURE",
  message: "The file signature does not match its type",
  messageHi: kind === "PDF" ? "यह PDF फ़ाइल नहीं है" : "फ़ाइल के अंदर का प्रकार उसके नाम से मेल नहीं खाता।",
});

export function createFile(session: SessionInfo, editionId: number, body: unknown, ctx: CommandContext) {
  const input = createFileInput.parse(body);
  const kind = intakeKind(input.name);
  return runCommand({ name: "editionFile.create", actorId: session.actor.id, input: { editionId, ...input }, ctx,
    authorize: async (tx) => {
      const access = await authorizeIssue(tx, session, editionId, "file.manage");
      const source = input.exportForId
        ? await tx.editionFile.findFirst({ where: { id: input.exportForId, editionId, kind: "QUARK" } })
        : null;
      if (input.exportForId && !source) throw fileNotFound();
      return { ...access, source };
    },
  }, async (tx, { actor, edition, source }) => {
    if (source) {
      const busy = await tx.editionFile.findFirst({
        where: { exportForId: source.id, state: { in: ["UPLOADING", "CHECKING", "INTERRUPTED"] },
          ...(input.sha256 ? { sha256: { not: input.sha256 } } : {}) },
      });
      const existingExport = input.sha256 && await tx.editionFile.findFirst({
        where: { exportForId: source.id, sha256: input.sha256, state: { in: ["UPLOADING", "CHECKING", "READY", "INTERRUPTED"] } },
      });
      if (!existingExport && (source.state !== "NEEDS_EXPORT" || busy)) {
        throw new ApiError("BLOCKED", "This source cannot accept another PDF yet", "इस Quark फ़ाइल की PDF अभी नहीं बदली जा सकती।");
      }
    }

    const existing = input.sha256
      ? await tx.editionFile.findFirst({
          where: { editionId, kind, exportForId: input.exportForId ?? null, sha256: input.sha256, size: input.size, ...duplicateScope(kind === "PDF" || kind === "BUNDLE" ? edition.liveFileId : null) },
          orderBy: { id: "desc" },
        })
      : null;
    let file = existing;
    if (file?.state === "INTERRUPTED") {
      assertTransition(FILE_TRANSITIONS, file.state, "UPLOADING");
      file = await tx.editionFile.update({ where: { id: file.id }, data: { state: "UPLOADING" } });
    }
    if (!file) {
      const row = await tx.editionFile.create({ data: { ...input, kind, validation: "QUARANTINED", editionId, createdById: actor.id } });
      const { UploadId } = await s3Client.send(
        new CreateMultipartUploadCommand({
          Bucket,
          Key: keys.intake(editionId, row.id, kind),
          ContentType: kind === "PDF" ? "application/pdf" : "application/octet-stream",
        }),
      );
      file = await tx.editionFile.update({ where: { id: row.id }, data: { uploadId: UploadId } });
    }
    return {
      result: { fileId: file.id, partSize: file.partSize, state: file.state, uploadedParts: await uploadedParts(file) },
      audit: audit(existing ? "editionFile.resume" : "editionFile.create", file.id),
    };
  });
}

export function putPart(session: SessionInfo, fileId: number, n: number, body: unknown, ctx: CommandContext) {
  const bytes = z.instanceof(Buffer, { error: "भाग को मूल बाइट में भेजें" });
  return runCommand({
    name: "editionFile.part", actorId: session.actor.id, authorize: (tx) => authorizeFile(tx, session, fileId), input: { fileId, n, hash: Buffer.isBuffer(body) ? createHash("sha256").update(body).digest("hex") : null },
    ctx, timeout: 120_000,
  }, async (_tx, { file }) => {
    if (file.state !== "UPLOADING") throw new ApiError("ILLEGAL_TRANSITION", "This upload is closed", "यह अपलोड बंद हो चुका है");
    const buffer = bytes.parse(body);
    if (n > partCount(file) || buffer.length !== partBytes(file, n)) {
      throw new ApiError("VALIDATION", "Wrong part number or size", "भाग की संख्या या आकार गलत है", {
        parts: partCount(file),
        expectedSize: n <= partCount(file) ? partBytes(file, n) : undefined,
      });
    }
    if (n === 1 && !signature(file.kind, buffer)) {
      const problem = typeError(file.kind);
      throw new ApiError("VALIDATION", problem.message, problem.messageHi);
    }
    await s3Client.send(new UploadPartCommand({ ...target(file), PartNumber: n, Body: buffer }));
    return { result: { partNumber: n, size: buffer.length }, audit: audit("editionFile.part", file.id, { partNumber: n }) };
  });
}

/** Joins the parts (once) and returns the hash and signature of the stored bytes. */
async function assemble(file: EditionFile) {
  const object = { Bucket, Key: keys.intake(file.editionId, file.id, file.kind) };
  try {
    const parts = await storedParts(file);
    if (parts.length !== partCount(file)) {
      const have = new Set(parts.map((p) => p.PartNumber));
      const missing = Array.from({ length: partCount(file) }, (_, i) => i + 1).filter((n) => !have.has(n));
      throw new ApiError("BLOCKED", "Some parts have not arrived", "कुछ भाग अभी नहीं पहुँचे हैं", { missingParts: missing });
    }
    await s3Client.send(
      new CompleteMultipartUploadCommand({
        ...target(file),
        MultipartUpload: { Parts: parts.map(({ PartNumber, ETag }) => ({ PartNumber, ETag })) },
      }),
    );
  } catch (error) {
    // Another request may have completed it already.
    const done = await s3Client.send(new HeadObjectCommand(object)).catch(() => null);
    if (!done) throw error;
  }
  const { Body } = await s3Client.send(new GetObjectCommand(object));
  const hash = createHash("sha256");
  let size = 0;
  let head = Buffer.alloc(0);
  for await (const chunk of Body as Readable) {
    if (head.length < 8) head = Buffer.concat([head, chunk.subarray(0, 8 - head.length)]);
    hash.update(chunk);
    size += chunk.length;
  }
  return { sha256: hash.digest("hex"), validSignature: signature(file.kind, head), size };
}

export async function completeFile(session: SessionInfo, fileId: number, ctx: CommandContext) {
  const before = await authorise(prisma, session.actor, fileId);
  // Slow storage work stays outside the transaction.
  const stored = before.state === "UPLOADING" ? await assemble(before) : null;

  const result = await runCommand<{ fileId: number; state: EditionFile["state"]; sha256?: string; duplicateOf?: number }, Awaited<ReturnType<typeof authorizeFile>>>(
    { name: "editionFile.complete", actorId: session.actor.id, authorize: (tx) => authorizeFile(tx, session, fileId), input: { fileId }, ctx },
    async (tx, { actor, file, edition }) => {
      const { liveFileId } = edition;
      if (file.state !== "UPLOADING" || !stored) {
        throw new ApiError("ILLEGAL_TRANSITION", "This upload is already closed", "यह अपलोड पहले ही बंद हो चुका है");
      }
      const duplicate = await tx.editionFile.findFirst({
        where: {
          editionId: file.editionId,
          sha256: stored.sha256,
          kind: file.kind,
          exportForId: file.exportForId,
          ...duplicateScope(file.kind === "PDF" || file.kind === "BUNDLE" ? liveFileId : null),
          NOT: { id: fileId },
        },
      });
      if (duplicate) {
        assertTransition(FILE_TRANSITIONS, file.state, "CANCELLED");
        await tx.editionFile.update({ where: { id: fileId }, data: { state: "CANCELLED", uploadId: null } });
        return {
          result: { fileId, state: "CANCELLED", duplicateOf: duplicate.id },
          audit: audit("editionFile.duplicate", fileId, { duplicateOf: duplicate.id }),
        };
      }

      const problem = !stored.validSignature
        ? typeError(file.kind)
        : stored.size !== file.size || (file.sha256 && file.sha256 !== stored.sha256)
          ? {
              code: "CHECKSUM_MISMATCH",
              message: "The uploaded bytes differ from your file. Upload it again.",
              messageHi: "अपलोड हुई फ़ाइल आपकी फ़ाइल से अलग है। दोबारा अपलोड करें।",
            }
          : null;
      const state = problem ? ("REJECTED" as const) : ("CHECKING" as const);
      assertTransition(FILE_TRANSITIONS, file.state, state);
      await tx.editionFile.update({
        where: { id: fileId },
        data: {
          state,
          uploadId: null,
          validation: problem ? "REJECTED" : "QUARANTINED",
          sha256: stored.sha256,
          issues: problem ? [{ ...problem, severity: "error", page: null }] : [],
        },
      });
      if (!problem) {
        if (file.exportForId) {
          const run = await tx.importRun.findFirst({
            where: { editionFileId: file.exportForId, state: "NEEDS_EXPORT" },
          });
          if (!run) throw new ApiError("BLOCKED", "Quark source is not waiting for a PDF", "Quark फ़ाइल अभी PDF की प्रतीक्षा में नहीं है।");
          assertTransition(RUN_TRANSITIONS, run.state, "PREFLIGHT");
          await tx.importRun.update({ where: { id: run.id }, data: { state: "PREFLIGHT" } });
        }
        await enqueue(tx, {
          type: "edition.prepare",
          dedupeKey: prepareKey(fileId),
          payload: { fileId },
          createdById: actor.id,
        });
        // A different file is a different issue to approve.
        if (file.kind === "PDF" || file.kind === "BUNDLE") {
          await tx.edition.update({
            where: { id: file.editionId },
            data: { ...NO_APPROVAL, version: { increment: 1 } },
          });
        }
      }
      return { result: { fileId, state, sha256: stored.sha256 }, audit: audit("editionFile.complete", fileId, { state }) };
    },
  );

  if (result.duplicateOf) {
    throw new ApiError("CONFLICT", "This file was already uploaded to this issue", "यह फ़ाइल इस अंक में पहले से है", {
      fileId: result.duplicateOf,
    });
  }
  return result;
}

export function cancelFile(session: SessionInfo, fileId: number, ctx: CommandContext) {
  return runCommand({
    name: "editionFile.cancel", actorId: session.actor.id, input: { fileId }, ctx,
    authorize: (tx) => authorizeFile(tx, session, fileId),
  }, async (tx, { file }) => {
    assertTransition(FILE_TRANSITIONS, file.state, "CANCELLED");
    if (file.uploadId) {
      await s3Client.send(new AbortMultipartUploadCommand(target(file))).catch((error: Error) => {
        if (error.name !== "NoSuchUpload") throw error;
      });
    }
    await tx.editionFile.update({ where: { id: fileId }, data: { state: "CANCELLED", uploadId: null } });
    return { result: { fileId, state: "CANCELLED" }, audit: audit("editionFile.cancel", fileId) };
  });
}

export function interruptFile(session: SessionInfo, fileId: number, ctx: CommandContext) {
  return runCommand({
    name: "editionFile.interrupt", actorId: session.actor.id, input: { fileId }, ctx,
    authorize: (tx) => authorizeFile(tx, session, fileId),
  }, async (tx, { file }) => {
    assertTransition(FILE_TRANSITIONS, file.state, "INTERRUPTED");
    await tx.editionFile.update({ where: { id: fileId }, data: { state: "INTERRUPTED" } });
    return { result: { fileId, state: "INTERRUPTED" }, audit: audit("editionFile.interrupt", fileId) };
  });
}

/** Send a rejected file back to the worker, with the export rules for a Quark source. */
export async function reopenFile(tx: Tx, file: EditionFile) {
  assertTransition(FILE_TRANSITIONS, file.state, "CHECKING");
  if (file.exportForId) {
    const source = await tx.editionFile.findUnique({ where: { id: file.exportForId } });
    const competing = await tx.editionFile.findFirst({
      where: { exportForId: file.exportForId, id: { not: file.id }, state: { in: ["UPLOADING", "CHECKING", "READY", "INTERRUPTED"] } },
    });
    if (source?.state !== "NEEDS_EXPORT" || competing) {
      throw new ApiError("BLOCKED", "Another export is in use", "इस Quark फ़ाइल की दूसरी PDF चल रही है।");
    }
    await tx.importRun.updateMany({
      where: { editionFileId: source.id, state: "NEEDS_EXPORT" },
      data: { state: "PREFLIGHT" },
    });
  }
  await tx.editionFile.update({ where: { id: file.id }, data: { state: "CHECKING", validation: "QUARANTINED", issues: [], checkedAt: null } });
}

export function retryFile(session: SessionInfo, fileId: number, ctx: CommandContext) {
  return runCommand({ name: "editionFile.retry", actorId: session.actor.id, authorize: (tx) => authorizeFile(tx, session, fileId), input: { fileId }, ctx }, async (tx, { actor, file }) => {
    // An unfinished upload is completed, not retried.
    if (file.state === "UPLOADING") throw new ApiError("ILLEGAL_TRANSITION", undefined, undefined, { from: file.state });
    await reopenFile(tx, file);
    await enqueue(tx, {
      type: "edition.prepare",
      dedupeKey: prepareKey(fileId),
      payload: { fileId },
      createdById: actor.id,
    });
    return { result: { fileId, state: "CHECKING" }, audit: audit("editionFile.retry", fileId) };
  });
}

type StoredIssue = { code: string; severity: string; message: string; messageHi?: string; page?: number | null };

export const fileIssues = (file: EditionFile) =>
  (file.issues as StoredIssue[]).map((i) => ({ ...i, messageHi: i.messageHi ?? "फ़ाइल की जाँच में समस्या मिली" }));

/** What staff see about a file. Never the storage key or upload id. */
export function fileView(file: EditionFile & { pages: Pick<EditionPage, "state" | "textQuality">[] }) {
  const { id, editionId, name, size, sha256, state, kind, validation, scanStatus, exportForId, partSize, pageCount, createdAt } = file;
  // Previews come first and are quick; a page is done once its text has been read (or it failed).
  const done = file.pages.filter((p) => p.state === "FAILED" || p.textQuality !== null).length;
  const progress = state === "READY" ? 100 : pageCount ? Math.min(99, Math.round((done / pageCount) * 100)) : 0;
  const pagesRead = file.pages.filter((p) => p.textQuality != null && p.textQuality !== "NONE").length;
  return { id, editionId, name, size, sha256, state, kind, validation, scanStatus, exportForId, partSize, pageCount, createdAt, progress, pagesRead, issues: fileIssues(file) };
}

export async function fileStatus(actor: UserActor, fileId: number) {
  await authorise(prisma, actor, fileId);
  const file = await prisma.editionFile.findUniqueOrThrow({
    where: { id: fileId },
    include: { pages: { select: { state: true, textQuality: true } } },
  });
  return { ...fileView(file), uploadedParts: await uploadedParts(file) };
}

export function setPageLabels(session: SessionInfo, fileId: number, body: unknown, ctx: CommandContext) {
  const input = pageLabelsInput.parse(body);
  return runCommand({
    name: "editionFile.pageLabels", actorId: session.actor.id, input: { fileId, ...input }, ctx,
    authorize: (tx) => authorizeFile(tx, session, fileId),
  }, async (tx, { file, edition }) => {
    assertVersion(edition.version, input.expectedVersion);
    if (file.state !== "READY") throw new ApiError("BLOCKED", "The file is not ready", "फ़ाइल अभी तैयार नहीं है।");
    const pages = await tx.editionPage.findMany({ where: { fileId }, select: { id: true, pageNumber: true, printLabel: true } });
    const labels = new Map(input.pages.map((p) => [p.pageNumber, p.printLabel || null]));
    if (labels.size !== input.pages.length || [...labels.keys()].some((n) => !pages.some((p) => p.pageNumber === n))) {
      throw new ApiError("VALIDATION", "Choose each existing page once", "हर मौजूदा पन्ना एक बार चुनें।");
    }
    const final = pages.map((p) => labels.has(p.pageNumber) ? labels.get(p.pageNumber) : p.printLabel);
    const printed = final.filter(Boolean).map((label) => label!.replace(/[०-९]/g, (n) => String(n.charCodeAt(0) - 2406)));
    if (new Set(printed).size !== printed.length) {
      throw new ApiError("VALIDATION", "Page labels must be unique", "छपे पृष्ठ क्रमांक अलग-अलग रखें।");
    }
    for (const page of pages) {
      if (labels.has(page.pageNumber)) await tx.editionPage.update({ where: { id: page.id }, data: { printLabel: labels.get(page.pageNumber) } });
    }
    const { version } = await tx.edition.update({ where: { id: edition.id }, data: { version: { increment: 1 } } });
    return { result: { version }, audit: audit("editionFile.pageLabels", fileId, { pages: input.pages }) };
  });
}
