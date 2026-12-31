import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import { adminGetIssue, adminListIssues } from "@/modules/issues/queries";
import { adminGetArticle, adminRevisions, queue } from "@/modules/stories/queries";

// Staff read views. Each query checks its own permission.
const router = Router();
router.use(authenticate, requireStaff);

router.get("/editions", asyncHandler(async (req, res) => res.json({ data: await adminListIssues(req.auth!.actor) })));
router.get(
  "/editions/:id",
  asyncHandler(async (req, res) =>
    res.json({ data: await adminGetIssue(req.auth!.actor, idParam.parse(req.params.id)) }),
  ),
);

router.get("/articles", asyncHandler(async (req, res) => res.json(await queue(req.auth!.actor, req.query))));
router.get(
  "/articles/:id",
  asyncHandler(async (req, res) =>
    res.json({ data: await adminGetArticle(req.auth!.actor, idParam.parse(req.params.id)) }),
  ),
);
router.get(
  "/articles/:id/revisions",
  asyncHandler(async (req, res) =>
    res.json({ data: await adminRevisions(req.auth!.actor, idParam.parse(req.params.id)) }),
  ),
);

export default router;
