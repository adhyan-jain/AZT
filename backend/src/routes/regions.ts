import { Router } from "express";
import { listRegions, createRegion } from "@/controllers/regionsController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", listRegions);
router.post("/", authenticate, requireAdmin, createRegion);

export default router;
