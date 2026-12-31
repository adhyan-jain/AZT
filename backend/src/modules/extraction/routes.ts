import { Request, Response, NextFunction, Router } from "express";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import { limitRequests } from "@/lib/rateLimit";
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
for (const action of ["pause", "resume", "manual"] as const) {
  importsRouter.post(`/:id/${action}`, limitRequests(`import-${action}`, 30),
    send((req) => commands.setRunState(req.auth!, id(req), action, req.body, commandContext(req))));
}
importsRouter.post("/:id/stories", limitRequests("import-manual-story", 30),
  send((req) => commands.manualStory(req.auth!, id(req), req.body, commandContext(req)), 201));

export const candidatesRouter = Router();
candidatesRouter.use(authenticate, requireStaff, noStore);
candidatesRouter.get("/:id/proof", limitRequests("candidate-proof-read", 180), send((req) => queries.getProof(actor(req), id(req))));
candidatesRouter.post("/:id/proof", limitRequests("candidate-proof", 120),
  send((req) => commands.proofAction(req.auth!, id(req), req.body, commandContext(req))));
candidatesRouter.post("/:id/reconcile", limitRequests("candidate-reconcile", 30),
  send((req) => commands.reconcileCandidate(req.auth!, id(req), req.body, commandContext(req))));
candidatesRouter.post("/merge", send((req) => commands.mergeCandidates(req.auth!, req.body, commandContext(req))));
candidatesRouter.patch("/:id", send((req) => commands.patchCandidate(req.auth!, id(req), req.body, commandContext(req))));
candidatesRouter.post("/:id/link", limitRequests("candidate-link-story", 30),
  send((req) => commands.linkStory(req.auth!, id(req), req.body, commandContext(req))));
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
