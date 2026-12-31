import { Router } from "express";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import { createRelease, deleteRelease, updateRelease } from "./commands";
import { listReleases } from "./queries";

const router = Router();
router.get("/", asyncHandler(async (req, res) => res.json({ data: await listReleases() })));
router.use(authenticate, requireStaff);
router.post("/", asyncHandler(async (req, res) =>
  res.status(201).json({ data: await createRelease(req.auth!, req.body, commandContext(req)) }),
));
router.put("/:id", asyncHandler(async (req, res) =>
  res.json({ data: await updateRelease(req.auth!, idParam.parse(req.params.id), req.body, commandContext(req)) }),
));
router.delete("/:id", asyncHandler(async (req, res) =>
  res.json(await deleteRelease(req.auth!, idParam.parse(req.params.id), commandContext(req))),
));

export default router;
