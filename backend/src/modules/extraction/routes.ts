import { Request, Response, NextFunction, Router } from "express";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import * as commands from "./commands";
import * as queries from "./queries";

const actor = (req: Request) => req.auth!.actor;
const id = (req: Request) => idParam.parse(req.params.id);

// Unreleased page text: nothing may keep a copy.
const noStore = (req: Request, res: Response, next: NextFunction) => {
  res.set("Cache-Control", "private, no-store");
  next();
};

const send = (run: (req: Request) => Promise<unknown>, status = 200) =>
  asyncHandler(async (req, res) => res.status(status).json({ data: await run(req) }));

export const importsRouter = Router();
importsRouter.use(authenticate, requireStaff, noStore);
importsRouter.get("/:id", send((req) => queries.getRun(actor(req), id(req))));
importsRouter.get("/:id/pages/:n", send((req) => queries.getRunPage(actor(req), id(req), idParam.parse(req.params.n))));
importsRouter.post("/:id/cancel", send((req) => commands.cancelRun(req.auth!, id(req), commandContext(req))));
importsRouter.post("/:id/retry", send((req) => commands.retryRun(req.auth!, id(req), commandContext(req))));
importsRouter.post("/:id/drafts", send((req) => commands.createDrafts(req.auth!, id(req), req.body, commandContext(req))));

export const candidatesRouter = Router();
candidatesRouter.use(authenticate, requireStaff, noStore);
candidatesRouter.post("/merge", send((req) => commands.mergeCandidates(req.auth!, req.body, commandContext(req))));
candidatesRouter.patch("/:id", send((req) => commands.patchCandidate(req.auth!, id(req), req.body, commandContext(req))));
const actions = {
  split: commands.splitCandidate,
  exclude: commands.excludeCandidate,
  verify: commands.verifyCandidate,
  reopen: commands.reopenCandidate,
};
for (const [action, run] of Object.entries(actions)) {
  candidatesRouter.post(`/:id/${action}`, send((req) => run(req.auth!, id(req), req.body, commandContext(req))));
}

/** Mounted under /edition-files/:id/imports, after that router has authenticated. */
export const fileImports = {
  list: [noStore, send((req) => queries.listRuns(actor(req), id(req)))],
  create: send((req) => commands.createRun(req.auth!, id(req), commandContext(req)), 201),
};
