import { Router } from "express";
import { z } from "zod";
import { assertCan } from "@/lib/authorise";
import { commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { asyncHandler } from "@/lib/http";
import { fromWebServer, limitRequests } from "@/lib/rateLimit";
import { authenticate, requireStaff } from "@/middleware/auth";
import prisma from "@/utils/prisma";
import { sessionAccess } from "@/policy";
import { saveRecord } from "./commands";
import { queueLinkCheck } from "./links";
import { deskKinds, deskRecords, listPages, preview, publicCollection, publicCollections, publicGalleries, publicGallery, publicPage, publicTeam, publicTimeline, publicVideos, siteContent } from "./queries";
import { activate, history, saveDraft, type Target } from "./revisions";
import { kind, previewInput, slug } from "./schemas";

export const publicSiteRouter = Router();
publicSiteRouter.use(limitRequests("site-reads", 600, { passOnStoreError: true, skip: fromWebServer }), (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
const segment = (value: unknown) => {
  const parsed = slug.safeParse(value);
  if (!parsed.success) throw new ApiError("NOT_FOUND");
  return parsed.data;
};
const limitQuery = z.object({ limit: z.coerce.number().int().min(1).max(30).optional() });
publicSiteRouter.get("/", asyncHandler(async (_req, res) => res.json({ data: await siteContent() })));
publicSiteRouter.get("/pages/:key", asyncHandler(async (req, res) => res.json({ data: await publicPage(segment(req.params.key)) })));
publicSiteRouter.get("/collections", asyncHandler(async (_req, res) => res.json({ data: await publicCollections() })));
publicSiteRouter.get("/collections/:key", asyncHandler(async (req, res) => res.json({ data: await publicCollection(segment(req.params.key)) })));
publicSiteRouter.get("/galleries", asyncHandler(async (req, res) => {
  const { collection, limit } = limitQuery.extend({ collection: slug.optional() }).parse(req.query);
  if (collection) await publicCollection(collection);
  res.json({ data: await publicGalleries(collection, limit) });
}));
publicSiteRouter.get("/galleries/:key", asyncHandler(async (req, res) => res.json({ data: await publicGallery(segment(req.params.key)) })));
publicSiteRouter.get("/videos", asyncHandler(async (req, res) => res.json({ data: await publicVideos(limitQuery.parse(req.query).limit) })));
publicSiteRouter.get("/timeline", asyncHandler(async (req, res) => res.json({ data: await publicTimeline(limitQuery.parse(req.query).limit) })));
publicSiteRouter.get("/team", asyncHandler(async (_req, res) => res.json({ data: await publicTeam() })));

export const storyTagsRouter = Router();
storyTagsRouter.get("/", authenticate, requireStaff, asyncHandler(async (req, res) => {
  const { permissions } = sessionAccess(req.auth!.actor);
  if (!permissions.some((permission) => permission === "site.manage" || permission === "draft.create" || permission === "draft.edit")) {
    throw new ApiError("FORBIDDEN");
  }
  res.json({ data: await prisma.tag.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, slug: true } }) });
}));

export const adminSiteRouter = Router();
adminSiteRouter.use(authenticate, requireStaff, (req, res, next) => {
  assertCan(req.auth!.actor, "site.manage");
  res.set("Cache-Control", "private, no-store");
  next();
});
const listQuery = z.object({ q: z.string().trim().max(200).default(""), page: z.coerce.number().int().min(1).max(10000).default(1) });
adminSiteRouter.get("/pages", asyncHandler(async (req, res) => res.json({ data: await listPages(listQuery.parse(req.query).q) })));
adminSiteRouter.get("/options", asyncHandler(async (_req, res) => {
  const orderBy = { name: "asc" } as const;
  const [categories, communities, regions, tags, collections] = await Promise.all([
    prisma.category.findMany({ orderBy }), prisma.community.findMany({ orderBy }), prisma.region.findMany({ orderBy }),
    prisma.tag.findMany({ orderBy }), prisma.collection.findMany({ orderBy: { order: "asc" }, select: { slug: true, label: true, type: true, hidden: true } }),
  ]);
  res.json({ data: { categories, communities, regions, tags, collections } });
}));
for (const section of ["documents", "pages"] as const) {
  const path = `/${section}/:key`;
  const target = (key: unknown): Target => section === "documents" ? { documentKey: kind.parse(key) } : { pageSlug: segment(key) };
  adminSiteRouter.get(path, asyncHandler(async (req, res) => res.json({ data: await history(target(req.params.key)) })));
  adminSiteRouter.put(path, asyncHandler(async (req, res) => res.json({ data: await saveDraft(req.auth!, target(req.params.key), req.body, commandContext(req)) })));
  adminSiteRouter.post(`${path}/preview`, limitRequests(`site-preview-${section}`, 60), asyncHandler(async (req, res) =>
    res.json({ data: await preview(target(req.params.key), previewInput.parse(req.body).payload) })));
  for (const action of ["activate", "rollback"] as const) {
    adminSiteRouter.post(`${path}/${action}`, asyncHandler(async (req, res) =>
      res.json({ data: await activate(req.auth!, target(req.params.key), req.body, commandContext(req), action === "rollback") })));
  }
}
for (const kind of deskKinds) {
  adminSiteRouter.get(`/${kind}`, asyncHandler(async (req, res) => {
    const { q, page } = listQuery.parse(req.query);
    const rows = await deskRecords(kind, q, page);
    res.json({ data: rows.slice(0, 30), page, hasMore: rows.length > 30 });
  }));
  adminSiteRouter.put(`/${kind}/:key`, asyncHandler(async (req, res) =>
    res.json({ data: await saveRecord(req.auth!, kind, segment(req.params.key), req.body, commandContext(req)) })));
}
adminSiteRouter.get("/links", asyncHandler(async (_req, res) => {
  const [result, job] = await Promise.all([
    prisma.siteLinkCheck.findFirst({ orderBy: { id: "desc" } }),
    prisma.job.findFirst({ where: { type: "site.links" }, select: { status: true } }),
  ]);
  res.json({ data: { result, status: job?.status ?? null } });
}));
adminSiteRouter.post("/links", limitRequests("site-link-check", 10), asyncHandler(async (req, res) =>
  res.status(202).json({ data: await queueLinkCheck(req.auth!, req.body, commandContext(req)) })));
