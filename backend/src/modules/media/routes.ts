import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import prisma from "@/utils/prisma";
import { assertCan } from "@/lib/authorise";
import { writeAudit, commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { asyncHandler } from "@/lib/http";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { authenticate, optionalAuthenticate, requireMfa } from "@/middleware/auth";
import { storyViewDecision } from "@/modules/stories/model";
import { can, UserActor } from "@/policy";
import { imageUrl, MAX_IMAGE_BYTES, newImageName, notAnImage, putImage, toWebp } from "./store";

const single = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }).single("file");
const receive = (req: Request, res: Response, next: NextFunction) =>
  single(req, res, (error: unknown) => next(error ? notAnImage() : undefined));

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
    const name = newImageName();
    await putImage(name, await toWebp(req.file.buffer));
    await writeAudit(prisma, req.auth!.actor.id, commandContext(req).correlationId, {
      action: "media.upload",
      resourceType: "Media",
      resourceId: name,
    });
    const url = imageUrl(name);
    res.status(201).json({ url, data: { url } });
  }),
];

const router = Router();

/** True if some revision showing the picture belongs to a story this person may open. */
async function usedInAStoryOf(actor: UserActor, url: string) {
  // Opening a story takes the second factor, so seeing its pictures does too.
  if (actor.mfaPending) return false;
  const stories = await prisma.article.findMany({
    where: { revisions: { some: { OR: [{ featuredImage: url }, { content: { contains: url } }] } } },
    select: { createdById: true, editionId: true, workingRevision: { select: { state: true } } },
  });
  return stories.some((story) => storyViewDecision(actor, story).allowed);
}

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
    if (!live && !staff && !(actor && (await usedInAStoryOf(actor, url)))) throw new ApiError("NOT_FOUND");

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
