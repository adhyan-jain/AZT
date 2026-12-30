import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import {
  listArticles,
  getArticle,
  createArticle,
  updateArticle,
  deleteArticle,
} from "@/controllers/articlesController";
import { authenticate, optionalAuthenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", optionalAuthenticate, asyncHandler(listArticles));
router.get("/:slug", optionalAuthenticate, asyncHandler(getArticle));
router.post("/", authenticate, requireAdmin, asyncHandler(createArticle));
router.put("/:id", authenticate, requireAdmin, asyncHandler(updateArticle));
router.delete("/:id", authenticate, requireAdmin, asyncHandler(deleteArticle));

export default router;
