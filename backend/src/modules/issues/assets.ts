import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import type { Request, Response } from "express";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { canViewIssue } from "./queries";
import { currentFile, issueNotFound, keys } from "./model";

export type Asset = { kind: "pdf" } | { kind: "cover" } | { kind: "preview" | "thumb"; page: number };

/**
 * Decides, on every request, which stored object this caller may have. Live
 * issues are public; anything else needs staff access and looks absent otherwise.
 */
async function locate(req: Request, slug: string, asset: Asset) {
  const edition = await prisma.edition.findUnique({ where: { slug }, include: { files: true } });
  if (!edition) throw issueNotFound();
  const staff = !!req.auth && !req.auth.actor.mfaPending && canViewIssue(req.auth.actor, edition);
  const live = edition.publication === "LIVE";
  const file = currentFile(edition, edition.files);
  if (!(live || staff) || !file || file.state === "UPLOADING" || file.state === "CANCELLED") throw issueNotFound();

  if (asset.kind === "pdf") {
    return { key: keys.source(edition.id, file.id), live, type: "application/pdf", edition };
  }
  const page = asset.kind === "cover" ? ((live ? edition.liveCoverPage : edition.coverPage) ?? 1) : asset.page;
  const stored = await prisma.editionPage.findFirst({ where: { fileId: file.id, pageNumber: page, state: "READY" } });
  if (!stored) throw issueNotFound();
  const size = asset.kind === "thumb" ? "thumb" : "preview";
  return { key: keys.page(edition.id, file.id, page, size), live, type: "image/jpeg", edition };
}

// One range only; anything fancier is answered with the whole file.
function parseRange(header: string | undefined, size: number): { start: number; end: number } | "invalid" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end || start >= size ? "invalid" : { start, end };
}

export async function sendAsset(req: Request, res: Response, slug: string, asset: Asset) {
  const { key, live, type, edition } = await locate(req, slug, asset);
  const head = await s3Client.send(new HeadObjectCommand({ Bucket, Key: key })).catch((error: Error) => {
    if (error.name === "NotFound" || error.name === "NoSuchKey") throw new ApiError("NOT_FOUND");
    throw error;
  });
  const size = head.ContentLength!;
  const etag = head.ETag!;

  res.set({
    "Cache-Control": live ? "public, max-age=60, must-revalidate" : "private, no-store",
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
    ETag: etag,
  });
  if (asset.kind === "pdf") {
    res.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(edition.slug)}.pdf`);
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
