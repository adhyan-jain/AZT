import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import prisma from "@/utils/prisma";
import { assertCan } from "@/lib/authorise";
import { commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { asyncHandler } from "@/lib/http";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { authenticate, optionalAuthenticate, requireStaff } from "@/middleware/auth";
import { storyAccessWhere } from "@/modules/stories/access";
import { publicStoryWhere } from "@/modules/stories/model";
import { can, isStaff, UserActor } from "@/policy";
import { MAX_IMAGE_BYTES, notAnImage } from "./store";
import { storeImage } from "./commands";

const single = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }).single("file");
const receive = (req: Request, res: Response, next: NextFunction) =>
  single(req, res, (error: unknown) => next(error ? notAnImage() : undefined));

export const uploadImage = [
  authenticate,
  requireStaff,
  asyncHandler(async (req, res, next) => {
    // Checked before the body is read into memory.
    assertCan(req.auth!.actor, "media.upload");
    next();
  }),
  receive,
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw notAnImage();
    res.status(201).json(await storeImage(req.auth!, req.file.buffer, commandContext(req)));
  }),
];

const router = Router();

const pictureUsage = (url: string) => ({ OR: [
  { featuredImage: url },
  { content: { contains: ` src="${url}"` } },
  { content: { contains: ` src='${url}'` } },
] });

async function canPreview(actor: UserActor, name: string, usage: ReturnType<typeof pictureUsage>) {
  if (actor.mfaPending || !isStaff(actor)) return false;
  if (await prisma.article.findFirst({
    where: { deletedAt: null, AND: [storyAccessWhere(actor)],
      OR: [usage, { revisions: { some: usage } }] },
    select: { id: true },
  })) return true;

  // The uploader can preview a fresh picture before attaching it to a draft.
  if (!can(actor, "media.upload").allowed) return false;
  const linked = await prisma.article.findFirst({
    where: { OR: [usage, { revisions: { some: usage } }] }, select: { id: true },
  });
  return !linked && !!await prisma.auditEvent.findFirst({
    where: { actorId: actor.id, action: "media.upload", resourceType: "Media", resourceId: name },
    select: { id: true },
  });
}

// Public only while a live story shows it; otherwise staff only.
router.get(
  "/:name",
  optionalAuthenticate,
  asyncHandler(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const name = req.params.name as string;
    if (!/^[0-9a-f-]{36}\.webp$/.test(name)) throw new ApiError("NOT_FOUND");
    const url = `/api/media/${name}`;
    const usage = pictureUsage(url);
    const live = !!(await prisma.article.findFirst({
      where: { ...publicStoryWhere, ...usage },
      select: { id: true },
    }));
    const actor = req.auth?.actor;
    if (!live && !(actor && await canPreview(actor, name, usage))) throw new ApiError("NOT_FOUND");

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
