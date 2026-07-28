import { Router } from "express";
import {
  listCommunities,
  createCommunity,
  updateCommunity,
  deleteCommunity,
} from "@/controllers/communitiesController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", listCommunities);
router.post("/", authenticate, requireAdmin, createCommunity);
router.put("/:id", authenticate, requireAdmin, updateCommunity);
router.delete("/:id", authenticate, requireAdmin, deleteCommunity);

export default router;
