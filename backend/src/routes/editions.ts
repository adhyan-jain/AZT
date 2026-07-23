import { Router } from "express";
import {
  listEditions,
  getEdition,
  createEdition,
  updateEdition,
  deleteEdition,
} from "@/controllers/editionsController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", listEditions);
router.get("/:slug", getEdition);
router.post("/", authenticate, requireAdmin, createEdition);
router.put("/:id", authenticate, requireAdmin, updateEdition);
router.delete("/:id", authenticate, requireAdmin, deleteEdition);

export default router;
