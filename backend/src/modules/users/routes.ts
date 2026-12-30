import { Router } from "express";
import { asyncHandler } from "@/lib/http";
import { commandContext } from "@/lib/command";
import { authenticate, requireAdmin } from "@/middleware/auth";
import { setUserRole, setUserStatus } from "./commands";
import { listUsers } from "./queries";

const router = Router();

router.use(authenticate, requireAdmin);

router.get("/", asyncHandler(async (req, res) => res.json({ data: await listUsers() })));
router.put(
  "/role",
  asyncHandler(async (req, res) =>
    res.json({ data: await setUserRole(req.auth!.actor, req.body, commandContext(req)) }),
  ),
);
router.put(
  "/status",
  asyncHandler(async (req, res) =>
    res.json({ data: await setUserStatus(req.auth!.actor, req.body, commandContext(req)) }),
  ),
);

export default router;
