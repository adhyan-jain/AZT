import { Router } from "express";
import {
  listRegions,
  createRegion,
  updateRegion,
  deleteRegion,
} from "@/controllers/regionsController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", listRegions);
router.post("/", authenticate, requireAdmin, createRegion);
router.put("/:id", authenticate, requireAdmin, updateRegion);
router.delete("/:id", authenticate, requireAdmin, deleteRegion);

export default router;
