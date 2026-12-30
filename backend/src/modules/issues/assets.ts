import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import type { Request, Response } from "express";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { assertCan } from "@/lib/authorise";
import { UserActor } from "@/policy";
import { canViewIssue } from "./queries";
import { currentFile, issueNotFound, issueResource, keys } from "./model";

export type Asset = { kind: "pdf" } | { kind: "cover" } | { kind: "preview" | "thumb"; page: number };

type FileAsset = { kind: "pdf" } | { kind: "preview" | "thumb"; page: number };
type Stored = { key: string; type: string; cache: string; downloadName: string };

async function stored(file: { id: number; editionId: number }, asset: FileAsset) {
  if (asset.kind === "pdf") return { key: keys.source(file.editionId, file.id), type: "application/pdf" };
  const page = await prisma.editionPage.findFirst({ where: { fileId: file.id, pageNumber: asset.page, state: "READY" } });
  if (!page) throw issueNotFound();
  return { key: keys.page(file.editionId, file.id, asset.page, asset.kind), type: "image/jpeg" };
}

/**
 * Decides, on every request, which stored object this caller may have. Live
 * issues are public; anything else needs staff access and looks absent otherwise.
 */
async function locate(req: Request, slug: string, asset: Asset): Promise<Stored> {
  const edition = await prisma.edition.findUnique({ where: { slug }, include: { files: true } });
  if (!edition) throw issueNotFound();
  const staff = !!req.auth && !req.auth.actor.mfaPending && canViewIssue(req.auth.actor, edition);
  const live = edition.publication === "LIVE";
  const file = currentFile(edition, edition.files);
  if (!(live || staff) || !file || file.state === "UPLOADING" || file.state === "CANCELLED") throw issueNotFound();

  const cover = (live ? edition.liveCoverPage : edition.coverPage) ?? 1;
  return {
    ...(await stored(file, asset.kind === "cover" ? { kind: "preview", page: cover } : asset)),
    cache: live ? "public, max-age=60, must-revalidate" : "private, no-store",
    downloadName: `${edition.slug}.pdf`,
  };
}

/** Any uploaded file of an issue, for the staff who decide whether to release it. */
async function locateFile(actor: UserActor, fileId: number, asset: FileAsset): Promise<Stored> {
  const file = await prisma.editionFile.findUnique({ where: { id: fileId }, include: { edition: true } });
  if (!file) throw new ApiError("NOT_FOUND", "File not found", "फ़ाइल नहीं मिली");
  if (!canViewIssue(actor, file.edition)) assertCan(actor, "revision.view", issueResource(file.edition));
  if (file.state === "UPLOADING" || file.state === "CANCELLED") throw issueNotFound();
  return { ...(await stored(file, asset)), cache: "private, no-store", downloadName: `${file.edition.slug}-${file.id}.pdf` };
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
