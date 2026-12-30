import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import {
  listReleases,
  createRelease,
  updateRelease,
  deleteRelease,
} from "@/controllers/directoryController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", asyncHandler(listReleases));
router.post("/", authenticate, requireAdmin, asyncHandler(createRelease));
router.put("/:id", authenticate, requireAdmin, asyncHandler(updateRelease));
router.delete("/:id", authenticate, requireAdmin, asyncHandler(deleteRelease));

export default router;
