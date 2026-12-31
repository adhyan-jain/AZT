import { Router } from "express";
import { commandContext } from "@/lib/command";
import { limitRequests } from "@/lib/rateLimit";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idInput } from "@/modules/operations/schemas";
import prisma from "@/utils/prisma";
import { markRead, setPreference } from "./commands";
import { notifications } from "./queries";

const updates = limitRequests("notifications-write", 120);

export const notificationsRouter = Router();
notificationsRouter.use(authenticate, requireStaff);
notificationsRouter.get("/", asyncHandler(async (req, res) => {
  res.json(await notifications(prisma, req.auth!.actor));
}));
notificationsRouter.patch("/:id", updates, asyncHandler(async (req, res) => {
  res.json({ data: await markRead(req.auth!, idInput.parse(req.params.id), req.body, commandContext(req)) });
}));
notificationsRouter.put("/preferences/:kind", updates, asyncHandler(async (req, res) => {
  res.json({ data: await setPreference(req.auth!, req.params.kind, req.body, commandContext(req)) });
}));
