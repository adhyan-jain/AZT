import { ApiError } from "@/lib/errors";
import { z } from "zod";
import { sessionAccess } from "@/policy";
import { Router } from "express";
import { assertCan } from "@/lib/authorise";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { isRead, limitRequests } from "@/lib/rateLimit";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import prisma from "@/utils/prisma";
import { mergeSubjects, saveSubject, undoSubjectMerge } from "./subjects.commands";
import { exportSubjects, mergeImpact, publicSubjectPage, publicSubjects, staffSubjects, subjectPicker } from "./subjects.queries";
import { subjectKind } from "./subjects.schemas";

export const publicSubjectsRouter = Router();
publicSubjectsRouter.use(limitRequests("subjects-read", 3000, { passOnStoreError: true }), (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
publicSubjectsRouter.get("/", asyncHandler(async (req, res) => res.json(await publicSubjects(req.query))));
publicSubjectsRouter.get("/:kind/:slug", asyncHandler(async (req, res) => {
  const result = await publicSubjectPage(subjectKind.parse(req.params.kind), z.string().min(1).max(300).parse(req.params.slug), req.query);
  if (result.redirect) return res.redirect(308, result.redirect);
  res.json(result);
}));

export const adminSubjectsRouter = Router();
adminSubjectsRouter.use(authenticate, requireStaff, limitRequests("subjects-staff-read", 600, {
  skip: (req) => !isRead(req.method),
}));
adminSubjectsRouter.get("/options", asyncHandler(async (req, res) => {
  if (!sessionAccess(req.auth!.actor).permissions.some((key) =>
    key === "draft.create" || key === "draft.edit" || key === "article.classify" || key === "settings.manage")) {
    throw new ApiError("FORBIDDEN");
  }
  res.json({ data: await subjectPicker(req.query) });
}));
adminSubjectsRouter.get("/export", limitRequests("subjects-export", 30), asyncHandler(async (req, res) => {
  if (!sessionAccess(req.auth!.actor).permissions.some((key) => key === "settings.manage" || key === "analytics.aggregate.read")) {
    throw new ApiError("FORBIDDEN");
  }
  res.attachment("subjects.csv").type("text/csv").send("\uFEFF" + await exportSubjects(req.auth!.actor, req.query));
}));
adminSubjectsRouter.use((req, _res, next) => {
  assertCan(req.auth!.actor, "settings.manage");
  next();
});
const write = limitRequests("subjects-write", 120);
adminSubjectsRouter.get("/", asyncHandler(async (req, res) => res.json(await staffSubjects(req.auth!.actor, req.query))));
adminSubjectsRouter.post("/", write, asyncHandler(async (req, res) => res.status(201).json({
  data: await saveSubject(req.auth!, req.body, commandContext(req)),
})));
adminSubjectsRouter.put("/:id", write, asyncHandler(async (req, res) => res.json({
  data: await saveSubject(req.auth!, req.body, commandContext(req), idParam.parse(req.params.id)),
})));
adminSubjectsRouter.get("/:id/merge/:targetId", asyncHandler(async (req, res) => res.json({
  data: await mergeImpact(prisma, req.auth!.actor, idParam.parse(req.params.id), idParam.parse(req.params.targetId)),
})));
adminSubjectsRouter.post("/:id/merge", write, asyncHandler(async (req, res) => res.json({
  data: await mergeSubjects(req.auth!, idParam.parse(req.params.id), req.body, commandContext(req)),
})));
adminSubjectsRouter.post("/merges/:id/undo", write, asyncHandler(async (req, res) => res.json({
  data: await undoSubjectMerge(req.auth!, idParam.parse(req.params.id), req.body, commandContext(req)),
})));
