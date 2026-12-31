import { createHmac, timingSafeEqual } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import type { Request, Response } from "express";
import prisma from "@/utils/prisma";
import { authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import type { SessionInfo } from "@/modules/auth/session";
import { ApiError } from "@/lib/errors";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import type { EditionFile } from "@/generated/prisma/client";
import { z } from "zod";
import { previewAsset } from "./schemas";
import { UserActor } from "@/policy";

import { canViewIssue, currentFile, fileNotFound, issueAssignments, issueNotFound, keys } from "./model";

export type Asset = { kind: "pdf" } | { kind: "cover" } | { kind: "preview" | "thumb"; page: number };

type FileAsset = { kind: "pdf" } | { kind: "preview" | "thumb"; page: number };
type Stored = { key: string; type: string; cache: string; downloadName: string };

async function stored(file: EditionFile, asset: FileAsset, db: Tx = prisma) {
  if (asset.kind === "pdf") {
    const key = file.publicPdf ? keys.publicPdf : keys.source;
    return { key: key(file.editionId, file.id), type: "application/pdf" };
  }
  const page = await db.editionPage.findFirst({ where: { fileId: file.id, pageNumber: asset.page, state: "READY" } });
  if (!page) throw issueNotFound();
  return { key: keys.page(file.editionId, file.id, asset.page, asset.kind), type: "image/jpeg" };
}

/**
 * Decides, on every request, which stored object this caller may have. Live
 * issues are public; anything else needs staff access and looks absent otherwise.
 */
async function locate(req: Request, slug: string, asset: Asset): Promise<Stored> {
  const edition = await prisma.edition.findUnique({ where: { slug }, include: { files: true, assignments: issueAssignments } });
  if (!edition) throw issueNotFound();
  const staff = !!req.auth && !req.auth.actor.mfaPending && canViewIssue(req.auth.actor, edition);
  const live = edition.publication === "LIVE";
  const file = currentFile(edition, edition.files);
  if (!(live || staff) || !file || !readable(file) || (live && (file.publicBlockedAt || (file.validation !== null && !file.publicPdf)))) throw issueNotFound();

  const cover = (live ? edition.liveCoverPage : edition.coverPage) ?? 1;
  return {
    ...(await stored(file, asset.kind === "cover" ? { kind: "preview", page: cover } : asset)),
    cache: live && !req.auth ? "no-store" : "private, no-store",
    downloadName: `${edition.slug}.pdf`,
  };
}

/** Any uploaded file of an issue, for the staff who decide whether to release it. */
async function locateFile(actor: UserActor, fileId: number, asset: FileAsset, db: Tx = prisma): Promise<Stored> {
  const file = await db.editionFile.findUnique({ where: { id: fileId }, include: { edition: { include: { assignments: issueAssignments } } } });
  if (!file || !canViewIssue(actor, file.edition) || !readable(file)) throw fileNotFound();
  return { ...(await stored(file, asset, db)), cache: "private, no-store", downloadName: `${file.edition.slug}-${file.id}.pdf` };
}

function readable(file: EditionFile) {
  return (file.kind === "PDF" || file.kind === "BUNDLE") &&
    (file.validation === "VALIDATED" || (file.validation === null && file.state !== "CHECKING")) &&
    (file.state === "CHECKING" || file.state === "READY" || file.state === "REPLACED");
}

// One range only; anything fancier is answered with the whole file.
function parseRange(header: string | undefined, size: number): { start: number; end: number } | "invalid" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end || start >= size ? "invalid" : { start, end };
}

export const sendAsset = async (req: Request, res: Response, slug: string, asset: Asset) =>
  stream(req, res, await locate(req, slug, asset));

export const sendFileAsset = async (req: Request, res: Response, fileId: number, asset: FileAsset) =>
  stream(req, res, await locateFile(req.auth!.actor, fileId, asset));

async function stream(req: Request, res: Response, { key, type, cache, downloadName }: Stored) {
  const head = await s3Client.send(new HeadObjectCommand({ Bucket, Key: key })).catch((error: Error) => {
    if (error.name === "NotFound" || error.name === "NoSuchKey") throw new ApiError("NOT_FOUND");
    throw error;
  });
  const size = head.ContentLength!;
  const etag = head.ETag!;

  res.set({
    "Cache-Control": cache,
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
    ETag: etag,
  });
  if (cache === "private, no-store") res.set("X-Robots-Tag", "noindex");
  if (type === "application/pdf") {
    res.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
  }
  if (req.header("if-none-match") === etag) return void res.status(304).end();

  const ifRange = req.header("if-range");
  const range = !ifRange || ifRange === etag ? parseRange(req.header("range"), size) : null;
  if (range === "invalid") {
    return void res.status(416).set("Content-Range", `bytes */${size}`).end();
  }
  if (range) res.status(206).set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
  res.set("Content-Length", String(range ? range.end - range.start + 1 : size));
  if (req.method === "HEAD") return void res.end();

  const object = await s3Client.send(
    new GetObjectCommand({ Bucket, Key: key, Range: range ? `bytes=${range.start}-${range.end}` : undefined }),
  );
  await pipeline(object.Body as Readable, res).catch((error: NodeJS.ErrnoException) => {
    // The reader closed the tab or a PDF viewer dropped the range.
    if (error.code !== "ERR_STREAM_PREMATURE_CLOSE") throw error;
  });
}

const previewTtl = 5 * 60_000;
const previewQuery = z.strictObject({
  kind: z.enum(["pdf", "preview", "thumb"]),
  page: z.coerce.number().int().positive().max(2147483647).optional(),
  expires: z.coerce.number().int().positive(),
  ticket: z.string().regex(/^[a-f0-9]{64}$/),
});

function signature(session: SessionInfo, fileId: number, asset: FileAsset, expires: number) {
  return createHmac("sha256", session.token)
    .update(JSON.stringify(["edition-preview", fileId, asset.kind, "page" in asset ? asset.page : null, expires]))
    .digest();
}

export function issuePreview(session: SessionInfo, fileId: number, body: unknown, ctx: CommandContext) {
  const asset = previewAsset.parse(body);
  return runCommand({
    name: "edition.preview.issue", actorId: session.user.id, input: { fileId, asset }, ctx, once: true,
    authorize: async (tx) => {
      await locateFile(await authorizeStaff(tx, session), fileId, asset, tx);
    },
  }, async () => {
    const expires = +clock.now() + previewTtl;
    const query = new URLSearchParams({ kind: asset.kind, expires: String(expires),
      ticket: signature(session, fileId, asset, expires).toString("hex") });
    if ("page" in asset) query.set("page", String(asset.page));
    return {
      result: { url: `/api/edition-files/${fileId}/preview-link?${query}`, expiresAt: new Date(expires) },
      audit: { action: "edition.preview.issue", resourceType: "EditionFile", resourceId: fileId, diff: asset },
    };
  });
}

export async function sendPreview(req: Request, res: Response, fileId: number) {
  const query = previewQuery.safeParse(req.query);
  if (!query.success) throw fileNotFound();
  const { expires, ticket, kind, page } = query.data;
  const asset = previewAsset.safeParse(page === undefined ? { kind } : { kind, page });
  const now = +clock.now();
  if (!asset.success || expires <= now || expires > now + previewTtl ||
    !timingSafeEqual(Buffer.from(ticket, "hex"), signature(req.auth!, fileId, asset.data, expires))) throw fileNotFound();
  res.set("Referrer-Policy", "no-referrer");
  await sendFileAsset(req, res, fileId, asset.data);
}
