import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import { adminGetIssue, adminListIssues } from "@/modules/issues/queries";
import { adminGetArticle, adminRevisions, queue, storyEditionOptions, storyImpact } from "@/modules/stories/queries";

import { z } from "zod";
import { commandContext } from "@/lib/command";
import { limitRequests } from "@/lib/rateLimit";
import { storyAssignmentOptions, editionAssignmentOptions } from "@/modules/stories/assignments";
import { savedFilters, saveFilter, removeFilter } from "@/modules/stories/queue-commands";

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
const filterLimit = limitRequests("story-filters", 60);
const optionIds = z.string().transform((value) => [...new Set(value.split(","))]).transform((ids) => z.array(idParam).min(1).max(30).parse(ids as unknown[]));
router.get("/articles/edition-options", asyncHandler(async (req, res) =>
  res.json({ data: await storyEditionOptions(req.auth!.actor) }),
));
router.get("/articles/assignment-options", asyncHandler(async (req, res) =>
  res.json({ data: await storyAssignmentOptions(req.auth!.actor, optionIds.parse(req.query.ids)) }),
));
router.get("/articles/saved-filters", asyncHandler(async (req, res) =>
  res.json({ data: await savedFilters(req.auth!.actor) }),
));
router.post("/articles/saved-filters", filterLimit, asyncHandler(async (req, res) =>
  res.json({ data: await saveFilter(req.auth!, req.body, commandContext(req)) }),
));
router.delete("/articles/saved-filters/:id", filterLimit, asyncHandler(async (req, res) =>
  res.json({ data: await removeFilter(req.auth!, idParam.parse(req.params.id), commandContext(req)) }),
));
router.get("/articles/:id/impact", asyncHandler(async (req, res) =>
  res.json({ data: await storyImpact(req.auth!.actor, idParam.parse(req.params.id)) }),
));
router.get("/editions/:id/assignment-options", asyncHandler(async (req, res) =>
  res.json({ data: await editionAssignmentOptions(req.auth!.actor, idParam.parse(req.params.id)) }),
));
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
