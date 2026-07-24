import { Request, Response } from "express";
import path from "path";
import crypto from "crypto";
import { uploadBufferToS3, S3Folder } from "@/lib/s3";

function sanitizeBasename(originalname: string) {
  const ext = path.extname(originalname);
  const base = path.basename(originalname, ext).replace(/[^a-z0-9-_.]/gi, "-");
  return { base, ext };
}

function buildKey(folder: S3Folder, originalname: string) {
  const { base, ext } = sanitizeBasename(originalname);
  const unique = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  return `${folder}/${unique}-${base}${ext}`;
}

export async function uploadPdf(req: Request, res: Response) {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });

  // "Epaper" for newspaper editions, "Directory" for directory listing PDFs.
  const folder: S3Folder = req.query.folder === "directory" ? "Directory" : "Epaper";
  const key = buildKey(folder, req.file.originalname);

  const url = await uploadBufferToS3(req.file.buffer, key, req.file.mimetype);
  res.status(201).json({ url });
}

export async function uploadImage(req: Request, res: Response) {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });

  const key = buildKey("Articles", req.file.originalname);
  const url = await uploadBufferToS3(req.file.buffer, key, req.file.mimetype);
  res.status(201).json({ url });
}
