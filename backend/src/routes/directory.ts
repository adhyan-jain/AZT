import { Router } from "express";
import {
  listReleases,
  createRelease,
  updateRelease,
  deleteRelease,
} from "@/controllers/directoryController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", listReleases);
router.post("/", authenticate, requireAdmin, createRelease);
router.put("/:id", authenticate, requireAdmin, updateRelease);
router.delete("/:id", authenticate, requireAdmin, deleteRelease);

export default router;
