import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from "@/controllers/categoriesController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", asyncHandler(listCategories));
router.post("/", authenticate, requireAdmin, asyncHandler(createCategory));
router.put("/:id", authenticate, requireAdmin, asyncHandler(updateCategory));
router.delete("/:id", authenticate, requireAdmin, asyncHandler(deleteCategory));

export default router;
