import { Request, Router } from "express";
import { asyncHandler } from "@/lib/http";
import { commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { authenticate, optionalAuthenticate, requireStaff } from "@/middleware/auth";
import { limitRequests } from "@/lib/rateLimit";
import { assignStory, endStoryAssignment } from "./assignments";
import { annotate, decideAnnotation } from "./review";
import { bulkStories } from "./queue-commands";
import { idParam } from "@/modules/auth/schemas";
import * as commands from "./commands";
import { getArticle, listArticles } from "./queries";

const router = Router();
const staff = [authenticate, requireStaff];

router.get("/", optionalAuthenticate, asyncHandler(async (req, res) => {
  res.set("Cache-Control", req.auth ? "private, no-store" : "no-store");
  res.json(await listArticles(req));
}));
router.get("/:slug", optionalAuthenticate, asyncHandler(async (req, res) => {
  res.set("Cache-Control", req.auth ? "private, no-store" : "no-store");
  const result = await getArticle(req).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 410) res.set("X-Robots-Tag", "noindex");
    throw error;
  });
  if (result.redirect) return res.redirect(308, `/api/articles/${encodeURIComponent(result.redirect)}`);
  if (result.data && !result.data.isPublished) res.set("X-Robots-Tag", "noindex");
  // The site moves a headline address to the numbered one.
  if (result.data?.isPublished) res.set("X-Story-Id", String(result.data.id));
  res.json(result);
}));

router.post(
  "/",
  staff,
  asyncHandler(async (req, res) =>
    res.status(201).json({ data: await commands.createStory(req.auth!, req.body, commandContext(req)) }),
  ),
);

type Command = (
  actor: Parameters<typeof commands.submit>[0],
  id: number,
  body: unknown,
  ctx: ReturnType<typeof commandContext>,
) => Promise<unknown>;

const run = (command: Command) =>
  asyncHandler(async (req: Request, res) =>
    res.json({ data: await command(req.auth!, idParam.parse(req.params.id), req.body, commandContext(req)) }),
  );

const writeLimit = limitRequests("story-desk", 120);
router.post("/bulk", staff, limitRequests("story-bulk", 30), asyncHandler(async (req, res) =>
  res.json({ data: await bulkStories(req.auth!, req.body, commandContext(req)) }),
));
router.post("/:id/assignments", staff, writeLimit, run(assignStory));
router.delete("/:id/assignments/:assignmentId", staff, writeLimit, asyncHandler(async (req, res) =>
  res.json({ data: await endStoryAssignment(req.auth!, idParam.parse(req.params.id), idParam.parse(req.params.assignmentId), req.body, commandContext(req)) }),
));
router.post("/:id/annotations", staff, writeLimit, run(annotate));
router.post("/:id/annotations/:annotationId/decision", staff, writeLimit, asyncHandler(async (req, res) =>
  res.json({ data: await decideAnnotation(req.auth!, idParam.parse(req.params.id), idParam.parse(req.params.annotationId), req.body, commandContext(req)) }),
));
for (const [path, command] of [
  ["duplicate", commands.duplicateStory], ["restore", commands.restoreStory],
  ["purge", commands.purgeStory], ["slug", commands.changeSlug],
] as const) router.post(`/:id/${path}`, staff, writeLimit, run(command));

router.put("/:id", staff, run(commands.setPlacement));
router.put("/:id/draft", staff, run(commands.saveDraft));
router.put("/:id/pages", staff, run(commands.setPages));
router.delete("/:id", staff, run(commands.deleteStory));
for (const [path, command] of [
  ["restore-revision", commands.restoreRevision],
  ["submit", commands.submit],
  ["request-changes", commands.requestChanges],
  ["reject", commands.reject],
  ["approve", commands.approve],
  ["schedule", commands.schedule],
  ["unschedule", commands.unschedule],
  ["release", commands.release],
  ["publish-now", commands.publishNow],
  ["withdraw", commands.withdraw],
] as const) {
  router.post(`/:id/${path}`, staff, run(command));
}

export default router;
