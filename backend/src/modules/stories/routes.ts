import { Request, Router } from "express";
import { asyncHandler } from "@/lib/http";
import { commandContext } from "@/lib/command";
import { authenticate, optionalAuthenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import * as commands from "./commands";
import { getArticle, listArticles } from "./queries";

const router = Router();
const staff = [authenticate, requireStaff];

router.get("/", optionalAuthenticate, asyncHandler(async (req, res) => res.json(await listArticles(req))));
router.get("/:slug", optionalAuthenticate, asyncHandler(async (req, res) => res.json({ data: await getArticle(req) })));

router.post(
  "/",
  staff,
  asyncHandler(async (req, res) =>
    res.status(201).json({ data: await commands.createStory(req.auth!.actor, req.body, commandContext(req)) }),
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
    res.json({ data: await command(req.auth!.actor, idParam.parse(req.params.id), req.body, commandContext(req)) }),
  );

router.put("/:id", staff, run(commands.setPlacement));
router.put("/:id/draft", staff, run(commands.saveDraft));
router.put("/:id/pages", staff, run(commands.setPages));
router.delete("/:id", staff, run((actor, id, _body, ctx) => commands.deleteStory(actor, id, ctx)));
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
