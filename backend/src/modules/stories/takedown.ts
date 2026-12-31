import type { Tx } from "@/lib/command";
import { printImpact } from "@/modules/issues/impact";
import type { Locked } from "./model";

type Story = Pick<Locked, "id" | "editionId" | "pdfPageNumber">;
const legacy = (story: Story) => story.editionId && story.pdfPageNumber && story.pdfPageNumber > 0
  ? { id: story.editionId, liveFileId: null, pdfUrl: { not: null } }
  : { id: -1 };

export async function takedownImpact(tx: Tx, story: Story) {
  const [links, oldCopies] = await Promise.all([
    tx.articlePageLink.findMany({ where: { articleId: story.id }, select: {
      editionFileId: true, editionFile: { select: {
        publicBlockedAt: true, edition: { select: { publication: true, liveFileId: true } },
      } },
    } }),
    tx.edition.count({ where: { ...legacy(story), publication: "LIVE", legacyPdfBlockedAt: null } }),
  ]);
  const live = links.filter(({ editionFileId, editionFile }) =>
    editionFile.edition.publication === "LIVE" && editionFile.edition.liveFileId === editionFileId && !editionFile.publicBlockedAt);
  const exactFiles = [...new Set(live.map(({ editionFileId }) => editionFileId))];
  return {
    ...await printImpact(tx, exactFiles),
    storyPages: live.length + oldCopies,
    printFiles: exactFiles.length + oldCopies, oldCopies,
  };
}

export async function blockStoryPrint(tx: Tx, story: Story, now: Date) {
  const oldCopies = await tx.edition.updateManyAndReturn({
    where: { ...legacy(story), legacyPdfBlockedAt: null },
    data: { legacyPdfBlockedAt: now, version: { increment: 1 } },
    select: { id: true, publication: true },
  });
  const files = await tx.editionFile.updateManyAndReturn({
    where: { pageLinks: { some: { articleId: story.id } }, publicBlockedAt: null },
    data: { publicBlockedAt: now },
    select: { id: true },
  });
  const live = files.length ? await tx.edition.findMany({
    where: { publication: "LIVE", liveFileId: { in: files.map(({ id }) => id) } },
    select: { id: true },
  }) : [];
  return [...live, ...oldCopies.filter(({ publication }) => publication === "LIVE")];
}
