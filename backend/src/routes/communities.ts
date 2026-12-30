import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import {
  listCommunities,
  createCommunity,
  updateCommunity,
  deleteCommunity,
} from "@/controllers/communitiesController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", asyncHandler(listCommunities));
router.post("/", authenticate, requireAdmin, asyncHandler(createCommunity));
router.put("/:id", authenticate, requireAdmin, asyncHandler(updateCommunity));
router.delete("/:id", authenticate, requireAdmin, asyncHandler(deleteCommunity));

export default router;
