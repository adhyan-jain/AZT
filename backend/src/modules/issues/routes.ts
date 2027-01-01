import express, { Request, Router } from "express";
import { asyncHandler } from "@/lib/http";
import { changeEditionAssignment } from "@/modules/stories/assignments";
import { limitRequests } from "@/lib/rateLimit";
import { commandContext } from "@/lib/command";
import { authenticate, optionalAuthenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import prisma from "@/utils/prisma";
import * as commands from "./commands";
import * as files from "./files";
import * as queries from "./queries";
import { Asset, issuePreview, sendAsset, sendFileAsset, sendPreview } from "./assets";
import { canViewIssue, issueAssignments, issueNotFound } from "./model";
import { fileImports } from "@/modules/extraction/routes";
import { withoutInternals } from "@/modules/stories/queries";
import { storyAccessWhere } from "@/modules/stories/access";
import { publicStoryWhere } from "@/modules/stories/model";
import { filterMedia, publicPicture } from "@/modules/media/queries";
import { PART_BYTES } from "./schemas";

const staff = [authenticate, requireStaff];
const actor = (req: Request) => req.auth!.actor;
const id = (req: Request) => idParam.parse(req.params.id);

export const editionsRouter = Router();
editionsRouter.use((_req, res, next) => {
  if (!res.hasHeader("Cache-Control")) res.set("Cache-Control", "no-store");
  next();
});


editionsRouter.get("/", asyncHandler(async (req, res) => res.json({ data: await queries.listIssues() })));
editionsRouter.get("/current", asyncHandler(async (req, res) => res.json({ data: await queries.currentIssue() })));

editionsRouter.get(
  "/:slug",
  optionalAuthenticate,
  asyncHandler(async (req, res) => {
    const viewer = req.auth?.actor;
    const edition = await prisma.edition.findUnique({
      where: { slug: req.params.slug as string },
      include: { assignments: issueAssignments, files: { where: { publicBlockedAt: { not: null } }, select: { id: true } } },
    });
    if (!edition || (edition.publication !== "LIVE" && (!viewer || !canViewIssue(viewer, edition)))) throw issueNotFound();
    const filter = viewer && req.query.includeUnpublished === "true"
      ? { deletedAt: null, OR: [publicStoryWhere, storyAccessWhere(viewer)] }
      : publicStoryWhere;
    res.set("Cache-Control", req.auth ? "private, no-store" : "no-store");
    const blocked = edition.files.some(({ id }) => id === edition.liveFileId);
    const liveFile = blocked ? null : edition.liveFileId;
    const [pages, articles] = await Promise.all([
      queries.issuePages(liveFile),
      prisma.article.findMany({
        where: { editionId: edition.id, ...filter },
        include: { pageLinks: {
          where: { verified: true, editionFileId: liveFile ?? -1 },
          select: { pageNumber: true, regions: true }, orderBy: { pageNumber: "asc" },
        } },
      }),
    ]);
    if (edition.publication !== "LIVE") res.set("X-Robots-Tag", "noindex");
    const view = queries.publicIssue(edition, pages.length, blocked);
    const [visibleArticles, shareImage] = await Promise.all([
      filterMedia(articles.map(withoutInternals), (article) => article.isPublished),
      view.printAvailable
        ? edition.liveFileId ? view.coverImage : publicPicture(view.coverImage)
        : null,
    ]);
    res.json({ data: { ...view, shareImage, pages, articles: visibleArticles } });
  }),
);

// The whole paper needs an account, at a pace a person would use. Reading page by page stays open.
const perReader = { keyGenerator: (req: Request) => String(req.auth!.user.id) };
editionsRouter.get("/:slug/pdf", authenticate,
  limitRequests("pdf-minute", 1, perReader),
  limitRequests("pdf-day", 20, { ...perReader, windowMs: 24 * 60 * 60_000 }),
  asyncHandler((req, res) => sendAsset(req, res, req.params.slug as string, { kind: "pdf" })));

const assets: [string, (req: Request) => Asset][] = [
  ["/:slug/cover", () => ({ kind: "cover" })],
  ["/:slug/pages/:n/preview", (req) => ({ kind: "preview", page: idParam.parse(req.params.n) })],
  ["/:slug/pages/:n/thumb", (req) => ({ kind: "thumb", page: idParam.parse(req.params.n) })],
];
for (const [path, asset] of assets) {
  editionsRouter.get(
    path,
    optionalAuthenticate,
    asyncHandler((req, res) => sendAsset(req, res, req.params.slug as string, asset(req))),
  );
}

editionsRouter.post(
  "/",
  staff,
  asyncHandler(async (req, res) =>
    res.status(201).json({ data: await commands.createIssue(req.auth!, req.body, commandContext(req)) }),
  ),
);

const command = (run: (req: Request) => Promise<unknown>) =>
  asyncHandler(async (req, res) => res.json({ data: await run(req) }));

const assignmentLimit = limitRequests("edition-assignments", 60);
editionsRouter.post("/:id/assignments", staff, assignmentLimit,
  command((req) => changeEditionAssignment(req.auth!, id(req), null, req.body, commandContext(req))),
);
editionsRouter.delete("/:id/assignments/:assignmentId", staff, assignmentLimit,
  command((req) => changeEditionAssignment(req.auth!, id(req), idParam.parse(req.params.assignmentId), req.body, commandContext(req))),
);
editionsRouter.patch("/:id", staff, command((req) => commands.updateIssue(req.auth!, id(req), req.body, commandContext(req))));
editionsRouter.delete("/:id", staff, command((req) => commands.deleteIssue(req.auth!, id(req), commandContext(req))));
editionsRouter.post("/:id/cover", staff, command((req) => commands.setCover(req.auth!, id(req), req.body, commandContext(req))));
editionsRouter.post("/:id/approve", staff, command((req) => commands.approveIssue(req.auth!, id(req), req.body, commandContext(req))));
editionsRouter.post("/:id/release", staff, command((req) => commands.releaseIssue(req.auth!, id(req), req.body, commandContext(req))));
editionsRouter.post("/:id/withdraw", staff, command((req) => commands.withdrawIssue(req.auth!, id(req), req.body, commandContext(req))));
editionsRouter.post(
  "/:id/files",
  staff,
  asyncHandler(async (req, res) =>
    res.status(201).json({ data: await files.createFile(req.auth!, id(req), req.body, commandContext(req)) }),
  ),
);

export const editionFilesRouter = Router();
editionFilesRouter.use(staff);

editionFilesRouter.get("/:id", command((req) => files.fileStatus(actor(req), id(req))));
editionFilesRouter.get("/:id/imports", ...fileImports.list);
editionFilesRouter.post("/:id/imports", fileImports.create);
editionFilesRouter.post("/:id/preview-link", limitRequests("edition-preview-issue", 30),
  command((req) => issuePreview(req.auth!, id(req), req.body, commandContext(req))));
editionFilesRouter.get("/:id/preview-link", limitRequests("edition-preview-read", 120),
  asyncHandler((req, res) => sendPreview(req, res, id(req))));
editionFilesRouter.get("/:id/pdf", asyncHandler((req, res) => sendFileAsset(req, res, id(req), { kind: "pdf" })));
for (const kind of ["preview", "thumb"] as const) {
  editionFilesRouter.get(
    `/:id/pages/:n/${kind}`,
    asyncHandler((req, res) => sendFileAsset(req, res, id(req), { kind, page: idParam.parse(req.params.n) })),
  );
}
// Authentication runs first, so only signed-in staff can make the server buffer a part.
editionFilesRouter.put(
  "/:id/parts/:n",
  limitRequests("edition-upload-parts", 450),
  express.raw({ type: () => true, limit: PART_BYTES }),
  command((req) => files.putPart(req.auth!, id(req), idParam.parse(req.params.n), req.body, commandContext(req))),
);
editionFilesRouter.post("/:id/complete", command((req) => files.completeFile(req.auth!, id(req), commandContext(req))));
editionFilesRouter.post("/:id/cancel", command((req) => files.cancelFile(req.auth!, id(req), commandContext(req))));
editionFilesRouter.post("/:id/interrupt", limitRequests("edition-upload-interrupt", 30),
  command((req) => files.interruptFile(req.auth!, id(req), commandContext(req))));
editionFilesRouter.post("/:id/retry", command((req) => files.retryFile(req.auth!, id(req), commandContext(req))));
editionFilesRouter.patch("/:id/page-labels", limitRequests("edition-page-labels", 30),
  command((req) => files.setPageLabels(req.auth!, id(req), req.body, commandContext(req))));
