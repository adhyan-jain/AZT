import { Router } from "express";
import {
  listEditions,
  getEdition,
  createEdition,
} from "@/controllers/editionsController";

const router = Router();

router.get("/", listEditions);
router.get("/:slug", getEdition);
router.post("/", createEdition);

export default router;
