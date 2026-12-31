import { z } from "zod";
import { ApiError } from "@/lib/errors";
import { assertCan } from "@/lib/authorise";
import { isRead, limitRequests } from "@/lib/rateLimit";
import { sendStoredMedia } from "@/modules/media/routes";
import { listingSlug } from "./schemas";
import { Router } from "express";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import { createRelease, deleteRelease, updateRelease, saveListing, changeListing } from "./commands";
import { listReleases, listingPhoto, listingRequests, publicListings, staffListings } from "./queries";

const router = Router();
router.get("/", asyncHandler(async (req, res) => res.json({ data: await listReleases() })));
router.use(authenticate, requireStaff);
router.post("/", asyncHandler(async (req, res) =>
  res.status(201).json({ data: await createRelease(req.auth!, req.body, commandContext(req)) }),
));
router.put("/:id", asyncHandler(async (req, res) =>
  res.json({ data: await updateRelease(req.auth!, idParam.parse(req.params.id), req.body, commandContext(req)) }),
));
router.delete("/:id", asyncHandler(async (req, res) =>
  res.json(await deleteRelease(req.auth!, idParam.parse(req.params.id), commandContext(req))),
));

export default router;

export const publicListingsRouter = Router();
publicListingsRouter.use(limitRequests("directory-listings-read", 3000, { passOnStoreError: true }), (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
publicListingsRouter.get("/", asyncHandler(async (req, res) => res.json(await publicListings(req.query))));
publicListingsRouter.get("/:slug", asyncHandler(async (req, res) => {
  const { data: [item] } = await publicListings({}, listingSlug.parse(req.params.slug));
  if (!item) throw new ApiError("NOT_FOUND");
  res.json({ data: item });
}));
publicListingsRouter.get("/:slug/photo", asyncHandler(async (req, res) => {
  const asset = await listingPhoto(listingSlug.parse(req.params.slug));
  if (!asset) throw new ApiError("NOT_FOUND");
  await sendStoredMedia(req, res, asset.name, asset.objectName);
}));

export const adminListingsRouter = Router();
adminListingsRouter.use(authenticate, requireStaff, limitRequests("directory-listings-staff-read", 600, {
  skip: (req) => !isRead(req.method),
}), (req, _res, next) => {
  assertCan(req.auth!.actor, "settings.manage");
  next();
});
adminListingsRouter.get("/", asyncHandler(async (req, res) => res.json(await staffListings(req.query))));
adminListingsRouter.get("/:slug/requests", asyncHandler(async (req, res) =>
  res.json({ data: await listingRequests(listingSlug.parse(req.params.slug), req.auth!.actor) }),
));
adminListingsRouter.put("/:slug", limitRequests("directory-listings-write", 120), asyncHandler(async (req, res) =>
  res.json({ data: await saveListing(req.auth!, listingSlug.parse(req.params.slug), req.body, commandContext(req)) }),
));
adminListingsRouter.post("/:slug/state/:state", limitRequests("directory-listings-state", 120), asyncHandler(async (req, res) =>
  res.json({ data: await changeListing(req.auth!, listingSlug.parse(req.params.slug),
    z.enum(["DRAFT", "REVIEW", "LIVE", "WITHDRAWN"]).parse(req.params.state), req.body, commandContext(req)) }),
));
