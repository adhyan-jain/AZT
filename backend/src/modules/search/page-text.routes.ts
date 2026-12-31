import { Router } from "express";
import { z } from "zod";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { limitRequests } from "@/lib/rateLimit";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import { issueAssignments, issueNotFound, needIssue } from "@/modules/issues/model";
import prisma from "@/utils/prisma";
import { clearPageText } from "./page-text.commands";
import { issuePageText } from "./page-text.queries";

export const issueTextRouter = Router();
issueTextRouter.get("/:slug/:page", limitRequests("issue-text-read", 600, { passOnStoreError: true }), asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ data: await issuePageText(z.string().max(200).parse(req.params.slug), idParam.parse(req.params.page)) });
}));

export const adminIssueTextRouter = Router();
adminIssueTextRouter.use(authenticate, requireStaff);
adminIssueTextRouter.get("/:id/:fileId/:page", limitRequests("issue-text-staff-read", 600), asyncHandler(async (req, res) => {
  const id = idParam.parse(req.params.id);
  const fileId = idParam.parse(req.params.fileId);
  const pageNumber = idParam.parse(req.params.page);
  const edition = await prisma.edition.findUnique({ where: { id }, include: { assignments: issueAssignments } });
  if (!edition) throw issueNotFound();
  needIssue(req.auth!.actor, edition, "approval.grant");
  const page = await prisma.editionPage.findFirst({
    where: { fileId, pageNumber, file: { editionId: id } },
    select: { textContent: true, publicText: true, printLabel: true },
  });
  if (!page) throw issueNotFound();
  res.json({ data: { ...page, version: edition.version } });
}));
adminIssueTextRouter.put("/:id/:fileId/:page", limitRequests("issue-text-write", 120), asyncHandler(async (req, res) => {
  res.json({ data: await clearPageText(req.auth!, idParam.parse(req.params.id), idParam.parse(req.params.fileId),
    idParam.parse(req.params.page), req.body, commandContext(req)) });
}));
