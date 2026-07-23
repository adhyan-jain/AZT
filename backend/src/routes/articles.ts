import { Router } from "express";
import {
  listArticles,
  getArticle,
  createArticle,
  updateArticle,
  deleteArticle,
} from "@/controllers/articlesController";
import { authenticate, optionalAuthenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", optionalAuthenticate, listArticles);
router.get("/:slug", optionalAuthenticate, getArticle);
router.post("/", authenticate, requireAdmin, createArticle);
router.put("/:id", authenticate, requireAdmin, updateArticle);
router.delete("/:id", authenticate, requireAdmin, deleteArticle);

export default router;
