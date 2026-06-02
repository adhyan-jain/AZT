import { Router } from "express";
import { listRegions, createRegion } from "@/controllers/regionsController";

const router = Router();

router.get("/", listRegions);
router.post("/", createRegion);

export default router;
