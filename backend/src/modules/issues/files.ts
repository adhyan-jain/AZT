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
import { assertTransition } from "@/lib/machines/transition";
import { enqueue } from "@/jobs/queue";
import type { SessionInfo } from "@/modules/auth/session";
import type { UserActor } from "@/policy";
import { authorizeIssue, issueAssignments, keys, needIssue, NO_APPROVAL } from "./model";
import { createFileInput } from "./schemas";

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
  if (!file) throw new ApiError("NOT_FOUND", "File not found", "फ़ाइल नहीं मिली");
  needIssue(actor, file.edition, "file.manage");
  return file;
}

const target = (file: EditionFile) => ({
  Bucket,
  Key: keys.source(file.editionId, file.id),
  UploadId: file.uploadId!,
});

/** Parts already stored, so an interrupted upload can continue. */
async function storedParts(file: EditionFile) {
  if (!file.uploadId) return [];
  // At most 100 parts (500 MB), well within one page of 1000.
  const listed = await s3Client.send(new ListPartsCommand(target(file)));
  return (listed.Parts ?? []).filter((p) => p.Size === partBytes(file, p.PartNumber!));
}

async function authorizeFile(tx: Tx, session: SessionInfo, fileId: number) {
  const before = await tx.editionFile.findUnique({ where: { id: fileId }, select: { editionId: true } });
  if (!before) throw new ApiError("NOT_FOUND", "File not found", "फ़ाइल नहीं मिली");
  const { actor } = await authorizeIssue(tx, session, before.editionId, "file.manage");
  return { actor, file: await authorise(tx, actor, fileId) };
}

const uploadedParts = async (file: EditionFile) =>
  file.state === "UPLOADING"
    ? (await storedParts(file)).map((p) => p.PartNumber!)
    : Array.from({ length: partCount(file) }, (_, i) => i + 1);

