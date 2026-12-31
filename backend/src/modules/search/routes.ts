import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import { search } from "./queries";

const router = Router();
router.get("/", asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(await search(req.query));
}));
export default router;
