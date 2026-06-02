import { Router } from "express";
import {
  listCommunities,
  createCommunity,
} from "@/controllers/communitiesController";

const router = Router();

router.get("/", listCommunities);
router.post("/", createCommunity);

export default router;
