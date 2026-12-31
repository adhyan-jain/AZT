import { randomUUID } from "node:crypto";
import { Router, type Request } from "express";
import { MemoryStore } from "express-rate-limit";
import { assertCan, authorizeStaff } from "@/lib/authorise";
import { commandContext, runCommand } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { asyncHandler } from "@/lib/http";
import { limitRequests } from "@/lib/rateLimit";
import { authenticate, requireStaff } from "@/middleware/auth";
import prisma from "@/utils/prisma";
import { recordEvent } from "./commands";
import { analytics, analyticsCsv } from "./queries";
import { rangeInput } from "./schemas";

export const privacySignal = (req: Request) => req.get("DNT") === "1" || req.get("Sec-GPC") === "1";

export const analyticsRouter = Router();
analyticsRouter.post("/", limitRequests("analytics", 90, { store: new MemoryStore() }), asyncHandler(async (req, res) => {
  const origin = req.get("Origin");
  const fetchSite = req.get("Sec-Fetch-Site");
  const ownOrigin = `${req.protocol}://${req.get("Host")}`;
  // The frontend rewrite may replace Host with the backend host.
  if (!req.is("application/json") || !(fetchSite === "same-origin" || (!fetchSite && origin === ownOrigin))) {
    throw new ApiError("FORBIDDEN", undefined, "यह अनुरोध इसी वेबसाइट से भेजें");
  }
  await recordEvent(req.body, privacySignal(req), { correlationId: randomUUID() });
  res.status(204).end();
}));

export const adminAnalyticsRouter = Router();
adminAnalyticsRouter.use(authenticate, requireStaff);
adminAnalyticsRouter.get("/", asyncHandler(async (req, res) => {
  assertCan(req.auth!.actor, "analytics.aggregate.read");
  res.json(await analytics(prisma, rangeInput.parse(req.query)));
}));
adminAnalyticsRouter.get("/export.csv", limitRequests("analytics-export", 20), asyncHandler(async (req, res) => {
  const session = req.auth!;
  const input = rangeInput.parse(req.query);
  const content = await runCommand({ name: "analytics.export", actorId: session.user.id, input, ctx: commandContext(req), once: true,
    authorize: (tx) => authorizeStaff(tx, session, "analytics.aggregate.read"),
  }, async (tx) => ({ result: await analyticsCsv(tx, input), audit: { action: "analytics.export", resourceType: "AnalyticsDaily" } }));
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="azt-analytics.csv"' })
    .send(content);
}));