export function createFile(session: SessionInfo, editionId: number, body: unknown, ctx: CommandContext) {
  const input = createFileInput.parse(body);
  return runCommand({ name: "editionFile.create", actorId: session.actor.id, input: { editionId, ...input }, ctx,
    authorize: (tx) => authorizeIssue(tx, session, editionId, "file.manage"),
  }, async (tx, { actor, edition }) => {

    const existing = input.sha256
      ? await tx.editionFile.findFirst({
          where: { editionId, sha256: input.sha256, size: input.size, ...duplicateScope(edition.liveFileId) },
          orderBy: { id: "desc" },
        })
      : null;
    let file = existing;
    if (!file) {
      const row = await tx.editionFile.create({ data: { ...input, editionId, createdById: actor.id } });
      const { UploadId } = await s3Client.send(
        new CreateMultipartUploadCommand({
          Bucket,
          Key: keys.source(editionId, row.id),
          ContentType: "application/pdf",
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
    if (n === 1 && !buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new ApiError("VALIDATION", "This is not a PDF file", "यह PDF फ़ाइल नहीं है");
    }
    await s3Client.send(new UploadPartCommand({ ...target(file), PartNumber: n, Body: buffer }));
    return { result: { partNumber: n, size: buffer.length }, audit: audit("editionFile.part", file.id, { partNumber: n }) };
  });
}

/** Joins the parts (once) and returns the hash and signature of the stored bytes. */
async function assemble(file: EditionFile) {
  const object = { Bucket, Key: keys.source(file.editionId, file.id) };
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
    if (head.length < 5) head = Buffer.concat([head, chunk]).subarray(0, 5);
    hash.update(chunk);
    size += chunk.length;
  }
  return { sha256: hash.digest("hex"), isPdf: head.toString("latin1") === "%PDF-", size };
}

export async function completeFile(session: SessionInfo, fileId: number, ctx: CommandContext) {
  const before = await authorise(prisma, session.actor, fileId);
  // Slow storage work stays outside the transaction.
  const stored = before.state === "UPLOADING" ? await assemble(before) : null;

  const result = await runCommand<{ fileId: number; state: EditionFile["state"]; sha256?: string; duplicateOf?: number }, Awaited<ReturnType<typeof authorizeFile>>>(
    { name: "editionFile.complete", actorId: session.actor.id, authorize: (tx) => authorizeFile(tx, session, fileId), input: { fileId }, ctx },
    async (tx, { actor, file }) => {
      const { liveFileId } = file.edition;
      if (file.state !== "UPLOADING" || !stored) {
        throw new ApiError("ILLEGAL_TRANSITION", "This upload is already closed", "यह अपलोड पहले ही बंद हो चुका है");
      }
      const duplicate = await tx.editionFile.findFirst({
        where: {
          editionId: file.editionId,
          sha256: stored.sha256,
          ...duplicateScope(liveFileId),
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

      assertTransition(FILE_TRANSITIONS, file.state, "CHECKING");
      const problem = !stored.isPdf
        ? { code: "NOT_A_PDF", message: "This is not a PDF file", messageHi: "यह PDF फ़ाइल नहीं है" }
        : stored.size !== file.size || (file.sha256 && file.sha256 !== stored.sha256)
          ? {
              code: "CHECKSUM_MISMATCH",
              message: "The uploaded bytes differ from your file. Upload it again.",
              messageHi: "अपलोड हुई फ़ाइल आपकी फ़ाइल से अलग है। दोबारा अपलोड करें।",
            }
          : null;
      const state = problem ? ("REJECTED" as const) : ("CHECKING" as const);
      await tx.editionFile.update({
        where: { id: fileId },
        data: {
          state,
          uploadId: null,
          sha256: stored.sha256,
          issues: problem ? [{ ...problem, severity: "error", page: null }] : [],
        },
      });
      if (!problem) {
        await enqueue(tx, {
          type: "edition.prepare",
          dedupeKey: prepareKey(fileId),
          payload: { fileId },
          createdById: actor.id,
        });
        // A different file is a different issue to approve.
        await tx.edition.update({
          where: { id: file.editionId },
          data: { ...NO_APPROVAL, version: { increment: 1 } },
        });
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
  return runCommand({ name: "editionFile.cancel", actorId: session.actor.id, authorize: (tx) => authorizeFile(tx, session, fileId), input: { fileId }, ctx }, async (tx, { file }) => {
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

export function retryFile(session: SessionInfo, fileId: number, ctx: CommandContext) {
  return runCommand({ name: "editionFile.retry", actorId: session.actor.id, authorize: (tx) => authorizeFile(tx, session, fileId), input: { fileId }, ctx }, async (tx, { actor, file }) => {
    // An unfinished upload is completed, not retried.
    if (file.state === "UPLOADING") throw new ApiError("ILLEGAL_TRANSITION", undefined, undefined, { from: file.state });
    assertTransition(FILE_TRANSITIONS, file.state, "CHECKING");
    await tx.editionFile.update({ where: { id: fileId }, data: { state: "CHECKING", issues: [], checkedAt: null } });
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
  const { id, editionId, name, size, sha256, state, partSize, pageCount, createdAt } = file;
  // Previews come first and are quick; a page is done once its text has been read (or it failed).
  const done = file.pages.filter((p) => p.state === "FAILED" || p.textQuality !== null).length;
  const progress = state === "READY" ? 100 : pageCount ? Math.min(99, Math.round((done / pageCount) * 100)) : 0;
  return { id, editionId, name, size, sha256, state, partSize, pageCount, createdAt, progress, issues: fileIssues(file) };
}

export async function fileStatus(actor: UserActor, fileId: number) {
  await authorise(prisma, actor, fileId);
  const file = await prisma.editionFile.findUniqueOrThrow({
    where: { id: fileId },
    include: { pages: { select: { state: true, textQuality: true } } },
  });
  return { ...fileView(file), uploadedParts: await uploadedParts(file) };
}
