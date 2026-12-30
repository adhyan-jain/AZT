import { Request, Response } from "express";
import { ApiError } from "@/lib/errors";
import path from "path";
import crypto from "crypto";
import { uploadBufferToS3, S3Folder } from "@/lib/s3";

function sanitizeBasename(originalname: string) {
  const ext = path.extname(originalname);
  const base = path.basename(originalname, ext).replace(/[^a-z0-9-_.]/gi, "-");
  return { base, ext };
}

// Sanitize a client-supplied batch id down to a safe S3 key segment —
// this ends up directly in the object path, so it can't contain "/", "..",
// or anything else that could escape the intended folder.
function sanitizeBatchId(batchId: unknown): string | null {
  if (typeof batchId !== "string") return null;
  const cleaned = batchId.replace(/[^a-z0-9-]/gi, "").slice(0, 64);
  return cleaned || null;
}

function buildKey(
  folder: S3Folder,
  originalname: string,
  options?: { batchId?: string | null; prefix?: string },
) {
  const { base, ext } = sanitizeBasename(originalname);
  const namedPart = `${options?.prefix ? `${options.prefix}-` : ""}${base}${ext}`;

  if (options?.batchId) {
    // Groups related uploads together, e.g. Epaper/<batchId>/edition.pdf and
    // Epaper/<batchId>/cover-image.jpg for the same edition.
    return `${folder}/${options.batchId}/${namedPart}`;
  }

  const unique = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  return `${folder}/${unique}-${base}${ext}`;
}

export async function uploadPdf(req: Request, res: Response) {
  const startedAt = Date.now();
  if (!req.file) throw new ApiError("VALIDATION", "No file uploaded");

  console.log(
    `[upload] received PDF "${req.file.originalname}" (${(req.file.size / 1024 / 1024).toFixed(2)} MB)`,
  );

  // "Epaper" for newspaper editions, "Directory" for directory listing PDFs.
  const folder: S3Folder = req.query.folder === "directory" ? "Directory" : "Epaper";
  const batchId = sanitizeBatchId(req.query.batchId);
  const key = buildKey(folder, req.file.originalname, { batchId });

  const url = await uploadBufferToS3(req.file.buffer, key, req.file.mimetype);
  console.log(`[upload] PDF request completed in ${Date.now() - startedAt}ms -> ${url}`);
  res.status(201).json({ url });
}

export async function uploadImage(req: Request, res: Response) {
  const startedAt = Date.now();
  if (!req.file) throw new ApiError("VALIDATION", "No file uploaded");

  console.log(
    `[upload] received image "${req.file.originalname}" (${(req.file.size / 1024 / 1024).toFixed(2)} MB)`,
  );

  // "Epaper" for edition cover images (grouped alongside the PDF via
  // batchId), "Articles" for article featured images (the default).
  const folder: S3Folder = req.query.folder === "epaper" ? "Epaper" : "Articles";
  const batchId = sanitizeBatchId(req.query.batchId);
  const key = buildKey(folder, req.file.originalname, {
    batchId,
    prefix: folder === "Epaper" ? "cover" : undefined,
  });

  const url = await uploadBufferToS3(req.file.buffer, key, req.file.mimetype);
  console.log(`[upload] image request completed in ${Date.now() - startedAt}ms -> ${url}`);
  res.status(201).json({ url });
}
