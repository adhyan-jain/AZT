import { Router } from "express";
import {
  listCommunities,
  createCommunity,
} from "@/controllers/communitiesController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", listCommunities);
router.post("/", authenticate, requireAdmin, createCommunity);

export default router;
