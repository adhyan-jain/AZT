import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { Router, type Request, type Response } from "express";
import multer from "multer";
import { commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { asyncHandler } from "@/lib/http";
import { limitRequests } from "@/lib/rateLimit";
import { s3Bucket, s3Client } from "@/lib/s3";
import { authenticate, requireStaff } from "@/middleware/auth";
import { MAX_IMAGE_BYTES, notAnImage, toWebp } from "@/modules/media/store";
import { calendar } from "./calendar";
import * as commands from "./commands";
import { assetKey } from "./model";
import * as queries from "./queries";
import * as schema from "./schemas";

const noStore = (_req: Request, res: Response, next: () => void) => {
  res.set("Cache-Control", "private, no-store");
  next();
};

const ENTRY_WINDOW_MS = 15 * 60_000;

async function streamPhoto(assetId: string, res: Response) {
  const object = await s3Client.send(new GetObjectCommand({ Bucket: s3Bucket, Key: `media/${assetKey(assetId)}` }))
    .catch((error: Error) => {
      if (error.name === "NoSuchKey" || error.name === "NotFound") throw new ApiError("NOT_FOUND");
      throw error;
    });
  res.set({ "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff" });
  if (object.ContentLength !== undefined) res.set("Content-Length", String(object.ContentLength));
  await pipeline(object.Body as Readable, res).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ERR_STREAM_PREMATURE_CLOSE") throw new ApiError("INTERNAL");
  });
}

export function publicEventsRouter() {
  const router = Router();
  router.use(noStore);
  router.get("/", asyncHandler(async (req, res) => res.json(await queries.listPublic(req.query))));
  router.get("/:slug/calendar.ics", asyncHandler(async (req, res) => {
    const event = await queries.eventBySlug(req.params.slug as string);
    res.set({
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="azt-event.ics"',
    }).send(calendar(event));
  }));
  router.get("/:slug/media/:assetId", asyncHandler(async (req, res) =>
    streamPhoto(await queries.publicMedia(req.params.slug as string, req.params.assetId as string), res)));
  router.get("/:slug", asyncHandler(async (req, res) =>
    res.json({ data: await queries.detailPublic(req.params.slug as string) })));
  const registration = limitRequests("event-registration", 30, { windowMs: ENTRY_WINDOW_MS });
  router.post("/:slug/entries", registration, asyncHandler(async (req, res) =>
    res.status(201).json({ data: await commands.register(req.params.slug as string, req.body, commandContext(req)) })));
  return router;
}

export function publicEntriesRouter() {
  const router = Router();
  const options = { windowMs: ENTRY_WINDOW_MS, skipSuccessfulRequests: true };
  const ip = limitRequests("event-receipt-ip", 50, options);
  const reference = limitRequests("event-receipt-reference", 10, {
    ...options,
    keyGenerator: (req) => {
      const value: unknown = req.body?.reference;
      return typeof value === "string" ? value.trim().toUpperCase().slice(0, 80) : "";
    },
  });
  router.use(noStore);
  router.post("/lookup", ip, reference, asyncHandler(async (req, res) => res.json({ data: await queries.lookup(req.body) })));
  for (const action of ["withdraw", "consent"] as const) {
    router.post(`/${action}`, ip, reference, asyncHandler(async (req, res) =>
      res.json({ data: await commands.changeReceipt(action, req.body, commandContext(req)) })));
  }
  return router;
}

const admin = Router();
const id = (req: Request) => schema.id.parse(req.params.id);
admin.use(noStore, authenticate, requireStaff);
admin.get("/", asyncHandler(async (req, res) => res.json(await queries.listStaff(req.auth!.actor, req.query))));
admin.get("/:id", asyncHandler(async (req, res) => res.json({ data: await queries.detailStaff(req.auth!.actor, id(req)) })));
admin.post("/", asyncHandler(async (req, res) =>
  res.status(201).json({ data: await commands.createEvent(req.auth!, req.body, commandContext(req)) })));
admin.patch("/:id", asyncHandler(async (req, res) =>
  res.json({ data: await commands.updateEvent(req.auth!, id(req), req.body, commandContext(req)) })));
admin.post("/:id/actions/:action", asyncHandler(async (req, res) =>
  res.json({ data: await commands.changeEvent(req.auth!, id(req), schema.eventAction.parse(req.params.action), req.body, commandContext(req)) })));
admin.post("/:id/entries/bulk", asyncHandler(async (req, res) =>
  res.json({ data: await commands.bulkEntries(req.auth!, id(req), req.body, commandContext(req)) })));
admin.post("/:id/entries/:entryId/:action", asyncHandler(async (req, res) =>
  res.json({ data: await commands.changeEntry(
    req.auth!, id(req), schema.id.parse(req.params.entryId), schema.entryAction.parse(req.params.action), req.body, commandContext(req),
  ) })));
admin.get("/:id/attendance.csv", asyncHandler(async (req, res) => {
  const csv = await commands.exportAttendance(req.auth!, id(req), commandContext(req));
  res.set({
    "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="azt-attendance.csv"',
    "X-Content-Type-Options": "nosniff",
  }).send(csv);
}));

const receive = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }).single("file");
admin.post("/:id/media/:kind",
  asyncHandler(async (req, _res, next) => {
    await queries.authoriseUpload(req.auth!.actor, id(req));
    next();
  }),
  (req, res, next) => receive(req, res, (error: unknown) => next(error ? notAnImage() : undefined)),
  asyncHandler(async (req, res) => {
    if (!req.file) throw notAnImage();
    res.status(201).json({ data: await commands.uploadAsset(
      req.auth!, id(req), req.params.kind, await toWebp(req.file.buffer), commandContext(req),
    ) });
  }),
);
admin.get("/:id/media/:assetId", asyncHandler(async (req, res) =>
  streamPhoto(await queries.staffMedia(req.auth!.actor, id(req), req.params.assetId as string), res)));
admin.post("/:id/photos", asyncHandler(async (req, res) =>
  res.status(201).json({ data: await commands.changePhoto(req.auth!, id(req), undefined, req.body, commandContext(req)) })));
admin.patch("/:id/photos/:photoId", asyncHandler(async (req, res) => res.json({
  data: await commands.changePhoto(req.auth!, id(req), schema.id.parse(req.params.photoId), req.body, commandContext(req)),
})));
admin.delete("/:id/photos/:photoId", asyncHandler(async (req, res) => res.json({
  data: await commands.changePhoto(req.auth!, id(req), schema.id.parse(req.params.photoId), req.body, commandContext(req), true),
})));

export const adminEventsRouter = admin;
