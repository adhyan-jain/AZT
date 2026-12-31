import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import prisma from "@/utils/prisma";
import { z } from "zod";
import { limitRequests } from "@/lib/rateLimit";
import { assetName } from "@/modules/site/schemas";
import { assertCan } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { asyncHandler } from "@/lib/http";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { authenticate, optionalAuthenticate, requireStaff } from "@/middleware/auth";
import { storyAccessWhere } from "@/modules/stories/access";
import { publicIssueWhere } from "@/modules/issues/model";
import { publicStoryWhere } from "@/modules/stories/model";
import { can, isStaff, UserActor } from "@/policy";
import { MAX_IMAGE_BYTES, notAnImage } from "./store";
import { invalidMedia, MAX_MEDIA_BYTES, mediaTypes, storeImage, updateAsset, uploadAsset } from "./commands";
import { mediaUsage, publicAsset, siteMediaUse, staffAsset, visibleMedia } from "./queries";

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

router.get(
  "/:name",
  optionalAuthenticate,
  asyncHandler(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const parsed = assetName.safeParse(req.params.name);
    if (!parsed.success) throw new ApiError("NOT_FOUND");
    const name = parsed.data;
    const picture = name.endsWith(".webp");
    const usage = pictureUsage(`/api/media/${name}`);
    const asset = await prisma.mediaAsset.findUnique({ where: { name } });
    const actor = req.auth?.actor;
    const siteStaff = !!actor && can(actor, "site.manage").allowed;
    if (asset?.revokedAt || (asset?.kind === "EVIDENCE" && !siteStaff)) throw new ApiError("NOT_FOUND");
    if (!asset) {
      if (!picture || await prisma.mediaVersion.count({ where: { objectName: name } })) throw new ApiError("NOT_FOUND");
    }
    const available = !asset || !!publicAsset(asset);
    const liveStory = async () => !!(await prisma.article.findFirst({
      where: { ...publicStoryWhere, ...usage }, select: { id: true },
    }));
    const liveIssueCover = () => prisma.edition.findFirst({
      where: { ...publicIssueWhere, liveFileId: null, legacyPdfBlockedAt: null, coverImage: `/api/media/${name}` }, select: { id: true },
    });
    const live = available && ((picture && (await liveStory() || (asset?.kind === "IMAGE" && await liveIssueCover()))) ||
      !!(asset && Object.values(await siteMediaUse(name, true)).some((uses) => uses.length)));
    if (!live && !siteStaff && !(actor && picture && await canPreview(actor, name, usage))) {
      throw new ApiError("NOT_FOUND");
    }

    if (!live) res.set("X-Robots-Tag", "noindex");
    await sendStoredMedia(req, res, name, asset?.objectName ?? name);
  }),
);

export async function sendStoredMedia(req: Request, res: Response, name: string, objectName: string) {
  res.set("Cache-Control", "private, no-store");
  const extension = name.slice(name.lastIndexOf(".") + 1) as keyof typeof mediaTypes;
  const range = extension === "mp4" && /^bytes=(?:\d+-\d*|-\d+)$/.test(req.header("range") ?? "") ? req.header("range") : undefined;
  const object = await s3Client.send(new GetObjectCommand({ Bucket, Key: `media/${objectName}`, Range: range })).catch((error: Error) => {
    if (error.name === "NoSuchKey" || error.name === "NotFound") throw new ApiError("NOT_FOUND");
    if (error.name === "InvalidRange") return null;
    throw error;
  });
  if (!object) return void res.status(416).end();
  res.set({ "Content-Type": mediaTypes[extension], "Content-Length": String(object.ContentLength), "X-Content-Type-Options": "nosniff" });
  if (extension === "mp4") res.set("Accept-Ranges", "bytes");
  if (extension === "pdf") res.set("Content-Disposition", "attachment");
  if (object.ContentRange) res.status(206).set("Content-Range", object.ContentRange);
  if (req.method === "HEAD") {
    (object.Body as Readable).destroy();
    return void res.end();
  }
  await pipeline(object.Body as Readable, res).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ERR_STREAM_PREMATURE_CLOSE") throw error;
  });
}

export const adminMediaRouter = Router();
adminMediaRouter.use(authenticate, requireStaff, (req, res, next) => {
  assertCan(req.auth!.actor, "site.manage");
  next();
});

const search = z.object({
  q: z.string().trim().max(200).optional(),
  state: z.enum(["active", "archived", "revoked", "expired", "all"]).default("active"),
  kind: z.enum(["IMAGE", "VIDEO", "SUBTITLE", "EVIDENCE"]).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});

adminMediaRouter.get("/", asyncHandler(async (req, res) => {
  const { q, state, kind, page } = search.parse(req.query);
  const where = {
    AND: [
      state === "active" ? { ...visibleMedia(), kind: undefined } : state === "revoked" ? { revokedAt: { not: null } }
        : state === "archived" ? { archivedAt: { not: null }, revokedAt: null }
          : state === "expired" ? { rightsExpiresAt: { lte: clock.now() }, revokedAt: null, archivedAt: null } : {},
      { kind },
      q ? { OR: [ ...(["name", "caption", "alt", "credit", "rights"] as const).map((field) =>
        ({ [field]: { contains: q, mode: "insensitive" as const } })), { tags: { some: { name: { contains: q, mode: "insensitive" as const } } } }] } : {},
    ],
  };
  const [assets, total] = await Promise.all([
    prisma.mediaAsset.findMany({ where, orderBy: [{ createdAt: "desc" }, { name: "desc" }], skip: (page - 1) * 30, take: 30, include: { tags: true } }),
    prisma.mediaAsset.count({ where }),
  ]);
  res.json({ data: assets.map(staffAsset), page, total });
}));

adminMediaRouter.get("/:name/usage", asyncHandler(async (req, res) => {
  const name = assetName.parse(req.params.name);
  if (!(await prisma.mediaAsset.count({ where: { name } }))) throw new ApiError("NOT_FOUND");
  res.json({ data: await mediaUsage(name, req.auth!.actor) });
}));

adminMediaRouter.patch("/:name", asyncHandler(async (req, res) =>
  res.json({ data: await updateAsset(req.auth!, assetName.parse(req.params.name), "edit", req.body, commandContext(req)) })));
for (const action of ["archive", "restore", "revoke"] as const) {
  adminMediaRouter.post(`/:name/${action}`, asyncHandler(async (req, res) =>
    res.json({ data: await updateAsset(req.auth!, assetName.parse(req.params.name), action, req.body, commandContext(req)) })));
}

const receiveAsset = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MEDIA_BYTES, files: 1, fields: 2 } }).single("file");
const receiveMedia = (req: Request, res: Response, next: NextFunction) => {
  assertCan(req.auth!.actor, "media.upload");
  receiveAsset(req, res, (error: unknown) => next(error ? invalidMedia() : undefined));
};
const uploadLimit = limitRequests("site-media-upload", 30);
const format = z.enum(["image", "video", "subtitles", "evidence"]);
adminMediaRouter.post("/", uploadLimit, receiveMedia, asyncHandler(async (req, res) =>
  res.status(201).json(await uploadAsset(req.auth!, req.file?.buffer, format.parse(req.body.format), commandContext(req), {}))));
adminMediaRouter.post("/:name/replace", uploadLimit, receiveMedia, asyncHandler(async (req, res) =>
  res.json(await uploadAsset(req.auth!, req.file?.buffer, format.parse(req.body.format), commandContext(req), { replace: {
    name: assetName.parse(req.params.name), expectedVersion: z.coerce.number().int().positive().parse(req.body.expectedVersion),
  } }))));

export default router;
