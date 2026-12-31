import { privacySignal } from "@/modules/analytics/routes";
import { randomUUID } from "node:crypto";
import { Router, type Request, type RequestHandler } from "express";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { limitRequests } from "@/lib/rateLimit";
import { authenticate, requireStaff } from "@/middleware/auth";
import prisma from "@/utils/prisma";
import { create, senderCommand, staffCommand } from "./commands";
import { sendAttachment, withMultipart } from "./files";
import { attachment, detail, list, receipt, receiptItem } from "./queries";
import { routeId, staffInputs, type StaffAction } from "./schemas";

const privateResponse: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
};

const ctx = (req: Request) => ({ ...commandContext(req), correlationId: randomUUID() });

export function submissionsRouter() {
  const router = Router();
  const intakeRate = limitRequests("submissions-intake", 6, { windowMs: 60 * 60_000 });
  const followUpRate = limitRequests("submissions-follow-up", 10, { windowMs: 15 * 60_000 });
  router.use(privateResponse);
  router.post("/", intakeRate, asyncHandler(async (req, res) => {
    const data = await withMultipart(req, res, (files) => create(req.body, files, ctx(req), privacySignal(req)));
    res.status(201).json({ data });
  }));
  router.post("/lookup", followUpRate, asyncHandler(async (req, res) => {
    const item = await receiptItem(prisma, req.body);
    res.json({ data: await receipt(prisma, item) });
  }));
  for (const action of ["reply", "withdraw"] as const) {
    router.post(`/${action}`, followUpRate, asyncHandler(async (req, res) => {
      // Resolve the credential before any idempotency conflict can reveal a record.
      await receiptItem(prisma, req.body);
      res.json({ data: await senderCommand(action, req.body, ctx(req)) });
    }));
  }
  return router;
}

export const adminSubmissionsRouter = Router();
adminSubmissionsRouter.use(privateResponse, authenticate, requireStaff);
adminSubmissionsRouter.get("/", asyncHandler(async (req, res) => {
  res.json(await list(req.auth!.actor, req.query));
}));
adminSubmissionsRouter.get("/:id", asyncHandler(async (req, res) => {
  res.json({ data: await detail(req.auth!.actor, routeId.parse(req.params.id)) });
}));
adminSubmissionsRouter.get("/:id/attachments/:attachmentId", asyncHandler(async (req, res) => {
  const file = await attachment(req.auth!.actor, routeId.parse(req.params.id), routeId.parse(req.params.attachmentId));
  await sendAttachment(req, res, file);
}));
for (const action of Object.keys(staffInputs) as StaffAction[]) {
  adminSubmissionsRouter.post(`/:id/${action}`, asyncHandler(async (req, res) => {
    const data = await staffCommand(action, req.auth!, routeId.parse(req.params.id), req.body, ctx(req));
    res.json({ data });
  }));
}
