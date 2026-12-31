import { Router } from "express";
import { assertCan } from "@/lib/authorise";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { limitRequests } from "@/lib/rateLimit";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import { assertRecentAuth } from "@/modules/auth/session";
import { createToken, revokeToken } from "./commands";
import { changes, feed, listTokens } from "./queries";

export const distributionRouter = Router();
distributionRouter.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
}, limitRequests("distribution-read", 120));
distributionRouter.get("/feed", asyncHandler(async (req, res) => res.json(await feed(req.header("authorization"), req.query))));
distributionRouter.get("/changes", asyncHandler(async (req, res) => res.json(await changes(req.header("authorization"), req.query))));

export const feedTokensRouter = Router();
feedTokensRouter.use(authenticate, requireStaff, limitRequests("feed-token-admin", 60));
feedTokensRouter.get("/", asyncHandler(async (req, res) => {
  assertCan(req.auth!.actor, "feed.manage");
  assertRecentAuth(req.auth!);
  res.json({ data: await listTokens() });
}));
feedTokensRouter.post("/", asyncHandler(async (req, res) =>
  res.status(201).json({ data: await createToken(req.auth!, req.body, commandContext(req)) })));
feedTokensRouter.delete("/:id", asyncHandler(async (req, res) =>
  res.json({ data: await revokeToken(req.auth!, idParam.parse(req.params.id), commandContext(req)) })));
