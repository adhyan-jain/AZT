import { Request, Router } from "express";
import { asyncHandler } from "@/lib/http";
import { limitRequests } from "@/lib/rateLimit";
import { transferOptions, transferWork } from "@/modules/stories/assignments";
import { commandContext } from "@/lib/command";
import { authenticate, requireStaff } from "@/middleware/auth";
import { issueRecovery } from "@/modules/auth/recovery";
import { idParam } from "@/modules/auth/schemas";
import * as commands from "./commands";
import * as queries from "./queries";

const router = Router();
router.use(authenticate, requireStaff);

const send = (run: (req: Request) => unknown, status = 200) =>
  asyncHandler(async (req, res) => res.status(status).json({ data: await run(req) }));
const id = (req: Request) => idParam.parse(req.params.id);

router.get("/", send((req) => queries.listUsers(req.auth!.actor)));
router.get("/roles", send((req) => queries.listRoles(req.auth!.actor)));
router.get("/invitations", send((req) => queries.listInvitations(req.auth!.actor)));
router.get("/:id/access-history", asyncHandler(async (req, res) =>
  res.json(await queries.accessHistory(req.auth!.actor, id(req), req.query.cursor)),
));

router.get("/:id/work-transfer", send((req) => transferOptions(req.auth!.actor, id(req))));
router.post("/:id/work-transfer", limitRequests("work-transfer", 30),
  send((req) => transferWork(req.auth!, id(req), req.body, commandContext(req))),
);

router.put("/role", send((req) => commands.setUserRole(req.auth!, req.body, commandContext(req))));
router.put("/status", send((req) => commands.setUserStatus(req.auth!, req.body, commandContext(req))));
router.post("/:id/grants", send((req) => commands.addGrant(req.auth!, id(req), req.body, commandContext(req)), 201));
router.delete("/grants/:grantId", asyncHandler(async (req, res) =>
  res.json(await commands.revokeGrant(req.auth!, idParam.parse(req.params.grantId), req.body, commandContext(req))),
));
router.post("/invitations", send((req) => commands.createInvitation(req.auth!, req.body, commandContext(req)), 201));
router.delete("/invitations/:id", asyncHandler(async (req, res) =>
  res.json(await commands.revokeInvitation(req.auth!, id(req), commandContext(req))),
));
router.post("/:id/recovery", limitRequests("issue-recovery", 15),
  send((req) => issueRecovery(req.auth!, id(req), req.body, commandContext(req)), 201));
router.post("/:id/reset-mfa", asyncHandler(async (req, res) =>
  res.json(await commands.resetMfa(req.auth!, id(req), req.body, commandContext(req))),
));
router.post("/:id/revoke-sessions", asyncHandler(async (req, res) =>
  res.json(await commands.revokeUserSessions(req.auth!, id(req), req.body, commandContext(req))),
));

export default router;
