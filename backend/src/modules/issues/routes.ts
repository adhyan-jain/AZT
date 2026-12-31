import express, { Request, Router } from "express";
import { asyncHandler } from "@/lib/http";
import { commandContext } from "@/lib/command";
import { authenticate, canSeeUnpublished, optionalAuthenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import prisma from "@/utils/prisma";
import * as commands from "./commands";
import * as files from "./files";
import * as queries from "./queries";
import { Asset, sendAsset, sendFileAsset } from "./assets";
import { issueNotFound } from "./model";
import { fileImports } from "@/modules/extraction/routes";
import { withoutInternals } from "@/modules/stories/queries";
import { PART_BYTES } from "./schemas";

const staff = [authenticate, requireStaff];
const actor = (req: Request) => req.auth!.actor;
const id = (req: Request) => idParam.parse(req.params.id);

export const editionsRouter = Router();

editionsRouter.get("/", asyncHandler(async (req, res) => res.json({ data: await queries.listIssues() })));
editionsRouter.get("/current", asyncHandler(async (req, res) => res.json({ data: await queries.currentIssue() })));

editionsRouter.get(
  "/:slug",
  optionalAuthenticate,
  asyncHandler(async (req, res) => {
    const staffView = canSeeUnpublished(req);
    const edition = await prisma.edition.findUnique({
      where: { slug: req.params.slug as string },
      include: {
        // Unpublished articles are for the editorial view only.
        articles:
          staffView && req.query.includeUnpublished === "true" ? true : { where: { isPublished: true } },
      },
    });
    if (!edition || (edition.publication !== "LIVE" && !staffView)) throw issueNotFound();
    const pages = await queries.issuePages(edition.liveFileId);
    const articles = edition.articles.map(withoutInternals);
    res.json({ data: { ...queries.publicIssue(edition, pages.length), pages, articles } });
  }),
);

const assets: [string, (req: Request) => Asset][] = [
  ["/:slug/pdf", () => ({ kind: "pdf" })],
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
    res.status(201).json({ data: await commands.createIssue(actor(req), req.body, commandContext(req)) }),
  ),
);

const command = (run: (req: Request) => Promise<unknown>) =>
  asyncHandler(async (req, res) => res.json({ data: await run(req) }));

editionsRouter.patch("/:id", staff, command((req) => commands.updateIssue(actor(req), id(req), req.body, commandContext(req))));
editionsRouter.delete("/:id", staff, command((req) => commands.deleteIssue(actor(req), id(req), commandContext(req))));
editionsRouter.post("/:id/cover", staff, command((req) => commands.setCover(actor(req), id(req), req.body, commandContext(req))));
editionsRouter.post("/:id/approve", staff, command((req) => commands.approveIssue(actor(req), id(req), req.body, commandContext(req))));
editionsRouter.post("/:id/release", staff, command((req) => commands.releaseIssue(actor(req), id(req), req.body, commandContext(req))));
editionsRouter.post("/:id/withdraw", staff, command((req) => commands.withdrawIssue(actor(req), id(req), req.body, commandContext(req))));
editionsRouter.post(
  "/:id/files",
  staff,
  asyncHandler(async (req, res) =>
    res.status(201).json({ data: await files.createFile(actor(req), id(req), req.body, commandContext(req)) }),
  ),
);

export const editionFilesRouter = Router();
editionFilesRouter.use(staff);

editionFilesRouter.get("/:id", command((req) => files.fileStatus(actor(req), id(req))));
editionFilesRouter.get("/:id/imports", ...fileImports.list);
editionFilesRouter.post("/:id/imports", fileImports.create);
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
  express.raw({ type: () => true, limit: PART_BYTES }),
  command((req) => files.putPart(actor(req), id(req), idParam.parse(req.params.n), req.body, commandContext(req))),
);
editionFilesRouter.post("/:id/complete", command((req) => files.completeFile(actor(req), id(req), commandContext(req))));
editionFilesRouter.post("/:id/cancel", command((req) => files.cancelFile(actor(req), id(req), commandContext(req))));
editionFilesRouter.post("/:id/retry", command((req) => files.retryFile(actor(req), id(req), commandContext(req))));
