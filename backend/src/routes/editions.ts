import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import {
  listEditions,
  getEdition,
  createEdition,
  updateEdition,
  deleteEdition,
} from "@/controllers/editionsController";
import { authenticate, optionalAuthenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", asyncHandler(listEditions));
router.get("/:slug", optionalAuthenticate, asyncHandler(getEdition));
router.post("/", authenticate, requireAdmin, asyncHandler(createEdition));
router.put("/:id", authenticate, requireAdmin, asyncHandler(updateEdition));
router.delete("/:id", authenticate, requireAdmin, asyncHandler(deleteEdition));

export default router;
