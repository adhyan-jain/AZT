import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import sharp from "sharp";
import prisma from "@/utils/prisma";
import { assertCan } from "@/lib/authorise";
import { writeAudit, commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { asyncHandler } from "@/lib/http";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { authenticate, optionalAuthenticate, requireMfa } from "@/middleware/auth";
import { can } from "@/policy";

const FORMATS = new Set(["jpeg", "png", "webp"]);
const notAnImage = () =>
  new ApiError("VALIDATION", "Send a JPEG, PNG or WebP picture of up to 15 MB", "15 MB तक की JPEG, PNG या WebP तस्वीर भेजें");

const single = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } }).single("file");
const receive = (req: Request, res: Response, next: NextFunction) =>
  single(req, res, (error: unknown) => next(error ? notAnImage() : undefined));

/** Decodes and re-encodes, so nothing but pixels survives: no EXIF, no payload. */
async function toWebp(input: Buffer) {
  try {
    const image = sharp(input, { limitInputPixels: 40_000_000 });
    if (!FORMATS.has((await image.metadata()).format ?? "")) throw notAnImage();
    return await image.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
  } catch {
    throw notAnImage();
  }
}

export const uploadImage = [
  authenticate,
  requireMfa,
  asyncHandler(async (req, res, next) => {
    // Checked before the body is read into memory.
    assertCan(req.auth!.actor, "media.upload");
    next();
  }),
  receive,
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw notAnImage();
    const name = `${randomUUID()}.webp`;
    await s3Client.send(
      new PutObjectCommand({ Bucket, Key: `media/${name}`, Body: await toWebp(req.file.buffer), ContentType: "image/webp" }),
    );
    await writeAudit(prisma, req.auth!.actor.id, commandContext(req).correlationId, {
      action: "media.upload",
      resourceType: "Media",
      resourceId: name,
    });
    const url = `/api/media/${name}`;
    res.status(201).json({ url, data: { url } });
  }),
];

const router = Router();

// Public only while a live story shows it; otherwise staff only.
router.get(
  "/:name",
  optionalAuthenticate,
  asyncHandler(async (req, res) => {
    const name = req.params.name as string;
    if (!/^[0-9a-f-]{36}\.webp$/.test(name)) throw new ApiError("NOT_FOUND");
    const url = `/api/media/${name}`;
    const live = !!(await prisma.article.findFirst({
      where: { isPublished: true, OR: [{ featuredImage: url }, { content: { contains: url } }] },
      select: { id: true },
    }));
    const actor = req.auth?.actor;
    const staff = !!actor && (can(actor, "media.upload").allowed || can(actor, "revision.view").allowed);
    if (!live && !staff) throw new ApiError("NOT_FOUND");

    const object = await s3Client.send(new GetObjectCommand({ Bucket, Key: `media/${name}` })).catch((error: Error) => {
      if (error.name === "NoSuchKey") throw new ApiError("NOT_FOUND");
      throw error;
    });
    res.set({
      "Cache-Control": live ? "public, max-age=60, must-revalidate" : "private, no-store",
      "Content-Type": "image/webp",
      "Content-Length": String(object.ContentLength),
      "X-Content-Type-Options": "nosniff",
    });
    await pipeline(object.Body as Readable, res).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ERR_STREAM_PREMATURE_CLOSE") throw error;
    });
  }),
);

export default router;
