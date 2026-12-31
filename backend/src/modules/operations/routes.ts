import { Router } from "express";
import { z } from "zod";
import { assertCan } from "@/lib/authorise";
import { commandContext } from "@/lib/command";
import { limitRequests } from "@/lib/rateLimit";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import prisma from "@/utils/prisma";
import { auditDetail, auditNames, auditRows } from "./audit";
import { changeJob, exportAudit, queuePrune, queuePurge, saveSettings } from "./commands";
import { dashboard } from "./dashboard";
import { retentionImpact } from "./retention";
import { jobs, operations, orphans } from "./queries";
import { checks, restoreRows } from "./review";
import { auditFilter, idInput, jobFilter, mediaName } from "./schemas";

const auditLimit = limitRequests("audit-export", 20);
const operationsWrite = limitRequests("operations-write", 60);

export const deskRouter = Router();
deskRouter.get("/dashboard", authenticate, requireStaff, asyncHandler(async (req, res) => {
  res.json({ data: await dashboard(prisma, req.auth!.actor) });
}));
deskRouter.get("/changes", authenticate, requireStaff, asyncHandler(async (req, res) => {
  assertCan(req.auth!.actor, "audit.read");
  const { data, before } = await auditRows(prisma, auditFilter.parse(req.query));
  res.json({ data: await auditNames(prisma, data, req.auth!.actor.role === "ADMIN"), before });
}));
deskRouter.get("/changes/export.csv", authenticate, requireStaff, auditLimit, asyncHandler(async (req, res) => {
  const content = await exportAudit(req.auth!, req.query, commandContext(req));
  res.type("text/csv").attachment("azt-changes.csv").send(content);
}));
deskRouter.get("/changes/:id", authenticate, requireStaff, asyncHandler(async (req, res) => {
  assertCan(req.auth!.actor, "audit.read");
  const [data] = await auditNames(prisma, [await auditDetail(prisma, idInput.parse(req.params.id))], req.auth!.actor.role === "ADMIN");
  res.json({ data });
}));
deskRouter.get("/checks", authenticate, requireStaff, asyncHandler(async (req, res) => {
  const kind = z.enum(["alt", "rights", "consent", "links"]).parse(req.query.kind);
  res.json(await checks(prisma, req.auth!.actor, idInput.default(1).parse(req.query.page), kind));
}));
deskRouter.get("/restore", authenticate, requireStaff, asyncHandler(async (req, res) => {
  const kind = z.enum(["story", "issue", "event", "media"]).parse(req.query.kind);
  res.json(await restoreRows(prisma, req.auth!.actor, idInput.default(1).parse(req.query.page), kind));
}));

export const operationsRouter = Router();
operationsRouter.use(authenticate, requireStaff, (req, _res, next) => {
  assertCan(req.auth!.actor, "ops.manage");
  next();
});
operationsRouter.get("/", asyncHandler(async (_req, res) => {
  res.json({ data: await operations(prisma) });
}));
operationsRouter.get("/retention", limitRequests("retention-report", 30), asyncHandler(async (_req, res) => {
  res.json({ data: await retentionImpact(prisma) });
}));
operationsRouter.get("/jobs", asyncHandler(async (req, res) => {
  res.json(await jobs(prisma, jobFilter.parse(req.query)));
}));
operationsRouter.post("/jobs/:id/:action", operationsWrite, asyncHandler(async (req, res) => {
  const action = z.enum(["retry", "cancel"]).parse(req.params.action);
  res.json({ data: await changeJob(req.auth!, idInput.parse(req.params.id), action, req.body, commandContext(req)) });
}));
operationsRouter.put("/settings", operationsWrite, asyncHandler(async (req, res) => {
  res.json({ data: await saveSettings(req.auth!, req.body, commandContext(req)) });
}));
operationsRouter.post("/cache/prune", operationsWrite, asyncHandler(async (req, res) => {
  res.status(202).json({ data: await queuePrune(req.auth!, req.body, commandContext(req)) });
}));
operationsRouter.get("/orphans", asyncHandler(async (req, res) => {
  res.json(await orphans(prisma, req.query.after));
}));
operationsRouter.post("/orphans/:name/purge", operationsWrite, asyncHandler(async (req, res) => {
  res.status(202).json({ data: await queuePurge(req.auth!, mediaName.parse(req.params.name), req.body, commandContext(req)) });
}));
