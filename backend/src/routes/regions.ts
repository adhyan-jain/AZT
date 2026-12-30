import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import {
  listRegions,
  createRegion,
  updateRegion,
  deleteRegion,
} from "@/controllers/regionsController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", asyncHandler(listRegions));
router.post("/", authenticate, requireAdmin, asyncHandler(createRegion));
router.put("/:id", authenticate, requireAdmin, asyncHandler(updateRegion));
router.delete("/:id", authenticate, requireAdmin, asyncHandler(deleteRegion));

export default router;
